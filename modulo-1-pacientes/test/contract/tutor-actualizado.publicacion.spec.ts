// Feature M1-003
// Prueba de contrato (T016): el `TUTOR_ACTUALIZADO` que M1-003 escribe en el outbox coincide con
// `docs/contratos-integracion.md` de la raíz del repositorio, que manda sobre los campos. La prueba
// LEE ese documento (routing key, tabla de campos de `datos` y sobre de ejemplo) y compara contra
// el sobre REAL que produce el adaptador (`TutorEventosOutbox` + `FabricaSobres` + outbox), no
// contra una copia escrita a mano. (El plan lo nombra `*.contract-spec.ts`; Jest solo recoge
// `*.spec.ts`, por eso el archivo termina en `.spec.ts`.)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { Tutor } from '../../src/domain/model/registro/tutor';
import { datosDeTutorActualizado } from '../../src/domain/model/registro/tutor-actualizado';
import {
  PATRON_UUID,
  validarSobre,
  type SobreEvento,
} from '../../src/domain/model/shared/sobre-evento';
import { esFechaHoraConOffset } from '../../src/domain/model/shared/fechas';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaSobres } from '../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { TutorEventosOutbox } from '../../src/infrastructure/adapters/out/messaging/tutor-eventos.outbox';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { crearAppRegistro, type AppRegistro } from '../support/app-registro';
import { OutboxDelModulo } from '../support/tutores-memoria';
import { claimsBase, firmarToken } from '../support/tokens';
import { RAIZ } from '../support/fuentes';

// ---------------------------------------------------------------------------------------------
// Lectura del contrato
// ---------------------------------------------------------------------------------------------

const RUTA_CONTRATOS = join(RAIZ, '..', 'docs', 'contratos-integracion.md');
const RUTA_COPIA = join(
  RAIZ,
  'features/003-gestionar-tutores/2-technical/contracts/evento-TUTOR_ACTUALIZADO.md',
);

interface CampoContrato {
  campo: string;
  tipo: string;
  obligatorio: boolean;
  regla: string;
}
interface Contrato {
  routingKey: string;
  exchange: string;
  publica: string;
  consumidores: string[];
  campos: CampoContrato[];
  ejemplo: SobreEvento<Record<string, unknown>>;
}

function leerContrato(texto: string): Contrato {
  // En el documento de la raíz el título es `###`; en la copia de la feature, `##`.
  const titulo = /^#{2,3} `TUTOR_ACTUALIZADO`/m.exec(texto);
  if (!titulo) throw new Error('El contrato no trae la sección de TUTOR_ACTUALIZADO');
  const resto = texto.slice(titulo.index + titulo[0].length);
  const fin = resto.search(/\n### `/);
  const seccion = fin < 0 ? resto : resto.slice(0, fin);

  const clave = /\*\*Routing key\*\*: `([^`]+)` en el exchange `([^`]+)`/.exec(seccion);
  const publica = /\*\*Publica\*\*: (.+)/.exec(seccion);
  if (!clave || !publica) throw new Error('No se encontró la routing key o quién publica');

  const iCampos = seccion.search(/^#{3,4} Campos de `datos`/m);
  const iEjemplo = seccion.search(/^#{3,4} Ejemplo/m);
  if (iCampos < 0 || iEjemplo < 0) throw new Error('Faltan la tabla de campos o el ejemplo');
  const tabla = seccion.slice(iCampos, iEjemplo);
  const campos = tabla
    .split('\n')
    .filter((l) => l.startsWith('| ') && !l.startsWith('| Campo') && !l.startsWith('|---'))
    .map((l) =>
      l
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim()),
    )
    .map(([campo, tipo, obligatorio, regla]) => ({
      campo,
      tipo,
      obligatorio: obligatorio === 'Sí',
      regla,
    }));

  const json = /```json\n([\s\S]*?)\n```/.exec(seccion.slice(iEjemplo));
  if (!json) throw new Error('El contrato no trae el sobre de ejemplo');
  const consumidores = [...seccion.matchAll(/^\| `(M\d-\d{3})` \|/gm)].map((m) => m[1]);
  return {
    routingKey: clave[1],
    exchange: clave[2],
    publica: publica[1],
    consumidores,
    campos,
    ejemplo: JSON.parse(json[1]) as SobreEvento<Record<string, unknown>>,
  };
}

const contrato = leerContrato(readFileSync(RUTA_CONTRATOS, 'utf8'));

/** Ruta de cada valor hoja o nulo de `datos`: `tutor.email`, `mascotaId`... */
function rutasDe(valor: unknown, prefijo = ''): string[] {
  if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) return [prefijo];
  return Object.entries(valor).flatMap(([k, v]) => rutasDe(v, prefijo ? `${prefijo}.${k}` : k));
}
const valorEn = (datos: unknown, ruta: string): unknown =>
  ruta.split('.').reduce<unknown>((v, k) => (v as Record<string, unknown> | null)?.[k], datos);

/** Comprueba un sobre publicado contra TODO lo que dice el contrato. Devuelve los problemas. */
function problemasContraContrato(sobre: SobreEvento): string[] {
  const problemas: string[] = [];
  const malo = (texto: string) => problemas.push(texto);

  // Sobre estándar (Convenciones comunes)
  const envoltura = [
    'eventoId',
    'tipoEvento',
    'version',
    'ocurridoEn',
    'moduloOrigen',
    'clinicaId',
    'zonaHoraria',
    'correlacionId',
    'datos',
  ];
  if (Object.keys(sobre).sort().join() !== [...envoltura].sort().join()) malo('envoltura distinta');
  if (sobre.tipoEvento !== 'TUTOR_ACTUALIZADO') malo('tipoEvento');
  if (sobre.moduloOrigen !== contrato.ejemplo.moduloOrigen) malo('moduloOrigen');
  if (sobre.version !== contrato.ejemplo.version) malo('version');
  if (!validarSobre(sobre).valido) malo('el sobre no es válido para la plataforma');

  // Campos de `datos`: los mismos que la tabla, ni más ni menos
  const esperadas = contrato.campos.map((c) => c.campo).sort();
  const reales = rutasDe(sobre.datos).sort();
  if (reales.join() !== esperadas.join())
    malo(`campos de datos: ${reales.join()} != ${esperadas.join()}`);

  for (const c of contrato.campos) {
    const v = valorEn(sobre.datos, c.campo);
    if (v === undefined) {
      malo(`falta ${c.campo}`);
      continue;
    }
    if (v === null) {
      if (c.obligatorio) malo(`${c.campo} es obligatorio y viene nulo`);
      continue;
    }
    const tipoOk: Record<string, (x: unknown) => boolean> = {
      uuid: (x) => typeof x === 'string' && PATRON_UUID.test(x),
      string: (x) => typeof x === 'string' && x.trim() !== '',
      enum: (x) => typeof x === 'string' && x !== '',
      boolean: (x) => typeof x === 'boolean',
      datetime: (x) => esFechaHoraConOffset(x),
    };
    if (!tipoOk[c.tipo]?.(v)) malo(`${c.campo} no es ${c.tipo}`);
  }

  // Reglas por campo
  const datos = sobre.datos as { motivo?: unknown; mascotaId?: unknown; actualizadoEn?: unknown };
  if (datos.motivo !== 'DATOS_DE_CONTACTO') malo('motivo de M1-003 = DATOS_DE_CONTACTO');
  if (datos.mascotaId !== null) malo('mascotaId solo viaja con CAMBIO_DE_TUTOR');
  if (datos.actualizadoEn !== sobre.ocurridoEn) malo('actualizadoEn = ocurridoEn');
  const offset = (f: string) => /([+-]\d{2}:\d{2})$/.exec(f)?.[1];
  if (offset(String(datos.actualizadoEn)) !== offset(sobre.ocurridoEn)) malo('offset distinto');
  return problemas;
}

// ---------------------------------------------------------------------------------------------
// El adaptador real, con el contexto del ejemplo del contrato
// ---------------------------------------------------------------------------------------------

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

function tutorDelEjemplo(cambios: Record<string, unknown> = {}): Tutor {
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
        datosDeTutorActualizado(tutor, ocurridoEn, zonaHoraria),
        ocurridoEn,
        { __tipo: 'ContextoTransaccion' },
      ),
  );
  expect(outbox.filas).toHaveLength(1);
  return outbox.filas[0];
}

describe('contrato TUTOR_ACTUALIZADO: lectura de docs/contratos-integracion.md', () => {
  it('la prueba lee el contrato de verdad (no es vacía)', () => {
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
    expect(contrato.campos.filter((c) => c.obligatorio)).toHaveLength(7);
    expect(contrato.exchange).toBe('veterinaria.events');
    expect(contrato.publica).toContain('M1-003');
    expect(contrato.consumidores).toEqual(['M2-018']);
  });

  it('la copia del contrato dentro de la feature no se desvía del documento de la raíz', () => {
    const copia = leerContrato(readFileSync(RUTA_COPIA, 'utf8'));
    expect(copia).toEqual(contrato);
  });
});

describe('contrato TUTOR_ACTUALIZADO: lo que M1-003 publica', () => {
  it('usa la routing key del contrato, la declarada en la configuración del módulo y la escrita en el outbox', async () => {
    expect(MODULO.eventosPublicados).toContainEqual({
      tipoEvento: 'TUTOR_ACTUALIZADO',
      routingKey: contrato.routingKey,
    });
    const fila = await publicar(tutorDelEjemplo());
    expect(fila.routingKey).toBe(contrato.routingKey);
    expect(fila.tipoEvento).toBe('TUTOR_ACTUALIZADO');
  });

  it('con los datos del ejemplo, el sobre publicado es IGUAL al sobre de ejemplo del contrato', async () => {
    const fila = await publicar(tutorDelEjemplo());
    // `eventoId` es un uuid nuevo en cada evento: es lo único que no puede coincidir.
    expect({ ...fila.sobre, eventoId: ejemplo.eventoId }).toEqual(ejemplo);
    expect(PATRON_UUID.test(fila.sobre.eventoId)).toBe(true);
    expect(fila.sobre.eventoId).not.toBe(ejemplo.eventoId);
  });

  it('cumple cada fila de la tabla de campos (tipo, obligatoriedad y reglas) y no agrega campos', async () => {
    const fila = await publicar(tutorDelEjemplo({ aceptaRecordatorios: true }));
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
  });

  it('un tutor sin correo ni teléfono publica nulos (los campos no obligatorios), no los omite', async () => {
    const fila = await publicar(tutorDelEjemplo({ email: undefined, telefono: undefined }));
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
    const datos = fila.sobre.datos as { tutor: { email: unknown; telefono: unknown } };
    expect(datos.tutor.email).toBeNull();
    expect(datos.tutor.telefono).toBeNull();
  });

  it('una empresa (NIT) publica la razón social como `nombre`', async () => {
    const empresa = Tutor.crear(
      {
        id: datosEjemplo.tutor.tutorId,
        clinicaId: ejemplo.clinicaId,
        tipoDocumento: 'NIT',
        numeroDocumento: '900123456',
        nombres: 'Clínica Mascotas SAS',
      },
      new Date(ejemplo.ocurridoEn),
    );
    const fila = await publicar(empresa);
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
    expect((fila.sobre.datos as { tutor: { nombre: string } }).tutor.nombre).toBe(
      'Clínica Mascotas SAS',
    );
  });

  it('las fechas llevan el offset de la zona horaria del token (no el de la máquina)', async () => {
    const fila = await publicar(tutorDelEjemplo(), 'America/Mexico_City');
    expect(fila.sobre.zonaHoraria).toBe('America/Mexico_City');
    expect(fila.sobre.ocurridoEn).toBe('2026-12-03T09:00:00-06:00');
    expect((fila.sobre.datos as { actualizadoEn: string }).actualizadoEn).toBe(
      '2026-12-03T09:00:00-06:00',
    );
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
  });

  it('el evento llega serializable como JSON sin perder nada (es lo que va al outbox y a RabbitMQ)', async () => {
    const fila = await publicar(tutorDelEjemplo());
    expect(JSON.parse(JSON.stringify(fila.sobre))).toEqual(fila.sobre);
  });
});

describe('contrato TUTOR_ACTUALIZADO: el evento que sale de PUT /api/tutores/{tutorId}', () => {
  let m1: AppRegistro;
  beforeAll(async () => {
    m1 = await crearAppRegistro();
  });
  afterAll(async () => {
    await m1.app.close();
  });

  it('el evento escrito en el outbox por la API cumple el contrato completo', async () => {
    const token = firmarToken(
      m1.par,
      claimsBase({ roles: ['RECEPCIONISTA'], clinicaId: ejemplo.clinicaId }),
    );
    const alta = await request(m1.url)
      .post('/api/tutores')
      .set('Authorization', `Bearer ${token}`)
      .send({
        tipoDocumento: 'CC',
        numeroDocumento: '1082345678',
        nombres: 'Ana',
        apellidos: 'Pérez',
        email: 'ana.perez@example.com',
        telefono: '3001234567',
        aceptaRecordatorios: true,
      })
      .expect(201);
    await request(m1.url)
      .put(`/api/tutores/${alta.body.tutorId}`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Correlacion-Id', ejemplo.correlacionId)
      .send({
        tipoDocumento: 'CC',
        numeroDocumento: '1082345678',
        nombres: 'Ana',
        apellidos: 'Pérez',
        email: 'ana.perez@example.com',
        telefono: '3001234567',
        aceptaRecordatorios: false,
        version: 1,
      })
      .expect(200);

    expect(m1.outbox.filas).toHaveLength(1);
    const fila = m1.outbox.filas[0];
    expect(fila.routingKey).toBe(contrato.routingKey);
    expect(problemasContraContrato(fila.sobre)).toEqual([]);
    expect(fila.sobre.clinicaId).toBe(ejemplo.clinicaId);
    expect(fila.sobre.correlacionId).toBe(ejemplo.correlacionId);
    expect((fila.sobre.datos as { tutor: unknown }).tutor).toEqual({
      ...datosEjemplo.tutor,
      tutorId: alta.body.tutorId,
    });
  });
});
