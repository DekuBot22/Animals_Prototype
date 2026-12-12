// Feature M2-010
import { Test } from '@nestjs/testing';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { MarcarCitaComoAtendidaService } from '../../src/application/services/citas/marcar-cita-como-atendida.service';
import type { SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { MARCAR_CITA_COMO_ATENDIDA } from '../../src/domain/ports/in/citas/marcar-cita-como-atendida.use-case';
import type {
  CitaBloqueada,
  CitaCambioRepositoryPort,
} from '../../src/domain/ports/out/citas/cita-cambio.repository.port';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { AtencionFinalizadaConsumer } from '../../src/infrastructure/adapters/in/messaging/citas/atencion-finalizada.consumer';
import { ProcesadorConRevisionManual } from '../../src/infrastructure/adapters/in/messaging/procesador-con-revision-manual';
import { ConexionRabbit } from '../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { declararTopologia } from '../../src/infrastructure/adapters/out/messaging/topologia';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { EventosProcesadosMemoria, TransaccionMemoria } from '../support/dobles';
import { RAIZ } from '../support/fuentes';

const contrato = readFileSync(join(RAIZ, '..', 'docs', 'contratos-integracion.md'), 'utf8');
const ejemploJson =
  /^### `ATENCION_FINALIZADA`[^\r\n]*[\s\S]*?```json\r?\n([\s\S]*?)\r?\n```/m.exec(contrato);
if (!ejemploJson) throw new Error('Falta el ejemplo de ATENCION_FINALIZADA en el contrato común.');

const ejemplo = JSON.parse(ejemploJson[1]) as SobreEvento<{
  citaId: string;
  atencionId: string;
  finalizadaEn: string;
  veterinario: { usuarioId: string };
}>;
const datos = ejemplo.datos;
const cola = 'agenda.atencion-finalizada';

function preparar() {
  let fila: CitaBloqueada = {
    estado: 'EN_ATENCION',
    atencionId: null,
    version: 1,
    sedeId: '22222222-2222-4222-8222-222222222222',
    inicio: new Date('2026-12-01T22:00:00-05:00'),
    zonaHoraria: 'America/Bogota',
    veterinarioId: null,
    atiendeVeterinarioId: datos.veterinario.usuarioId,
    mascotaId: '33333333-3333-4333-8333-333333333333',
    duracionMin: 30,
  };
  const eventos = new EventosProcesadosMemoria();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(eventos);
  transaccion.registrar({
    guardar() {
      const antes = fila;
      return () => {
        fila = antes;
      };
    },
  });
  const bloquear = jest.fn<
    ReturnType<CitaCambioRepositoryPort['bloquear']>,
    Parameters<CitaCambioRepositoryPort['bloquear']>
  >(async () => fila);
  const actualizar = jest.fn<
    ReturnType<CitaCambioRepositoryPort['actualizar']>,
    Parameters<CitaCambioRepositoryPort['actualizar']>
  >(async (_clinicaId, _citaId, version, cambio) => {
    if (cambio.estado === 'ATENDIDA') {
      fila = {
        ...fila,
        estado: cambio.estado,
        atencionId: cambio.atencionId,
        version: version + 1,
      };
    }
  });
  const consumidor = new AtencionFinalizadaConsumer(
    {} as ConexionRabbit,
    new ProcesadorConRevisionManual(transaccion, eventos),
    new ContextoPeticionService(),
    new MarcarCitaComoAtendidaService(
      { bloquear, actualizar },
      () => new Date('2026-12-02T20:00:00Z'),
    ),
  );
  return {
    eventos,
    bloquear,
    actualizar,
    fila: () => fila,
    async entregar(sobre: unknown) {
      const canal = new CanalFalso();
      const mensaje = mensajeFalso(sobre);
      await consumidor.manejarMensaje(
        canal as unknown as ConfirmChannel,
        mensaje as unknown as ConsumeMessage,
      );
      expect(canal.acks).toEqual([mensaje]);
      expect(canal.nacks).toHaveLength(0);
      return canal.publicaciones;
    },
  };
}

describe('ATENCION_FINALIZADA (contrato de M2-010)', () => {
  it('resuelve AtencionFinalizadaConsumer desde AppModule con RabbitMQ desactivado', async () => {
    const entorno = jest.replaceProperty(process, 'env', {
      ...process.env,
      DATABASE_URL: 'postgresql://u:p@localhost:5432/agenda',
      RABBITMQ_URL: '',
      PLATAFORMA_PUBLIC_KEY_PEM: '',
      PLATAFORMA_JWKS_URL: 'http://localhost:9/jwks',
      PLATAFORMA_BASE_URL: 'http://localhost:9',
      PACIENTES_BASE_URL: 'http://localhost:9',
    });
    try {
      const { AppModule } = await import('../../src/app.module');
      const modulo = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PrismaService)
        .useValue({})
        .compile();
      try {
        expect(modulo.get(ConexionRabbit).estaDesactivada()).toBe(true);
        expect(modulo.get(MARCAR_CITA_COMO_ATENDIDA)).toBeInstanceOf(MarcarCitaComoAtendidaService);
        expect(modulo.get(AtencionFinalizadaConsumer).configuracionCola.cola).toBe(cola);
      } finally {
        await modulo.close();
      }
    } finally {
      entorno.restore();
    }
  });

  it('Cierre con el ejemplo completo del contrato y la clínica del sobre', async () => {
    const { entregar, eventos, actualizar, bloquear, fila } = preparar();
    expect(await entregar(ejemplo)).toEqual([]);
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('PROCESADO');
    expect(fila()).toMatchObject({ estado: 'ATENDIDA', atencionId: datos.atencionId, version: 2 });
    expect(bloquear).toHaveBeenCalledWith(ejemplo.clinicaId, datos.citaId, expect.any(Object));
    expect(actualizar.mock.calls[0][3]).toMatchObject({
      atendidaEn: new Date(datos.finalizadaEn),
      usuarioId: datos.veterinario.usuarioId,
    });
    expect(actualizar.mock.calls[0][4]).toBe(bloquear.mock.calls[0][2]);
  });

  it('Sin cita registra PROCESADO sin consultar la agenda', async () => {
    const { entregar, eventos, bloquear, actualizar } = preparar();
    expect(
      await entregar({ ...ejemplo, datos: { ...datos, tipo: 'EVOLUCION', citaId: null } }),
    ).toEqual([]);
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('PROCESADO');
    expect(bloquear).not.toHaveBeenCalled();
    expect(actualizar).not.toHaveBeenCalled();
  });

  it('Reenvío con el mismo eventoId no repite el efecto y con otro eventoId conserva la cita', async () => {
    const { entregar, eventos, bloquear, actualizar, fila } = preparar();
    expect(await entregar(ejemplo)).toEqual([]);
    const aplicada = fila();
    expect(await entregar(ejemplo)).toEqual([]);
    expect(bloquear).toHaveBeenCalledTimes(1);
    const reenvio = { ...ejemplo, eventoId: '88888888-7777-4666-8555-000000000000' };
    expect(await entregar(reenvio)).toEqual([]);
    expect(bloquear).toHaveBeenCalledTimes(2);
    expect(actualizar).toHaveBeenCalledTimes(1);
    expect(fila()).toEqual(aplicada);
    expect(eventos.estadoDe(reenvio.eventoId)).toBe('PROCESADO');
  });

  it('manda a la DLQ como RECHAZADO un sobre sin clinicaId', async () => {
    const { clinicaId: _omitida, ...sinClinica } = ejemplo;
    const { entregar, eventos, bloquear } = preparar();
    const publicaciones = await entregar(sinClinica);
    expect(publicaciones).toHaveLength(1);
    expect(publicaciones[0]).toMatchObject({
      routingKey: `${cola}.dlq`,
      opciones: {
        headers: {
          'x-estado': 'RECHAZADO',
          'x-codigo-error': 'SOBRE_INVALIDO',
          'x-motivo': expect.stringContaining('clinicaId'),
        },
      },
    });
    expect(publicaciones[0].opciones.headers).not.toHaveProperty('x-retry-count');
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('RECHAZADO');
    expect(bloquear).not.toHaveBeenCalled();
  });

  it.each([
    ['moduloOrigen distinto de PACIENTES', { moduloOrigen: 'AGENDA' }],
    ['version distinta de 1', { version: 2 }],
  ])('rechaza el sobre con %s sin reintentar ni tocar la agenda', async (_campo, cambios) => {
    const { entregar, eventos, bloquear, actualizar } = preparar();
    const publicaciones = await entregar({ ...ejemplo, ...cambios });
    expect(publicaciones).toHaveLength(1);
    expect(publicaciones[0]).toMatchObject({
      routingKey: `${cola}.dlq`,
      opciones: { headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'SOBRE_EVENTO_INVALIDO' } },
    });
    expect(publicaciones[0].opciones.headers).not.toHaveProperty('x-retry-count');
    expect(eventos.filas.get(ejemplo.eventoId)).toMatchObject({
      estado: 'RECHAZADO',
      codigoError: 'SOBRE_EVENTO_INVALIDO',
    });
    expect(bloquear).not.toHaveBeenCalled();
    expect(actualizar).not.toHaveBeenCalled();
  });

  it.each([
    ['atencionId', { atencionId: 'atención' }],
    ['citaId', { citaId: '' }],
    ['sedeId', { sedeId: null }],
    ['finalizadaEn sin offset', { finalizadaEn: '2026-12-01T23:40:00' }],
    ['finalizadaEn con día inválido', { finalizadaEn: '2026-02-29T23:40:00-05:00' }],
    ['veterinario.usuarioId', { veterinario: {} }],
  ])('rechaza el campo inválido %s sin reintentar', async (_campo, cambios) => {
    const { entregar, eventos, bloquear } = preparar();
    const publicaciones = await entregar({ ...ejemplo, datos: { ...datos, ...cambios } });
    expect(publicaciones).toHaveLength(1);
    expect(publicaciones[0]).toMatchObject({
      routingKey: `${cola}.dlq`,
      opciones: { headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'SOBRE_EVENTO_INVALIDO' } },
    });
    expect(publicaciones[0].opciones.headers).not.toHaveProperty('x-retry-count');
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('RECHAZADO');
    expect(bloquear).not.toHaveBeenCalled();
  });

  it.each(['CITA_NO_ENCONTRADA', 'TRANSICION_NO_PERMITIDA'])(
    '%s deja el aviso en REVISION_MANUAL y la cita intacta',
    async (codigoError) => {
      const { entregar, eventos, bloquear, actualizar, fila } = preparar();
      const registrarEstado = jest.spyOn(eventos, 'registrarEstado');
      if (codigoError === 'CITA_NO_ENCONTRADA') bloquear.mockResolvedValue(null);
      else bloquear.mockResolvedValue({ ...fila(), estado: 'ATENDIDA', atencionId: datos.citaId });
      const publicaciones = await entregar(ejemplo);
      expect(publicaciones).toHaveLength(1);
      expect(publicaciones[0]).toMatchObject({
        routingKey: `${cola}.dlq`,
        opciones: { headers: { 'x-estado': 'REVISION_MANUAL', 'x-codigo-error': codigoError } },
      });
      expect(publicaciones[0].opciones.headers).not.toHaveProperty('x-retry-count');
      expect(eventos.filas.get(ejemplo.eventoId)).toMatchObject({
        estado: 'REVISION_MANUAL',
        codigoError,
      });
      expect(registrarEstado).toHaveBeenCalledTimes(1);
      expect(registrarEstado).toHaveBeenCalledWith(
        expect.objectContaining({ estado: 'REVISION_MANUAL', codigoError }),
      );
      expect(actualizar).not.toHaveBeenCalled();
    },
  );

  it.each(['inbox', 'UPDATE'])(
    'revierte la transacción cuando falla %s y reintenta',
    async (operacion) => {
      const { entregar, eventos, actualizar, fila } = preparar();
      const anterior = fila();
      const fallar = new Error('conexión interrumpida');
      if (operacion === 'inbox') {
        const reclamar = eventos.reclamar.bind(eventos);
        jest.spyOn(eventos, 'reclamar').mockImplementationOnce(async (evento, nombreCola) => {
          await reclamar(evento, nombreCola);
          throw fallar;
        });
      } else {
        const aplicar = actualizar.getMockImplementation()!;
        actualizar.mockImplementationOnce(async (...args) => {
          await aplicar(...args);
          throw fallar;
        });
      }
      expect(await entregar(ejemplo)).toEqual([
        expect.objectContaining({
          routingKey: `${cola}.retry.30s`,
          opciones: expect.objectContaining({ headers: { 'x-retry-count': 1 } }),
        }),
      ]);
      expect(eventos.estadoDe(ejemplo.eventoId)).toBeUndefined();
      expect(fila()).toEqual(anterior);
      if (operacion === 'inbox') expect(actualizar).not.toHaveBeenCalled();
      expect(await entregar(ejemplo)).toEqual([]);
      expect(eventos.estadoDe(ejemplo.eventoId)).toBe('PROCESADO');
      expect(fila().estado).toBe('ATENDIDA');
    },
  );

  it('declara las tres colas y enlaza el aviso y el retorno del reintento', async () => {
    const canal = new CanalFalso();
    await declararTopologia(canal, MODULO);
    expect(canal.assertQueue).toHaveBeenCalledWith(cola, {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': 'agenda.direct',
        'x-dead-letter-routing-key': `${cola}.dlq`,
      },
    });
    expect(canal.assertQueue).toHaveBeenCalledWith(`${cola}.retry.30s`, {
      durable: true,
      arguments: {
        'x-message-ttl': 30_000,
        'x-dead-letter-exchange': 'agenda.direct',
        'x-dead-letter-routing-key': cola,
      },
    });
    expect(canal.assertQueue).toHaveBeenCalledWith(`${cola}.dlq`, { durable: true });
    expect(
      canal.bindQueue.mock.calls.filter(
        ([nombre, exchange]) => nombre === cola && exchange === 'veterinaria.events',
      ),
    ).toEqual([[cola, 'veterinaria.events', 'pacientes.atencion.finalizada']]);
    for (const nombre of [cola, `${cola}.retry.30s`, `${cola}.dlq`]) {
      expect(canal.bindQueue).toHaveBeenCalledWith(nombre, 'agenda.direct', nombre);
    }
  });
});
