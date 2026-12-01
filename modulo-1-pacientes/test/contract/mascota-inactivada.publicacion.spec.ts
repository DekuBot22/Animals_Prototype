// Feature M1-005
// Prueba de contrato (T013): el `MASCOTA_INACTIVADA` que M1-005 escribe en el outbox coincide con
// `docs/contratos-integracion.md` de la raíz del repositorio, que manda sobre los campos. LEE ese
// documento (routing key, tabla de campos de `datos`, consumidores y sobre de ejemplo) y compara
// contra el sobre REAL que produce el adaptador (`MascotaEventosOutbox` + `FabricaSobres` +
// outbox) y contra el que sale de `POST /api/mascotas/{mascotaId}/fallecimiento` por la API. (El
// plan la nombra `*.contract-spec.ts`; Jest solo recoge `*.spec.ts`, como en M1-003 y M1-004.)
import { readFileSync } from 'node:fs';
import request from 'supertest';
import {
  datosDeMascotaInactivada,
  TIPO_EVENTO_MASCOTA_INACTIVADA,
} from '../../src/domain/model/registro/mascota-inactivada';
import type { Mascota } from '../../src/domain/model/registro/mascota';
import { PATRON_UUID, type SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaSobres } from '../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { MascotaEventosOutbox } from '../../src/infrastructure/adapters/out/messaging/mascota-eventos.outbox';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { crearAppRegistro, type AppRegistro } from '../support/app-registro';
import {
  contrato,
  leerContrato,
  problemasContraContrato,
  RUTA_COPIA_M1_005,
} from '../support/contrato-mascota-inactivada';
import { unaMascota } from '../support/mascota-ejemplo';
import { claimsBase, firmarToken } from '../support/tokens';
import { OutboxDelModulo } from '../support/tutores-memoria';

const ejemplo = contrato.ejemplo;
const datosEjemplo = ejemplo.datos as {
  mascotaId: string;
  nombre: string;
  motivo: string;
  fecha: string;
  registradaEn: string;
};

/** Una mascota que acaba de fallecer, con los datos del ejemplo del contrato. */
function mascotaFallecida(cambios: { nombre?: string; fecha?: string } = {}): Mascota {
  return unaMascota({
    id: datosEjemplo.mascotaId,
    clinicaId: ejemplo.clinicaId,
    nombre: cambios.nombre ?? datosEjemplo.nombre,
    fechaNacimiento: '2020-01-10',
  }).registrarFallecimiento(
    { fecha: cambios.fecha ?? datosEjemplo.fecha },
    'u-1',
    '2026-12-05',
    new Date(ejemplo.ocurridoEn),
  );
}

/** Publica con el adaptador real (fábrica de sobres + outbox) y devuelve la fila del outbox. */
async function publicar(mascota: Mascota, zonaHoraria = ejemplo.zonaHoraria) {
  const contexto = new ContextoPeticionService();
  const outbox = new OutboxDelModulo();
  const adaptador = new MascotaEventosOutbox(new FabricaSobres(contexto), outbox);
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
      adaptador.mascotaInactivada(datosDeMascotaInactivada(mascota, zonaHoraria), ocurridoEn, {
        __tipo: 'ContextoTransaccion',
      }),
  );
  expect(outbox.filas).toHaveLength(1);
  return outbox.filas[0];
}

describe('contrato MASCOTA_INACTIVADA (M1-005): lectura de docs/contratos-integracion.md', () => {
  it('la prueba lee el contrato de verdad: M1-005 publica, M2-011 consume y los campos son los del contrato', () => {
    expect(contrato.campos.map((c) => c.campo)).toEqual([
      'mascotaId',
      'nombre',
      'motivo',
      'fecha',
      'registradaEn',
    ]);
    expect(contrato.campos.every((c) => c.obligatorio)).toBe(true);
    expect(contrato.exchange).toBe('veterinaria.events');
    expect(contrato.routingKey).toBe('pacientes.mascota.inactivada');
    expect(contrato.publica).toContain('M1-005');
    expect(contrato.consumidores).toEqual(['M2-011']);
    expect(contrato.colas).toEqual(['agenda.mascota-inactivada']);
    const motivo = contrato.campos.find((c) => c.campo === 'motivo')!;
    expect(motivo.regla).toContain('`FALLECIMIENTO`');
    expect(contrato.campos.find((c) => c.campo === 'mascotaId')!.regla).toContain('idempotencia');
  });

  it('la copia del contrato dentro de la feature no se desvía del documento de la raíz', () => {
    expect(leerContrato(readFileSync(RUTA_COPIA_M1_005, 'utf8'))).toEqual(contrato);
  });
});

describe('contrato MASCOTA_INACTIVADA (M1-005): lo que M1-005 publica', () => {
  it('usa la routing key del contrato, la declarada en la configuración del módulo y la escrita en el outbox', async () => {
    expect(MODULO.eventosPublicados).toContainEqual({
      tipoEvento: 'MASCOTA_INACTIVADA',
      routingKey: contrato.routingKey,
    });
    expect(TIPO_EVENTO_MASCOTA_INACTIVADA).toBe(ejemplo.tipoEvento);
    const fila = await publicar(mascotaFallecida());
    expect(fila.routingKey).toBe(contrato.routingKey);
    expect(fila.tipoEvento).toBe('MASCOTA_INACTIVADA');
  });

  it('con los datos del ejemplo, el sobre es IGUAL al de ejemplo salvo el eventoId (nuevo en cada publicación)', async () => {
    const fila = await publicar(mascotaFallecida());
    expect(fila.sobre).toEqual({ ...ejemplo, eventoId: fila.sobre.eventoId });
    expect(PATRON_UUID.test(fila.sobre.eventoId)).toBe(true);
    expect(fila.sobre.eventoId).not.toBe(ejemplo.eventoId);
  });

  it('cumple cada fila de la tabla de campos (tipo, obligatoriedad y reglas) y no agrega campos', async () => {
    const fila = await publicar(mascotaFallecida({ nombre: 'Michi', fecha: '2026-01-31' }));
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
    const datos = fila.sobre.datos as { nombre: string; fecha: string; motivo: string };
    expect(datos).toMatchObject({ nombre: 'Michi', fecha: '2026-01-31', motivo: 'FALLECIMIENTO' });
  });

  it('las fechas llevan el offset de la zona horaria del token (no el de la máquina) y la fecha del fallecimiento no se desplaza', async () => {
    const fila = await publicar(mascotaFallecida(), 'America/Mexico_City');
    expect(fila.sobre.zonaHoraria).toBe('America/Mexico_City');
    expect(fila.sobre.ocurridoEn).toBe('2026-12-05T08:00:00-06:00');
    const datos = fila.sobre.datos as { registradaEn: string; fecha: string };
    expect(datos.registradaEn).toBe('2026-12-05T08:00:00-06:00');
    expect(datos.fecha).toBe('2026-12-04');
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
  });

  it('el evento llega serializable como JSON sin perder nada (es lo que va al outbox y a RabbitMQ)', async () => {
    const fila = await publicar(mascotaFallecida());
    expect(JSON.parse(JSON.stringify(fila.sobre))).toEqual(fila.sobre);
  });

  it('una mascota que no ha fallecido no genera datos del evento', () => {
    expect(() => datosDeMascotaInactivada(unaMascota(), 'America/Bogota')).toThrow();
  });

  it('la comprobación no es vacía: detecta campos de más o de menos, un motivo fuera del contrato y fechas mal formadas', async () => {
    const fila = await publicar(mascotaFallecida());
    const datos = fila.sobre.datos as Record<string, unknown>;
    const con = (cambios: Record<string, unknown>): SobreEvento => ({
      ...fila.sobre,
      datos: { ...datos, ...cambios },
    });
    const sin = (campo: string): SobreEvento => {
      const { [campo]: _quitado, ...resto } = datos;
      return { ...fila.sobre, datos: resto };
    };
    expect(problemasContraContrato(con({ motivo: 'OTRO' }))).not.toEqual([]);
    expect(problemasContraContrato(con({ extra: 1 }))).not.toEqual([]);
    expect(problemasContraContrato(sin('nombre'))).not.toEqual([]);
    expect(problemasContraContrato(con({ mascotaId: null }))).not.toEqual([]);
    expect(problemasContraContrato(con({ fecha: '2026-12-04T00:00:00-05:00' }))).not.toEqual([]);
    expect(problemasContraContrato(con({ registradaEn: '2026-12-05' }))).not.toEqual([]);
    expect(problemasContraContrato({ ...fila.sobre, tipoEvento: 'OTRO' })).not.toEqual([]);
  });
});

describe('contrato MASCOTA_INACTIVADA (M1-005): el evento que sale de POST /api/mascotas/{mascotaId}/fallecimiento', () => {
  let m1: AppRegistro;
  beforeAll(async () => {
    m1 = await crearAppRegistro();
  });
  afterAll(async () => {
    await m1.app.close();
  });

  it('el evento escrito en el outbox por la API cumple el contrato completo, con la mascota, la fecha y la correlación de la petición', async () => {
    const token = firmarToken(
      m1.par,
      claimsBase({ roles: ['RECEPCIONISTA'], clinicaId: ejemplo.clinicaId }),
    );
    const como = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
    const tutor = (
      await como(request(m1.url).post('/api/tutores'))
        .send({
          tipoDocumento: 'CC',
          numeroDocumento: '1082345678',
          nombres: 'Ana',
          apellidos: 'Pérez',
        })
        .expect(201)
    ).body.tutorId as string;
    const canino = (
      (await como(request(m1.url).get('/api/especies')).expect(200)).body.items as Array<{
        codigo: string;
        especieId: string;
      }>
    ).find((e) => e.codigo === 'CANINO')!.especieId;
    const mascota = (
      await como(request(m1.url).post('/api/mascotas'))
        .send({
          tutorId: tutor,
          nombre: 'Luna',
          especieId: canino,
          sexo: 'HEMBRA',
          esterilizado: false,
          tamano: 'MEDIANO',
          fechaNacimiento: '2020-03-01',
        })
        .expect(201)
    ).body.mascotaId as string;

    const respuesta = await como(request(m1.url).post(`/api/mascotas/${mascota}/fallecimiento`))
      .set('X-Correlacion-Id', ejemplo.correlacionId)
      .send({ fecha: '2026-01-15', causa: 'Insuficiencia renal', version: 1 })
      .expect(200);
    expect(respuesta.body).toEqual({ mascotaId: mascota, estado: 'FALLECIDA', version: 2 });

    expect(m1.outbox.filas).toHaveLength(1);
    const fila = m1.outbox.filas[0];
    expect(fila.routingKey).toBe(contrato.routingKey);
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
    expect(fila.sobre.clinicaId).toBe(ejemplo.clinicaId);
    expect(fila.sobre.correlacionId).toBe(ejemplo.correlacionId);
    expect(fila.sobre.datos).toEqual({
      mascotaId: mascota,
      nombre: 'Luna',
      motivo: 'FALLECIMIENTO',
      fecha: '2026-01-15',
      registradaEn: fila.sobre.ocurridoEn,
    });
  });
});
