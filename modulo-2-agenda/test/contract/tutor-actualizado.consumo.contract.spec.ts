// Feature M2-018
import { Test } from '@nestjs/testing';
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { ProcesarEventoService } from '../../src/application/services/procesar-evento.service';
import { ActualizarContactoDelTutorService } from '../../src/application/services/recordatorios/actualizar-contacto-del-tutor.service';
import { ACTUALIZAR_CONTACTO_DEL_TUTOR } from '../../src/domain/ports/in/recordatorios/actualizar-contacto-del-tutor.use-case';
import type { EventoProcesadoPort } from '../../src/domain/ports/out/evento-procesado.port';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { TutorActualizadoConsumer } from '../../src/infrastructure/adapters/in/messaging/recordatorios/tutor-actualizado.consumer';
import { ConexionRabbit } from '../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { declararTopologia } from '../../src/infrastructure/adapters/out/messaging/topologia';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { EventosProcesadosMemoria, TransaccionMemoria } from '../support/dobles';
import { ejemploTutorActualizado as ejemplo } from '../support/tutor-actualizado';

const cola = 'agenda.tutor-actualizado';

function preparar() {
  const eventos = new EventosProcesadosMemoria();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(eventos);
  const actualizar = jest.fn().mockResolvedValue(undefined);
  const consumidor = new TutorActualizadoConsumer(
    {} as ConexionRabbit,
    new ProcesarEventoService(transaccion, eventos),
    new ContextoPeticionService(),
    { actualizar },
  );
  return {
    eventos,
    actualizar,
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

describe('TUTOR_ACTUALIZADO (contrato de M2-018)', () => {
  it('resuelve el consumidor y su caso de uso desde AppModule', async () => {
    const entorno = jest.replaceProperty(process, 'env', {
      ...process.env,
      DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/agenda',
      RABBITMQ_URL: '',
      PLATAFORMA_PUBLIC_KEY_PEM: '',
      PLATAFORMA_JWKS_URL: 'http://127.0.0.1:9/jwks',
      PLATAFORMA_BASE_URL: 'http://127.0.0.1:9',
      PACIENTES_BASE_URL: 'http://127.0.0.1:9',
    });
    try {
      const { AppModule } = await import('../../src/app.module');
      const modulo = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PrismaService)
        .useValue({})
        .compile();
      try {
        expect(modulo.get(TutorActualizadoConsumer).configuracionCola.cola).toBe(cola);
        expect(modulo.get(ACTUALIZAR_CONTACTO_DEL_TUTOR)).toBeInstanceOf(
          ActualizarContactoDelTutorService,
        );
      } finally {
        await modulo.close();
      }
    } finally {
      entorno.restore();
    }
  });

  it('procesa el ejemplo del contrato en la transacción del inbox', async () => {
    const { entregar, eventos, actualizar } = preparar();
    const reclamar = jest.spyOn(eventos as EventoProcesadoPort, 'reclamar');
    expect(await entregar(ejemplo)).toEqual([]);
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('PROCESADO');
    expect(actualizar).toHaveBeenCalledWith(
      {
        clinicaId: ejemplo.clinicaId,
        motivo: 'DATOS_DE_CONTACTO',
        actualizadoEn: new Date('2026-12-03T15:00:00Z'),
        contacto: {
          tutorId: ejemplo.datos.tutor.tutorId,
          tutorNombre: 'Ana Pérez',
          tutorEmail: 'ana.perez@example.com',
          tutorTelefono: '3001234567',
          aceptaRecordatorios: false,
        },
      },
      reclamar.mock.calls[0][2],
    );
  });

  it('envía a la DLQ el sobre sin clinicaId y registra RECHAZADO', async () => {
    const { entregar, eventos, actualizar } = preparar();
    const sobre: Partial<typeof ejemplo> = { ...ejemplo };
    delete sobre.clinicaId;
    const publicaciones = await entregar(sobre);
    expect(publicaciones).toHaveLength(1);
    expect(publicaciones[0]).toMatchObject({
      exchange: 'agenda.direct',
      routingKey: `${cola}.dlq`,
      opciones: { headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'SOBRE_INVALIDO' } },
    });
    expect(publicaciones[0].opciones.headers).not.toHaveProperty('x-retry-count');
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('RECHAZADO');
    expect(actualizar).not.toHaveBeenCalled();
  });

  it.each([{ moduloOrigen: 'AGENDA' }, { version: 2 }, { zonaHoraria: '+05:00' }])(
    'rechaza un sobre con %p y lo envía a la DLQ sin reintentos',
    async (campos) => {
      const { entregar, eventos, actualizar } = preparar();
      const publicaciones = await entregar({ ...ejemplo, ...campos });
      expect(publicaciones).toHaveLength(1);
      expect(publicaciones[0]).toMatchObject({
        exchange: 'agenda.direct',
        routingKey: `${cola}.dlq`,
        opciones: { headers: { 'x-estado': 'RECHAZADO' } },
      });
      expect(publicaciones[0].opciones.headers).not.toHaveProperty('x-retry-count');
      expect(eventos.estadoDe(ejemplo.eventoId)).toBe('RECHAZADO');
      expect(actualizar).not.toHaveBeenCalled();
    },
  );

  it.each([
    { tutor: undefined },
    { motivo: undefined },
    { motivo: 'OTRO' },
    { motivo: 'CAMBIO_DE_TUTOR', mascotaId: null },
    { motivo: 'CAMBIO_DE_TUTOR', mascotaId: 'inválido' },
    { mascotaId: ejemplo.datos.tutor.tutorId },
    { actualizadoEn: '2026-12-03T10:00:00' },
    { actualizadoEn: undefined },
    { tutor: { ...ejemplo.datos.tutor, tipoDocumento: undefined } },
    { tutor: { ...ejemplo.datos.tutor, tipoDocumento: '' } },
    { tutor: { ...ejemplo.datos.tutor, tipoDocumento: '   ' } },
    { tutor: { ...ejemplo.datos.tutor, numeroDocumento: undefined } },
    { tutor: { ...ejemplo.datos.tutor, numeroDocumento: '' } },
    { tutor: { ...ejemplo.datos.tutor, numeroDocumento: '   ' } },
    { tutor: { ...ejemplo.datos.tutor, email: 1 } },
    { tutor: { ...ejemplo.datos.tutor, telefono: {} } },
  ])('rechaza datos inválidos %p sin reintento', async (datos) => {
    const { entregar, eventos, actualizar } = preparar();
    const publicaciones = await entregar({ ...ejemplo, datos: { ...ejemplo.datos, ...datos } });
    expect(publicaciones).toHaveLength(1);
    expect(publicaciones[0]).toMatchObject({
      routingKey: `${cola}.dlq`,
      opciones: { headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'SOBRE_EVENTO_INVALIDO' } },
    });
    expect(publicaciones[0].opciones.headers).not.toHaveProperty('x-retry-count');
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('RECHAZADO');
    expect(actualizar).not.toHaveBeenCalled();
  });

  it('aplica el retiro de autorización con un tipo de documento nuevo para M2', async () => {
    const { entregar, eventos, actualizar } = preparar();
    const tutor = { ...ejemplo.datos.tutor, tipoDocumento: 'OTRO' };
    expect(await entregar({ ...ejemplo, datos: { ...ejemplo.datos, tutor } })).toEqual([]);
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('PROCESADO');
    expect(actualizar).toHaveBeenCalledWith(
      expect.objectContaining({
        contacto: expect.objectContaining({ aceptaRecordatorios: false }),
      }),
      expect.anything(),
    );
  });

  it('acepta la ausencia de mascotaId y de los dos canales opcionales', async () => {
    const { entregar, actualizar } = preparar();
    const tutor = { ...ejemplo.datos.tutor, email: undefined, telefono: undefined };
    const sobre = { ...ejemplo, datos: { ...ejemplo.datos, tutor, mascotaId: undefined } };
    expect(await entregar(sobre)).toEqual([]);
    expect(actualizar).toHaveBeenCalledWith(
      expect.objectContaining({
        contacto: expect.objectContaining({ tutorEmail: null, tutorTelefono: null }),
      }),
      expect.anything(),
    );
  });

  it('declara las tres colas, el TTL de 30 s y la clave de enrutamiento del evento', async () => {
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
    ).toEqual([[cola, 'veterinaria.events', 'pacientes.tutor.actualizado']]);
    for (const nombre of [cola, `${cola}.retry.30s`, `${cola}.dlq`]) {
      expect(canal.bindQueue).toHaveBeenCalledWith(nombre, 'agenda.direct', nombre);
    }
  });
});
