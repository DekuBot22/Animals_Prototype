// Feature M3-006
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { readFileSync } from 'node:fs';
import { RegistrarCargosDeDispensacionService } from '../../src/application/services/cargos/registrar-cargos-de-dispensacion.service';
import { ProcesarEventoService } from '../../src/application/services/procesar-evento.service';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { ProductosDispensadosConsumer } from '../../src/infrastructure/adapters/in/messaging/cargos/productos-dispensados.consumer';
import type { ConexionRabbit } from '../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { declararTopologia } from '../../src/infrastructure/adapters/out/messaging/topologia';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { EventosProcesadosMemoria, TransaccionMemoria } from '../support/dobles';
import { avisoDispensacion } from '../support/productos-dispensados';

const cola = 'facturacion.productos-dispensados';
function preparar() {
  const canal = new CanalFalso();
  const eventos = new EventosProcesadosMemoria();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(eventos);
  const insertar = jest.fn();
  const consumidor = new ProductosDispensadosConsumer(
    {} as ConexionRabbit,
    new ProcesarEventoService(transaccion, eventos),
    new ContextoPeticionService(),
    new RegistrarCargosDeDispensacionService({ insertar }),
  );
  const entregar = (sobre: unknown) =>
    consumidor.manejarMensaje(
      canal as unknown as ConfirmChannel,
      mensajeFalso(sobre) as ConsumeMessage,
    );
  return { canal, eventos, insertar, consumidor, entregar };
}

describe('PRODUCTOS_DISPENSADOS en Facturación', () => {
  it('Cargo del ejemplo completo del contrato y reenvío por eventoId', async () => {
    const contrato = readFileSync(
      'features/006-registrar-cargos-de-dispensacion/2-technical/contracts/evento-PRODUCTOS_DISPENSADOS.md',
      'utf8',
    );
    const ejemplo = avisoDispensacion();
    expect(ejemplo).toEqual(JSON.parse(contrato.split('```json')[1].split('```')[0]));
    const { canal, eventos, insertar, entregar } = preparar();
    await entregar(ejemplo);
    await entregar(ejemplo);
    expect(insertar).toHaveBeenCalledTimes(1);
    expect(insertar.mock.calls[0][0]).toEqual([
      {
        clinicaId: ejemplo.clinicaId,
        sedeId: ejemplo.datos.sedeId,
        origen: 'DISPENSACION',
        origenId: ejemplo.datos.dispensacionId,
        origenLinea: ejemplo.datos.items[0].lineaId,
        tipo: 'PRODUCTO',
        hospitalizacionId: null,
        tutorId: ejemplo.datos.tutor.tutorId,
        tutorNombre: 'Ana Pérez',
        tutorTipoDocumento: 'CC',
        tutorNumeroDocumento: '1082345678',
        mascotaId: ejemplo.datos.mascota.mascotaId,
        mascotaNombre: 'Luna',
        codigo: null,
        descripcion: 'Amoxicilina 250 mg tabletas',
        cantidad: '14',
        precioUnitario: '1200.00',
        categoriaServicio: null,
        categoriaImpuesto: 'EXCLUIDO',
        recargoTipo: null,
        recargoPorcentaje: null,
        recargoValor: null,
        fechaServicio: new Date('2026-12-02T13:30:00Z'),
        estado: 'PENDIENTE',
      },
    ]);
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('PROCESADO');
    expect(canal.acks).toHaveLength(2);
    expect(canal.publicaciones).toEqual([]);
  });
  it.each([
    'sin clinicaId',
    'zona inválida',
    'línea inválida',
    'origen incorrecto',
    'versión desconocida',
    'importe fuera de rango',
    'carácter nulo en un texto',
  ])('%s queda RECHAZADO en la DLQ sin reintentos', async (caso) => {
    const aviso = avisoDispensacion();
    if (caso === 'sin clinicaId') Reflect.deleteProperty(aviso, 'clinicaId');
    if (caso === 'zona inválida') aviso.zonaHoraria = 'America/Inexistente';
    if (caso === 'línea inválida') aviso.datos.items[0].cantidad = '0';
    if (caso === 'origen incorrecto') aviso.moduloOrigen = 'PACIENTES';
    if (caso === 'versión desconocida') aviso.version = 2;
    if (caso === 'importe fuera de rango') {
      Object.assign(aviso.datos.items[0], { cantidad: '2', precioBase: '6000000000.00' });
    }
    if (caso === 'carácter nulo en un texto') aviso.datos.tutor.nombre = 'Ana\u0000 Pérez';
    const { canal, eventos, insertar, entregar } = preparar();
    await entregar(aviso);
    expect(eventos.estadoDe(aviso.eventoId)).toBe('RECHAZADO');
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
  it('un aviso de otro tipo de evento queda RECHAZADO en esta cola', async () => {
    const aviso = avisoDispensacion();
    aviso.tipoEvento = 'ATENCION_FINALIZADA';
    const { eventos, insertar, entregar } = preparar();
    await entregar(aviso);
    expect(insertar).not.toHaveBeenCalled();
    expect(eventos.estadoDe(aviso.eventoId)).toBe('RECHAZADO');
  });
  it('revierte la reclamación si falla el lote y acepta la siguiente entrega', async () => {
    const { canal, eventos, insertar, entregar } = preparar();
    const aviso = avisoDispensacion();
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
  it('T003 enlaza las tres colas a farmacia.productos.dispensados y devuelve los reintentos a los 30 segundos', async () => {
    const canal = new CanalFalso();
    await declararTopologia(canal, MODULO);
    expect(canal.enlaces).toEqual(
      expect.arrayContaining([
        [cola, 'veterinaria.events', 'farmacia.productos.dispensados'],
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
    expect(canal.assertQueue).toHaveBeenCalledWith(cola, {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': 'facturacion.direct',
        'x-dead-letter-routing-key': cola + '.dlq',
      },
    });
  });
  it('el consumidor atiende la cola de M3-006 declarada en modulo.config.ts', () => {
    const { consumidor } = preparar();
    expect(consumidor.configuracionCola).toMatchObject({
      tipoEvento: 'PRODUCTOS_DISPENSADOS',
      feature: 'M3-006',
      cola,
      routingKey: 'farmacia.productos.dispensados',
    });
  });
});
