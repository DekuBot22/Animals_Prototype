// Feature M2-016
import { Test } from '@nestjs/testing';
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { ProcesarEventoService } from '../../src/application/services/procesar-evento.service';
import { ProgramarAvisoDeProximaVacunaService } from '../../src/application/services/recordatorios/programar-aviso-de-proxima-vacuna.service';
import { PROGRAMAR_AVISO_DE_PROXIMA_VACUNA } from '../../src/domain/ports/in/recordatorios/programar-aviso-de-proxima-vacuna.use-case';
import type { EventoProcesadoPort } from '../../src/domain/ports/out/evento-procesado.port';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { VacunaAplicadaConsumer } from '../../src/infrastructure/adapters/in/messaging/recordatorios/vacuna-aplicada.consumer';
import { ConexionRabbit } from '../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { declararTopologia } from '../../src/infrastructure/adapters/out/messaging/topologia';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { EventosProcesadosMemoria, TransaccionMemoria } from '../support/dobles';
import { ejemploVacunaAplicada as ejemplo } from '../support/vacuna-aplicada';

const cola = 'agenda.vacuna-aplicada';

function preparar() {
  const eventos = new EventosProcesadosMemoria();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(eventos);
  const programar = jest.fn().mockResolvedValue(undefined);
  const consumidor = new VacunaAplicadaConsumer(
    {} as ConexionRabbit,
    new ProcesarEventoService(transaccion, eventos),
    new ContextoPeticionService(),
    { programar },
  );

  return {
    eventos,
    programar,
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

function alterar(ruta: string, valor: unknown) {
  let padre = structuredClone(ejemplo) as unknown as Record<string, unknown>;
  const segmentos = ruta.split('.');
  const campo = segmentos.pop()!;
  const sobre = padre;
  for (const segmento of segmentos) padre = padre[segmento] as Record<string, unknown>;
  if (valor === undefined) delete padre[campo];
  else padre[campo] = valor;
  return sobre;
}

const camposUuid = [
  'eventoId',
  'clinicaId',
  'correlacionId',
  'datos.aplicacionId',
  'datos.atencionId',
  'datos.sedeId',
  'datos.mascota.mascotaId',
  'datos.tutor.tutorId',
  'datos.vacuna.productoId',
  'datos.vacuna.loteId',
];
const camposTexto = [
  'datos.mascota.nombre',
  'datos.mascota.especieCodigo',
  'datos.tutor.nombre',
  'datos.vacuna.nombre',
  'datos.vacuna.codigoLote',
  'datos.vacuna.dosisCodigo',
  'datos.vacuna.dosisNombre',
];
const camposObligatorios = [
  ...camposUuid,
  ...camposTexto,
  'tipoEvento',
  'version',
  'ocurridoEn',
  'moduloOrigen',
  'zonaHoraria',
  'datos',
  'datos.aplicadaEn',
  'datos.mascota',
  'datos.tutor',
  'datos.tutor.aceptaRecordatorios',
  'datos.vacuna',
];

describe('VACUNA_APLICADA (contrato de M2-016)', () => {
  it('resuelve VacunaAplicadaConsumer desde AppModule con RabbitMQ desactivado', async () => {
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
        expect(modulo.get(VacunaAplicadaConsumer).configuracionCola.cola).toBe(cola);
        expect(modulo.get(PROGRAMAR_AVISO_DE_PROXIMA_VACUNA)).toBeInstanceOf(
          ProgramarAvisoDeProximaVacunaService,
        );
      } finally {
        await modulo.close();
      }
    } finally {
      entorno.restore();
    }
  });

  it('procesa y traduce el ejemplo completo del contrato', async () => {
    const { entregar, eventos, programar } = preparar();
    const reclamar = jest.spyOn(eventos as EventoProcesadoPort, 'reclamar');

    expect(await entregar(ejemplo)).toEqual([]);
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('PROCESADO');
    expect(programar).toHaveBeenCalledWith(
      {
        clinicaId: ejemplo.clinicaId,
        sedeId: ejemplo.datos.sedeId,
        zonaHoraria: 'America/Bogota',
        aplicacionId: ejemplo.datos.aplicacionId,
        aplicadaEn: new Date('2026-12-02T15:10:00Z'),
        contactoActualizadoEn: new Date('2026-12-02T15:15:00Z'),
        proximaDosisFecha: '2027-12-02',
        mascotaId: ejemplo.datos.mascota.mascotaId,
        mascotaNombre: 'Luna',
        tutorId: ejemplo.datos.tutor.tutorId,
        tutorNombre: 'Ana Pérez',
        tutorEmail: 'ana@example.com',
        tutorTelefono: '3001234567',
        aceptaRecordatorios: true,
        vacunaNombre: 'Vacuna antirrábica',
        dosisCodigo: 'RABIA',
        dosisNombre: 'Rabia (refuerzo anual)',
      },
      reclamar.mock.calls[0][2],
    );
  });

  it.each([undefined, null])('procesa los campos opcionales con valor %s', async (valor) => {
    const { entregar, programar } = preparar();
    const sobre = {
      ...ejemplo,
      datos: {
        ...ejemplo.datos,
        proximaDosisFecha: valor,
        tutor: { ...ejemplo.datos.tutor, email: valor, telefono: valor },
      },
    };
    expect(await entregar(sobre)).toEqual([]);
    expect(programar).toHaveBeenCalledWith(
      expect.objectContaining({
        proximaDosisFecha: null,
        tutorEmail: null,
        tutorTelefono: null,
      }),
      expect.anything(),
    );
  });

  it.each([
    ['', '', null, null],
    ['   ', '   ', null, null],
    ['  ana@example.com  ', '  3001234567  ', 'ana@example.com', '3001234567'],
  ])(
    'Contacto del tutor: normaliza correo %p y teléfono %p',
    async (email, telefono, tutorEmail, tutorTelefono) => {
      const { entregar, eventos, programar } = preparar();
      const sobre = {
        ...ejemplo,
        datos: { ...ejemplo.datos, tutor: { ...ejemplo.datos.tutor, email, telefono } },
      };

      expect(await entregar(sobre)).toEqual([]);
      expect(eventos.estadoDe(sobre.eventoId)).toBe('PROCESADO');
      expect(programar).toHaveBeenCalledWith(
        expect.objectContaining({ tutorEmail, tutorTelefono }),
        expect.anything(),
      );
    },
  );

  it('Reenvío: el inbox evita que el mismo eventoId repita el efecto', async () => {
    const { entregar, eventos, programar } = preparar();
    expect(await entregar(ejemplo)).toEqual([]);
    expect(await entregar(ejemplo)).toEqual([]);
    expect(programar).toHaveBeenCalledTimes(1);
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('PROCESADO');
  });

  it.each<[string, unknown]>([
    ...camposObligatorios.map((campo): [string, undefined] => [campo, undefined]),
    ...camposUuid.map((campo): [string, string] => [campo, 'uuid-invalido']),
    ...camposTexto.map((campo): [string, string] => [campo, '  ']),
    ['moduloOrigen', 'AGENDA'],
    ['version', 2],
    ['ocurridoEn', '2026-12-02T10:15:00'],
    ['datos.aplicadaEn', '2026-12-02T10:10:00'],
    ['datos.aplicadaEn', '2026-02-30T10:10:00-05:00'],
    ['datos.proximaDosisFecha', '2027-02-29'],
    ['datos.proximaDosisFecha', '2027-2-02'],
    ['datos.proximaDosisFecha', 20271202],
    ['datos.tutor.aceptaRecordatorios', 'true'],
    ['zonaHoraria', 'Bogota/Colombia'],
    ['zonaHoraria', '+05:00'],
    ['datos.tutor.email', 123],
    ['datos.tutor.telefono', false],
    ['datos.mascota', []],
    ['datos.vacuna', null],
  ])('envía a la DLQ sin reintentos el campo %s con valor %p', async (campo, valor) => {
    const { entregar, eventos, programar } = preparar();
    const publicaciones = await entregar(alterar(campo, valor));
    expect(publicaciones).toHaveLength(1);
    const esCampoDelSobre = !campo.startsWith('datos.');
    const origenOVersion = campo === 'moduloOrigen' || campo === 'version';
    const codigoError =
      esCampoDelSobre && !(origenOVersion && valor !== undefined)
        ? 'SOBRE_INVALIDO'
        : 'SOBRE_EVENTO_INVALIDO';
    expect(publicaciones[0]).toMatchObject({
      exchange: 'agenda.direct',
      routingKey: `${cola}.dlq`,
      opciones: {
        headers: {
          'x-estado': 'RECHAZADO',
          'x-codigo-error':
            valor === '+05:00' ? expect.stringMatching(/^SOBRE_(EVENTO_)?INVALIDO$/) : codigoError,
        },
      },
    });
    expect(publicaciones[0].opciones.headers).not.toHaveProperty('x-retry-count');
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe(campo === 'eventoId' ? undefined : 'RECHAZADO');
    expect(programar).not.toHaveBeenCalled();
  });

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
    ).toEqual([[cola, 'veterinaria.events', 'pacientes.vacuna.aplicada']]);
    for (const nombre of [cola, `${cola}.retry.30s`, `${cola}.dlq`]) {
      expect(canal.bindQueue).toHaveBeenCalledWith(nombre, 'agenda.direct', nombre);
    }
  });
});
