// Feature M1-004
// Prueba de contrato (T015): el `TUTOR_ACTUALIZADO` con motivo CAMBIO_DE_TUTOR que M1-004 escribe en
// el outbox coincide con `docs/contratos-integracion.md` de la raíz del repositorio, que manda sobre
// los campos. LEE ese documento (routing key, tabla de campos de `datos` y sobre de ejemplo) y
// compara contra el sobre REAL que produce el adaptador (`TutorEventosOutbox` + `FabricaSobres` +
// outbox) y contra el que sale de `PATCH /api/mascotas/{mascotaId}/tutor` por la API. (El plan lo
// nombra `*.contract-spec.ts`; Jest solo recoge `*.spec.ts`. El de M1-003, que publica el mismo
// evento con otro motivo, es `tutor-actualizado.publicacion.spec.ts`.)
import { readFileSync } from 'node:fs';
import request from 'supertest';
import { Tutor } from '../../src/domain/model/registro/tutor';
import { datosDeTutorActualizado } from '../../src/domain/model/registro/tutor-actualizado';
import { PATRON_UUID, type SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaSobres } from '../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { TutorEventosOutbox } from '../../src/infrastructure/adapters/out/messaging/tutor-eventos.outbox';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { crearAppRegistro, type AppRegistro } from '../support/app-registro';
import {
  contrato,
  leerContrato,
  problemasContraContrato,
  RUTA_COPIA_M1_004,
} from '../support/contrato-cambio-de-tutor';
import { claimsBase, firmarToken } from '../support/tokens';
import { OutboxDelModulo } from '../support/tutores-memoria';

const ejemplo = contrato.ejemplo;
const datosEjemplo = ejemplo.datos as {
  tutor: {
    tutorId: string;
    nombre: string;
    tipoDocumento: string;
    numeroDocumento: string;
    email: string;
    telefono: string;
    aceptaRecordatorios: boolean;
  };
};
const MASCOTA_ID = '6c7d8e9f-0a1b-4c2d-8e3f-4a5b6c7d8e9f';

/** El tutor NUEVO de la transferencia, con los datos del ejemplo del contrato. */
function tutorNuevo(cambios: Record<string, unknown> = {}): Tutor {
  const t = datosEjemplo.tutor;
  const [nombres, apellidos] = t.nombre.split(' ');
  return Tutor.crear(
    {
      id: t.tutorId,
      clinicaId: ejemplo.clinicaId,
      tipoDocumento: t.tipoDocumento,
      numeroDocumento: t.numeroDocumento,
      nombres,
      apellidos,
      email: t.email,
      telefono: t.telefono,
      aceptaRecordatorios: t.aceptaRecordatorios,
      ...cambios,
    },
    new Date(ejemplo.ocurridoEn),
  );
}

/** Publica con el adaptador real (fábrica de sobres + outbox) y devuelve la fila del outbox. */
async function publicar(tutor: Tutor, zonaHoraria = ejemplo.zonaHoraria) {
  const contexto = new ContextoPeticionService();
  const outbox = new OutboxDelModulo();
  const adaptador = new TutorEventosOutbox(new FabricaSobres(contexto), outbox);
  const ocurridoEn = new Date(ejemplo.ocurridoEn);
  await contexto.iniciar(
    {
      clinicaId: ejemplo.clinicaId,
      roles: ['RECEPCIONISTA'],
      sedes: [],
      zonaHoraria,
      correlacionId: ejemplo.correlacionId,
    },
    () =>
      adaptador.tutorActualizado(
        datosDeTutorActualizado(tutor, ocurridoEn, zonaHoraria, { mascotaId: MASCOTA_ID }),
        ocurridoEn,
        { __tipo: 'ContextoTransaccion' },
      ),
  );
  expect(outbox.filas).toHaveLength(1);
  return outbox.filas[0];
}

describe('contrato TUTOR_ACTUALIZADO (M1-004): lectura de docs/contratos-integracion.md', () => {
  it('la prueba lee el contrato de verdad: M1-004 es publicador y CAMBIO_DE_TUTOR es un motivo válido', () => {
    expect(contrato.campos.map((c) => c.campo)).toEqual([
      'motivo',
      'mascotaId',
      'tutor.tutorId',
      'tutor.nombre',
      'tutor.tipoDocumento',
      'tutor.numeroDocumento',
      'tutor.email',
      'tutor.telefono',
      'tutor.aceptaRecordatorios',
      'actualizadoEn',
    ]);
    expect(contrato.exchange).toBe('veterinaria.events');
    expect(contrato.publica).toContain('M1-004');
    expect(contrato.cuando).toContain('una mascota pasa a otro tutor (M1-004)');
    const motivo = contrato.campos.find((c) => c.campo === 'motivo')!;
    expect(motivo.regla).toContain('`CAMBIO_DE_TUTOR` (M1-004)');
    const mascotaId = contrato.campos.find((c) => c.campo === 'mascotaId')!;
    expect(mascotaId.obligatorio).toBe(false);
    expect(mascotaId.regla).toContain('Solo con `CAMBIO_DE_TUTOR`');
    expect(contrato.consumidores).toEqual(['M2-018']);
  });

  it('la copia del contrato dentro de la feature no se desvía del documento de la raíz', () => {
    expect(leerContrato(readFileSync(RUTA_COPIA_M1_004, 'utf8'))).toEqual(contrato);
  });
});

describe('contrato TUTOR_ACTUALIZADO (M1-004): lo que M1-004 publica', () => {
  it('usa la routing key del contrato, la declarada en la configuración del módulo y la escrita en el outbox', async () => {
    expect(MODULO.eventosPublicados).toContainEqual({
      tipoEvento: 'TUTOR_ACTUALIZADO',
      routingKey: contrato.routingKey,
    });
    const fila = await publicar(tutorNuevo());
    expect(fila.routingKey).toBe(contrato.routingKey);
    expect(fila.tipoEvento).toBe('TUTOR_ACTUALIZADO');
  });

  it('con los datos del ejemplo, el sobre es IGUAL al de ejemplo salvo `motivo` y `mascotaId` (los de M1-004)', async () => {
    const fila = await publicar(tutorNuevo());
    const esperado = {
      ...ejemplo,
      eventoId: fila.sobre.eventoId,
      datos: { ...datosEjemplo, motivo: 'CAMBIO_DE_TUTOR', mascotaId: MASCOTA_ID },
    };
    expect(fila.sobre).toEqual(esperado);
    expect(PATRON_UUID.test(fila.sobre.eventoId)).toBe(true);
    expect(fila.sobre.eventoId).not.toBe(ejemplo.eventoId);
  });

  it('cumple cada fila de la tabla de campos (tipo, obligatoriedad y reglas) y no agrega campos', async () => {
    const fila = await publicar(tutorNuevo({ aceptaRecordatorios: true }));
    expect(problemasContraContrato(fila.sobre, 'CAMBIO_DE_TUTOR')).toEqual([]);
  });

  it('un tutor nuevo sin correo ni teléfono publica nulos, no omite los campos', async () => {
    const fila = await publicar(tutorNuevo({ email: undefined, telefono: undefined }));
    expect(problemasContraContrato(fila.sobre, 'CAMBIO_DE_TUTOR')).toEqual([]);
    const tutor = (fila.sobre.datos as { tutor: { email: unknown; telefono: unknown } }).tutor;
    expect(tutor.email).toBeNull();
    expect(tutor.telefono).toBeNull();
  });

  it('las fechas llevan el offset de la zona horaria del token (no el de la máquina)', async () => {
    const fila = await publicar(tutorNuevo(), 'America/Mexico_City');
    expect(fila.sobre.zonaHoraria).toBe('America/Mexico_City');
    expect(fila.sobre.ocurridoEn).toBe('2026-12-03T09:00:00-06:00');
    expect((fila.sobre.datos as { actualizadoEn: string }).actualizadoEn).toBe(
      '2026-12-03T09:00:00-06:00',
    );
    expect(problemasContraContrato(fila.sobre, 'CAMBIO_DE_TUTOR')).toEqual([]);
  });

  it('el evento llega serializable como JSON sin perder nada (es lo que va al outbox y a RabbitMQ)', async () => {
    const fila = await publicar(tutorNuevo());
    expect(JSON.parse(JSON.stringify(fila.sobre))).toEqual(fila.sobre);
  });

  it('la comprobación no es vacía: detecta un motivo equivocado, un mascotaId ausente y campos de más o de menos', async () => {
    const fila = await publicar(tutorNuevo());
    const datos = fila.sobre.datos as Record<string, unknown>;
    const con = (cambios: Record<string, unknown>): SobreEvento => ({
      ...fila.sobre,
      datos: { ...datos, ...cambios },
    });
    expect(problemasContraContrato(fila.sobre, 'DATOS_DE_CONTACTO')).not.toEqual([]);
    expect(problemasContraContrato(con({ mascotaId: null }), 'CAMBIO_DE_TUTOR')).not.toEqual([]);
    expect(problemasContraContrato(con({ motivo: 'OTRO' }), 'CAMBIO_DE_TUTOR')).not.toEqual([]);
    expect(problemasContraContrato(con({ extra: 1 }), 'CAMBIO_DE_TUTOR')).not.toEqual([]);
    expect(
      problemasContraContrato(con({ tutor: { tutorId: 'x' } }), 'CAMBIO_DE_TUTOR'),
    ).not.toEqual([]);
  });
});

describe('contrato TUTOR_ACTUALIZADO (M1-004): el evento que sale de PATCH /api/mascotas/{mascotaId}/tutor', () => {
  let m1: AppRegistro;
  beforeAll(async () => {
    m1 = await crearAppRegistro();
  });
  afterAll(async () => {
    await m1.app.close();
  });

  it('el evento escrito en el outbox por la API cumple el contrato completo y lleva al tutor NUEVO', async () => {
    const token = firmarToken(
      m1.par,
      claimsBase({ roles: ['RECEPCIONISTA'], clinicaId: ejemplo.clinicaId }),
    );
    const como = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
    const tutor = async (numeroDocumento: string, nombres: string) =>
      (
        await como(request(m1.url).post('/api/tutores'))
          .send({
            tipoDocumento: 'CC',
            numeroDocumento,
            nombres,
            apellidos: 'Pérez',
            email: `${nombres.toLowerCase()}@example.com`,
            telefono: '3001234567',
            aceptaRecordatorios: nombres === 'Carlos',
          })
          .expect(201)
      ).body.tutorId as string;
    const ana = await tutor('1082345678', 'Ana');
    const carlos = await tutor('52345678', 'Carlos');
    const canino = (
      (await como(request(m1.url).get('/api/especies')).expect(200)).body.items as Array<{
        codigo: string;
        especieId: string;
      }>
    ).find((e) => e.codigo === 'CANINO')!.especieId;
    const mascota = (
      await como(request(m1.url).post('/api/mascotas'))
        .send({
          tutorId: ana,
          nombre: 'Luna',
          especieId: canino,
          sexo: 'HEMBRA',
          esterilizado: false,
          tamano: 'MEDIANO',
        })
        .expect(201)
    ).body.mascotaId as string;

    await como(request(m1.url).patch(`/api/mascotas/${mascota}/tutor`))
      .set('X-Correlacion-Id', ejemplo.correlacionId)
      .send({ tutorId: carlos, version: 1 })
      .expect(200);

    expect(m1.outbox.filas).toHaveLength(1);
    const fila = m1.outbox.filas[0];
    expect(fila.routingKey).toBe(contrato.routingKey);
    expect(problemasContraContrato(fila.sobre, 'CAMBIO_DE_TUTOR')).toEqual([]);
    expect(fila.sobre.clinicaId).toBe(ejemplo.clinicaId);
    expect(fila.sobre.correlacionId).toBe(ejemplo.correlacionId);
    const datos = fila.sobre.datos as { mascotaId: string; tutor: Record<string, unknown> };
    expect(datos.mascotaId).toBe(mascota);
    expect(datos.tutor).toEqual({
      tutorId: carlos,
      nombre: 'Carlos Pérez',
      tipoDocumento: 'CC',
      numeroDocumento: '52345678',
      email: 'carlos@example.com',
      telefono: '3001234567',
      aceptaRecordatorios: true,
    });
    expect(datos.tutor.tutorId).not.toBe(ana);
  });
});
