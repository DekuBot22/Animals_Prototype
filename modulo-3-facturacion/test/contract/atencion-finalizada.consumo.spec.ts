// Feature M3-004
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { readFileSync } from 'node:fs';
import { RegistrarCargosDeLaAtencionService } from '../../src/application/services/cargos/registrar-cargos-de-la-atencion.service';
import { ProcesarEventoService } from '../../src/application/services/procesar-evento.service';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { AtencionFinalizadaConsumer } from '../../src/infrastructure/adapters/in/messaging/cargos/atencion-finalizada.consumer';
import type { ConexionRabbit } from '../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { declararTopologia } from '../../src/infrastructure/adapters/out/messaging/topologia';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { avisoAtencion } from '../support/atencion-finalizada';
import { EventosProcesadosMemoria, TransaccionMemoria } from '../support/dobles';

const cola = 'facturacion.atencion-finalizada';
function preparar() {
  const canal = new CanalFalso();
  const eventos = new EventosProcesadosMemoria();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(eventos);
  const insertar = jest.fn();
  const recargo = jest.fn().mockResolvedValue(null);
  const consumidor = new AtencionFinalizadaConsumer(
    {} as ConexionRabbit,
    new ProcesarEventoService(transaccion, eventos),
    new ContextoPeticionService(),
    new RegistrarCargosDeLaAtencionService({ insertar }, { recargo }),
  );
  const entregar = (sobre: unknown) =>
    consumidor.manejarMensaje(
      canal as unknown as ConfirmChannel,
      mensajeFalso(sobre) as ConsumeMessage,
    );
  return { canal, eventos, insertar, recargo, entregar };
}

describe('ATENCION_FINALIZADA en Facturación', () => {
  it('Cargos del ejemplo completo del contrato y reenvío por eventoId', async () => {
    const contrato = readFileSync(
      'features/004-registrar-cargos-de-la-atencion/2-technical/contracts/evento-ATENCION_FINALIZADA.md',
      'utf8',
    );
    const ejemplo = avisoAtencion();
    expect(ejemplo).toEqual(JSON.parse(contrato.split('```json')[1].split('```')[0]));
    const { canal, eventos, insertar, entregar } = preparar();
    await entregar(ejemplo);
    await entregar(ejemplo);
    const comunes = {
      clinicaId: ejemplo.clinicaId,
      sedeId: ejemplo.datos.sedeId,
      origen: 'ATENCION',
      origenId: ejemplo.datos.atencionId,
      hospitalizacionId: null,
      tutorId: ejemplo.datos.tutor.tutorId,
      tutorNombre: 'Ana Pérez',
      tutorTipoDocumento: 'CC',
      tutorNumeroDocumento: '1082345678',
      mascotaId: ejemplo.datos.mascota.mascotaId,
      mascotaNombre: 'Luna',
      estado: 'PENDIENTE',
      fechaServicio: new Date('2026-12-02T03:55:00Z'),
      cantidad: '1',
      recargoTipo: null,
      recargoPorcentaje: null,
      recargoValor: null,
    };
    expect(insertar).toHaveBeenCalledTimes(1);
    expect(insertar.mock.calls[0][0]).toEqual([
      {
        ...comunes,
        origenLinea: ejemplo.datos.servicios[0].lineaId,
        tipo: 'SERVICIO',
        codigo: 'URG-001',
        descripcion: 'Consulta de urgencia',
        precioUnitario: '95000.00',
        categoriaServicio: 'URGENCIA',
        categoriaImpuesto: 'GENERAL',
      },
      {
        ...comunes,
        origenLinea: ejemplo.datos.insumos[0].lineaId,
        tipo: 'PRODUCTO',
        codigo: null,
        descripcion: 'Meloxicam inyectable 2 ml',
        precioUnitario: '18000.00',
        categoriaServicio: null,
        categoriaImpuesto: 'EXCLUIDO',
      },
    ]);
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('PROCESADO');
    expect(canal.acks).toHaveLength(2);
    expect(canal.publicaciones).toEqual([]);
  });
  it.each([
    'sin clinicaId',
    'zona inválida',
    'desplazamiento sin zona',
    'insumo inválido',
    'origen incorrecto',
    'versión desconocida',
    'importe fuera de rango',
    'carácter nulo en un texto',
  ])('%s queda RECHAZADO en la DLQ sin reintentos', async (caso) => {
    const aviso = avisoAtencion();
    if (caso === 'sin clinicaId') Reflect.deleteProperty(aviso, 'clinicaId');
    if (caso === 'desplazamiento sin zona') aviso.zonaHoraria = '+03:00';
    if (caso === 'zona inválida') aviso.zonaHoraria = 'America/Inexistente';
    if (caso === 'insumo inválido') aviso.datos.insumos[0].cantidad = '0';
    if (caso === 'origen incorrecto') aviso.moduloOrigen = 'AGENDA';
    if (caso === 'versión desconocida') aviso.version = 2;
    if (caso === 'importe fuera de rango') {
      Object.assign(aviso.datos.insumos[0], { cantidad: '2', precioBase: '6000000000.00' });
    }
    if (caso === 'carácter nulo en un texto') aviso.datos.tutor.nombre = 'Ana\u0000 Pérez';
    const { canal, eventos, insertar, recargo, entregar } = preparar();
    await entregar(aviso);
    expect(eventos.estadoDe(aviso.eventoId)).toBe('RECHAZADO');
    // El importe se comprueba con el recargo ya calculado, dentro de la transacción del inbox.
    if (caso !== 'importe fuera de rango') expect(recargo).not.toHaveBeenCalled();
    expect(insertar).not.toHaveBeenCalled();
    expect(canal.publicaciones).toMatchObject([
      {
        exchange: 'facturacion.direct',
        routingKey: cola + '.dlq',
        opciones: { headers: { 'x-estado': 'RECHAZADO' } },
      },
    ]);
    expect(canal.publicaciones[0].opciones.headers).not.toHaveProperty('x-retry-count');
    expect(canal.acks).toHaveLength(1);
    expect(canal.nacks).toEqual([]);
  });
  it('hospitalizacionId es opcional en el contrato: sin la clave se procesa como una atención sin hospitalización', async () => {
    const aviso = avisoAtencion();
    Reflect.deleteProperty(aviso.datos, 'hospitalizacionId');
    const { eventos, insertar, entregar } = preparar();
    await entregar(aviso);
    expect(eventos.estadoDe(aviso.eventoId)).toBe('PROCESADO');
    expect(insertar).toHaveBeenCalledTimes(1);
    const cargos = insertar.mock.calls[0][0] as Array<{ hospitalizacionId: string | null }>;
    expect(cargos.length).toBeGreaterThan(0);
    expect(cargos.every((cargo) => cargo.hospitalizacionId === null)).toBe(true);
  });
  it('revierte la reclamación si falla el lote y acepta la siguiente entrega', async () => {
    const { canal, eventos, insertar, entregar } = preparar();
    const aviso = avisoAtencion();
    insertar.mockRejectedValueOnce(new Error('Conexión interrumpida'));
    await entregar(aviso);
    expect(eventos.estadoDe(aviso.eventoId)).toBeUndefined();
    expect(canal.publicaciones).toMatchObject([
      {
        routingKey: cola + '.retry.30s',
        opciones: { headers: { 'x-retry-count': 1 } },
      },
    ]);
    await entregar(aviso);
    expect(insertar).toHaveBeenCalledTimes(2);
    expect(eventos.estadoDe(aviso.eventoId)).toBe('PROCESADO');
    expect(canal.acks).toHaveLength(2);
  });
  it('T004 enlaza las tres colas y devuelve los reintentos a los 30 segundos', async () => {
    const canal = new CanalFalso();
    await declararTopologia(canal, MODULO);
    expect(canal.enlaces).toEqual(
      expect.arrayContaining([
        [cola, 'veterinaria.events', 'pacientes.atencion.finalizada'],
        ...[cola, cola + '.retry.30s', cola + '.dlq'].map((c) => [c, 'facturacion.direct', c]),
      ]),
    );
    expect(canal.assertQueue).toHaveBeenCalledWith(cola + '.retry.30s', {
      durable: true,
      arguments: {
        'x-message-ttl': 30000,
        'x-dead-letter-exchange': 'facturacion.direct',
        'x-dead-letter-routing-key': cola,
      },
    });
  });
});
