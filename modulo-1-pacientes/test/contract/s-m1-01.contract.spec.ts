// Feature M1-006
// Prueba de contrato de S-M1-01 «Consultar paciente y tutor», del lado del PROVEEDOR (M1): la app
// de M1 con el módulo REAL del contexto `registro` (guards RS256, validación, filtro de errores,
// casos de uso) y el acceso a datos en memoria. Es solo de consulta. Los campos, tipos, roles y
// errores esperados se LEEN de `docs/contratos-integracion.md` (raíz del monorrepo, que manda sobre
// la copia del módulo): si el contrato cambia y el servicio no, esta prueba falla. Se llama
// `.contract.spec.ts` (y no `.contract-spec.ts`, como dice el plan) porque Jest solo recoge `*.spec.ts`.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { TIPOS_DE_DOCUMENTO } from '../../src/domain/model/registro/documento-identidad';
import { SEXOS, TAMANOS } from '../../src/domain/model/registro/mascota';
import { crearAppRegistro, type AppRegistro } from '../support/app-registro';
import { RAIZ } from '../support/fuentes';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1 } from '../support/tokens';

// ---------------------------------------------------------------------------------------------
// El contrato, leído del documento
// ---------------------------------------------------------------------------------------------
const RUTA_CONTRATO_RAIZ = join(RAIZ, '..', 'docs', 'contratos-integracion.md');
const RUTA_CONTRATO_MODULO = join(
  RAIZ,
  'features/006-consultar-paciente-y-tutor/2-technical/contracts/S-M1-01-consultar-paciente-y-tutor.md',
);

interface ContratoEndpoint {
  roles: string[];
  parametros: string;
  campos: Map<string, string>;
  errores: Map<number, { codigoError: string; cuando: string }>;
}

function seccionDelServicio(texto: string): string {
  // En el documento común el servicio es un encabezado `###`; en la copia del módulo, un `##`.
  const encabezado = /^(#{2,3}) `S-M1-01` Consultar paciente y tutor$/m.exec(texto);
  expect(encabezado).not.toBeNull();
  const inicio = encabezado!.index;
  const nivel = encabezado![1].length;
  const resto = texto.slice(inicio + encabezado![0].length);
  const fin = resto.search(new RegExp(`\\n#{2,${nivel}} `));
  return texto.slice(inicio, fin >= 0 ? inicio + encabezado![0].length + fin : texto.length);
}

function leerContrato(texto: string): Map<string, ContratoEndpoint> {
  const resultado = new Map<string, ContratoEndpoint>();
  for (const bloque of seccionDelServicio(texto)
    .split(/\n#{3,4} (?=`GET )/)
    .slice(1)) {
    const titulo = bloque.split('\n', 1)[0].replace(/`/g, '').trim();
    if (!titulo.startsWith('GET ')) continue;
    const endpoint: ContratoEndpoint = {
      roles: [...(/- \*\*Roles\*\*: (.+)/.exec(bloque)?.[1] ?? '').matchAll(/`([^`]+)`/g)].map(
        (m) => m[1],
      ),
      parametros: /- \*\*Parámetros\*\*: (.+)/.exec(bloque)?.[1] ?? '',
      campos: new Map(),
      errores: new Map(),
    };
    const [respuesta, errores] = bloque.split('**Errores**');
    for (const fila of respuesta.split('\n')) {
      const m = /^\| ([\w[\]., ]+) \| (.+?) \|$/.exec(fila);
      if (m && m[1] !== 'Campo') {
        // «pagina, tamanoPagina, total» son tres campos con el mismo tipo.
        for (const campo of m[1].split(', ')) {
          endpoint.campos.set(campo, m[2].replace(/\\\|/g, '|').trim());
        }
      }
    }
    for (const fila of (errores ?? '').split('\n')) {
      const m = /^\| (\d{3}) \| `(\w+)` \| (.+) \|$/.exec(fila);
      if (m) endpoint.errores.set(Number(m[1]), { codigoError: m[2], cuando: m[3].trim() });
    }
    resultado.set(titulo, endpoint);
  }
  return resultado;
}

const contrato = leerContrato(readFileSync(RUTA_CONTRATO_RAIZ, 'utf8'));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL = /^\d+\.\d{2}$/;

const esObjeto = (tipo: string) => tipo.startsWith('{');
/** Las claves y, si las hay, las opciones de un tipo objeto: `{tipo: A|B, texto}`. */
function leerObjeto(tipo: string): { claves: string[]; opciones: Map<string, string[]> } {
  const claves: string[] = [];
  const opciones = new Map<string, string[]>();
  for (const parte of tipo.replace(/^\{|\}$/g, '').split(/,\s*/)) {
    const [clave, valores] = parte.split(/:\s*/);
    claves.push(clave.trim());
    if (valores) opciones.set(clave.trim(), valores.split('|'));
  }
  return { claves, opciones };
}

/** Aplana el cuerpo a rutas del contrato; los tipos objeto del contrato son hojas. */
function aplanar(valor: unknown, hojas: Set<string>, ruta = ''): Array<[string, unknown]> {
  if (hojas.has(ruta)) return [[ruta, valor]];
  if (Array.isArray(valor)) {
    if (valor.length === 0) return [[`${ruta}[]`, undefined]];
    return valor.flatMap((v) => aplanar(v, hojas, `${ruta}[]`));
  }
  if (valor !== null && typeof valor === 'object') {
    return Object.entries(valor).flatMap(([k, v]) => aplanar(v, hojas, ruta ? `${ruta}.${k}` : k));
  }
  return [[ruta, valor]];
}

function cumpleTipo(tipo: string, valor: unknown): boolean {
  if (tipo === 'uuid') return typeof valor === 'string' && UUID.test(valor);
  if (tipo === 'string') return typeof valor === 'string';
  if (tipo === 'string|null') return valor === null || typeof valor === 'string';
  if (tipo === 'int') return Number.isInteger(valor);
  if (tipo === 'boolean') return typeof valor === 'boolean';
  if (tipo === 'date|null')
    return valor === null || (typeof valor === 'string' && FECHA.test(valor));
  if (tipo === 'decimal|null')
    return valor === null || (typeof valor === 'string' && DECIMAL.test(valor));
  if (tipo === 'enum') return typeof valor === 'string' && /^[A-Z_]+$/.test(valor);
  if (esObjeto(tipo)) {
    const { claves, opciones } = leerObjeto(tipo);
    if (valor === null || typeof valor !== 'object') return false;
    const propias = Object.keys(valor).sort();
    if (JSON.stringify(propias) !== JSON.stringify([...claves].sort())) return false;
    return claves.every((c) => {
      const v = (valor as Record<string, unknown>)[c];
      return typeof v === 'string' && (!opciones.has(c) || opciones.get(c)!.includes(v));
    });
  }
  const alternativas = [...tipo.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  if (tipo.startsWith('enum') && alternativas.length > 0)
    return alternativas.includes(String(valor));
  throw new Error(`Tipo de contrato sin regla en la prueba: ${tipo}`);
}

/** El cuerpo tiene EXACTAMENTE los campos del contrato, con sus tipos. */
function revisarContrato(endpoint: string, cuerpo: unknown): string[] {
  const esperado = contrato.get(endpoint)!;
  const hojas = new Set([...esperado.campos].filter(([, t]) => esObjeto(t)).map(([c]) => c));
  // `mascota.alertas[]` es un arreglo de objetos: el elemento es la hoja.
  const planos = aplanar(cuerpo, hojas);
  const problemas: string[] = [];
  const rutas = new Set(planos.map(([r]) => r));
  for (const campo of esperado.campos.keys()) {
    const hijo = [...rutas].some((r) => r === campo || r === campo.replace(/\[\]$/, ''));
    if (!hijo) problemas.push(`falta ${campo}`);
  }
  for (const ruta of rutas) {
    if (!esperado.campos.has(ruta) && !esperado.campos.has(`${ruta}[]`)) {
      problemas.push(`sobra ${ruta}`);
    }
  }
  for (const [ruta, valor] of planos) {
    if (valor === undefined) continue;
    const tipo = esperado.campos.get(ruta) ?? esperado.campos.get(`${ruta}[]`);
    if (tipo && !cumpleTipo(tipo, valor))
      problemas.push(`${ruta}: ${JSON.stringify(valor)} no es ${tipo}`);
  }
  return problemas;
}
const cumpleContrato = (endpoint: string, cuerpo: unknown) =>
  expect({ endpoint, problemas: revisarContrato(endpoint, cuerpo) }).toEqual({
    endpoint,
    problemas: [],
  });

// ---------------------------------------------------------------------------------------------
// La app
// ---------------------------------------------------------------------------------------------
const CLINICA_B = '55555555-5555-4555-8555-555555555555';
const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
let m1: AppRegistro;
let canino: string;
let labrador: string;

const tokenDe = (roles: string[], clinicaId: string | null = CLINICA_A) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1] }));
const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
const get = (ruta: string, token = tokenDe(['RECEPCIONISTA'])) =>
  como(token, request(m1.url).get(ruta));

let documento = 1_082_345_000;
async function tutorNuevo(cambios: object = {}, clinicaId = CLINICA_A) {
  const r = await como(tokenDe(['RECEPCIONISTA'], clinicaId), request(m1.url).post('/api/tutores'))
    .send({
      tipoDocumento: 'CC',
      numeroDocumento: String(++documento),
      nombres: 'Ana',
      apellidos: 'Pérez',
      email: 'ana@example.com',
      telefono: '3001234567',
      direccion: 'Calle 1 # 2-3',
      ciudad: 'Santa Marta',
      aceptaRecordatorios: true,
      ...cambios,
    })
    .expect(201);
  return r.body.tutorId as string;
}
async function mascotaNueva(tutorId: string, cambios: object = {}) {
  const r = await como(tokenDe(['RECEPCIONISTA']), request(m1.url).post('/api/mascotas'))
    .send({
      tutorId,
      nombre: 'Luna',
      especieId: canino,
      sexo: 'HEMBRA',
      esterilizado: false,
      tamano: 'MEDIANO',
      ...cambios,
    })
    .expect(201);
  return r.body.mascotaId as string;
}

beforeAll(async () => {
  m1 = await crearAppRegistro();
  const r = await como(tokenDe(['ADMIN_CLINICA']), request(m1.url).get('/api/especies')).expect(
    200,
  );
  canino = r.body.items.find((e: { codigo: string }) => e.codigo === 'CANINO').especieId;
  labrador = (
    await como(tokenDe(['ADMIN_CLINICA']), request(m1.url).post(`/admin/especies/${canino}/razas`))
      .send({ nombre: 'Labrador' })
      .expect(201)
  ).body.razaId;
});
afterAll(async () => {
  await m1.app.close();
});

// ---------------------------------------------------------------------------------------------
describe('Contrato S-M1-01: el documento de integración y la copia del módulo coinciden', () => {
  it('la copia de features/006/.../contracts tiene los mismos endpoints, campos, roles y errores', () => {
    expect(existsSync(RUTA_CONTRATO_MODULO)).toBe(true);
    const copia = leerContrato(readFileSync(RUTA_CONTRATO_MODULO, 'utf8'));
    expect([...copia.keys()].sort()).toEqual([...contrato.keys()].sort());
    for (const [nombre, c] of contrato) {
      const k = copia.get(nombre)!;
      expect({ nombre, roles: k.roles, parametros: k.parametros }).toEqual({
        nombre,
        roles: c.roles,
        parametros: c.parametros,
      });
      expect([...k.campos]).toEqual([...c.campos]);
      expect([...k.errores]).toEqual([...c.errores]);
    }
  });

  it('el documento define los tres endpoints con los roles y campos que el servicio implementa', () => {
    const roles = ['RECEPCIONISTA', 'VETERINARIO', 'CAJERO', 'ADMIN_CLINICA'];
    expect([...contrato.keys()]).toEqual([
      'GET /api/pacientes',
      'GET /api/pacientes/{mascotaId}',
      'GET /api/tutores/{tutorId}',
    ]);
    for (const c of contrato.values()) expect(c.roles).toEqual(roles);
    expect([...contrato.get('GET /api/pacientes')!.campos.keys()]).toEqual([
      'items[].mascotaId',
      'items[].numeroHistoria',
      'items[].nombre',
      'items[].especie.codigo',
      'items[].especie.nombre',
      'items[].raza',
      'items[].tamano',
      'items[].estado',
      'items[].tutor.tutorId',
      'items[].tutor.nombre',
      'items[].tutor.tipoDocumento',
      'items[].tutor.numeroDocumento',
      'items[].tutor.telefono',
      'pagina',
      'tamanoPagina',
      'total',
    ]);
    expect(contrato.get('GET /api/pacientes/{mascotaId}')!.campos.size).toBe(19);
    expect([...contrato.get('GET /api/tutores/{tutorId}')!.campos.keys()]).toEqual([
      'tutorId',
      'tipoDocumento',
      'numeroDocumento',
      'nombre',
      'email',
      'telefono',
      'direccion',
      'ciudad',
      'aceptaRecordatorios',
    ]);
  });

  it('la prueba detecta un campo que falta, uno que sobra y un tipo equivocado (no es vacía)', () => {
    const tutor = {
      tutorId: ID_INEXISTENTE,
      tipoDocumento: 'CC',
      numeroDocumento: '1',
      nombre: 'A',
      email: null,
      telefono: null,
      direccion: null,
      ciudad: null,
      aceptaRecordatorios: true,
    };
    const ep = 'GET /api/tutores/{tutorId}';
    expect(revisarContrato(ep, tutor)).toEqual([]);
    const { ciudad: _quitado, ...sinCiudad } = tutor;
    expect(revisarContrato(ep, sinCiudad)).toEqual(['falta ciudad']);
    expect(revisarContrato(ep, { ...tutor, historia: 'x' })).toEqual(['sobra historia']);
    expect(revisarContrato(ep, { ...tutor, aceptaRecordatorios: 'si' })).toHaveLength(1);
    expect(revisarContrato(ep, { ...tutor, tutorId: 'no-uuid' })).toHaveLength(1);
  });
});

describe('Contrato S-M1-01: cada endpoint responde los campos, tipos y errores del contrato (SC-001)', () => {
  it('GET /api/pacientes: exactamente los campos y tipos del contrato (con y sin raza, teléfono, activa y fallecida)', async () => {
    const ana = await tutorNuevo({ nombres: 'Contrato', apellidos: 'Uno' });
    const sinTelefono = await tutorNuevo({ nombres: 'Contrato', apellidos: 'Dos', telefono: null });
    await mascotaNueva(ana, { nombre: 'Luna', razaId: labrador });
    const rocky = await mascotaNueva(sinTelefono, { nombre: 'Rocky' });
    await como(
      tokenDe(['VETERINARIO']),
      request(m1.url).post(`/api/mascotas/${rocky}/fallecimiento`),
    )
      .send({ fecha: '2026-01-01', version: 1 })
      .expect(200);

    const r = await get('/api/pacientes?q=contrato').expect(200);
    expect(r.body.items).toHaveLength(2);
    cumpleContrato('GET /api/pacientes', r.body);
    const porNombre = Object.fromEntries(
      r.body.items.map((i: { nombre: string }) => [i.nombre, i]),
    );
    expect(porNombre.Luna.raza).toBe('Labrador');
    expect(porNombre.Rocky.raza).toBeNull();
    expect('raza' in porNombre.Rocky).toBe(true);
    expect(porNombre.Rocky.tutor.telefono).toBeNull();
    expect(porNombre.Rocky.estado).toBe('FALLECIDA');
    expect(TAMANOS).toContain(porNombre.Luna.tamano);
    expect(TIPOS_DE_DOCUMENTO).toContain(porNombre.Luna.tutor.tipoDocumento);
    expect(r.body).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 2 });
  });

  it('GET /api/pacientes/{mascotaId}: exactamente los campos y tipos (alertas, sin alertas, con y sin peso y nacimiento)', async () => {
    const t = await tutorNuevo();
    const completa = await mascotaNueva(t, {
      razaId: labrador,
      fechaNacimiento: '2023-05-14',
      pesoKg: '12',
      alergias: 'Penicilina',
      condicionesCronicas: 'Diabetes',
      alertaComportamiento: 'Muerde',
    });
    const r1 = await get(`/api/pacientes/${completa}`).expect(200);
    cumpleContrato('GET /api/pacientes/{mascotaId}', r1.body);
    expect(r1.body.mascota).toMatchObject({
      fechaNacimiento: '2023-05-14',
      pesoKg: '12.00',
      raza: 'Labrador',
      especie: { codigo: 'CANINO', nombre: 'Canino' },
    });
    expect(r1.body.mascota.alertas).toEqual([
      { tipo: 'ALERGIA', texto: 'Penicilina' },
      { tipo: 'CONDICION_CRONICA', texto: 'Diabetes' },
      { tipo: 'COMPORTAMIENTO', texto: 'Muerde' },
    ]);

    const desnuda = await mascotaNueva(t, { nombre: 'Tom', sexo: 'MACHO', esterilizado: true });
    const r2 = await get(`/api/pacientes/${desnuda}`).expect(200);
    cumpleContrato('GET /api/pacientes/{mascotaId}', r2.body);
    expect(r2.body.mascota).toMatchObject({
      raza: null,
      fechaNacimiento: null,
      pesoKg: null,
      alertas: [],
      esterilizado: true,
    });
    for (const k of ['raza', 'fechaNacimiento', 'pesoKg']) expect(k in r2.body.mascota).toBe(true);
    expect(SEXOS).toContain(r2.body.mascota.sexo);
  });

  it('GET /api/tutores/{tutorId}: exactamente los campos y tipos (con y sin correo, teléfono, dirección y ciudad)', async () => {
    const completo = await tutorNuevo();
    const r1 = await get(`/api/tutores/${completo}`).expect(200);
    cumpleContrato('GET /api/tutores/{tutorId}', r1.body);
    expect(r1.body).toMatchObject({ direccion: 'Calle 1 # 2-3', ciudad: 'Santa Marta' });

    const minimo = await tutorNuevo({
      email: null,
      telefono: null,
      direccion: null,
      ciudad: null,
      aceptaRecordatorios: undefined,
    });
    const r2 = await get(`/api/tutores/${minimo}`).expect(200);
    cumpleContrato('GET /api/tutores/{tutorId}', r2.body);
    expect(r2.body).toMatchObject({
      email: null,
      telefono: null,
      direccion: null,
      ciudad: null,
      aceptaRecordatorios: false,
    });
  });

  it('errores: 401 NO_AUTENTICADO en los tres endpoints, con el mensaje del contrato', async () => {
    const rutas: Array<[string, string]> = [
      ['/api/pacientes?q=luna', 'GET /api/pacientes'],
      [`/api/pacientes/${ID_INEXISTENTE}`, 'GET /api/pacientes/{mascotaId}'],
      [`/api/tutores/${ID_INEXISTENTE}`, 'GET /api/tutores/{tutorId}'],
    ];
    for (const [ruta, endpoint] of rutas) {
      const r = await request(m1.url).get(ruta).expect(401);
      const esperado = contrato.get(endpoint)!.errores.get(401)!;
      expect(r.body).toMatchObject({ codigoError: esperado.codigoError, mensaje: esperado.cuando });
    }
  });

  it('errores: 403 PROHIBIDO a quien no tiene un rol del contrato, con el mensaje del contrato', async () => {
    const rutas: Array<[string, string]> = [
      ['/api/pacientes?q=luna', 'GET /api/pacientes'],
      [`/api/pacientes/${ID_INEXISTENTE}`, 'GET /api/pacientes/{mascotaId}'],
      [`/api/tutores/${ID_INEXISTENTE}`, 'GET /api/tutores/{tutorId}'],
    ];
    for (const [ruta, endpoint] of rutas) {
      const esperado = contrato.get(endpoint)!.errores.get(403)!;
      for (const rol of ['AUX_FARMACIA', 'SUPERADMIN']) {
        const r = await get(ruta, tokenDe([rol])).expect(403);
        expect(r.body).toMatchObject({
          codigoError: esperado.codigoError,
          mensaje: esperado.cuando,
        });
      }
    }
  });

  it('errores: 404 con el código y el mensaje del contrato (inexistente, de otra clínica o id mal formado)', async () => {
    const deB = await tutorNuevo({ numeroDocumento: '1082300001' }, CLINICA_B);
    const noMascota = contrato.get('GET /api/pacientes/{mascotaId}')!.errores.get(404)!;
    const noTutor = contrato.get('GET /api/tutores/{tutorId}')!.errores.get(404)!;
    for (const id of [ID_INEXISTENTE, 'no-es-uuid']) {
      const m = await get(`/api/pacientes/${id}`).expect(404);
      expect(m.body).toMatchObject({
        codigoError: noMascota.codigoError,
        mensaje: noMascota.cuando,
      });
      const t = await get(`/api/tutores/${id}`).expect(404);
      expect(t.body).toMatchObject({ codigoError: noTutor.codigoError, mensaje: noTutor.cuando });
    }
    const otra = await get(`/api/tutores/${deB}`).expect(404);
    expect(otra.body.codigoError).toBe('TUTOR_NO_ENCONTRADO');
  });

  it('errores: 400 DATOS_INVALIDOS con la paginación mal formada y 400 BUSQUEDA_MUY_CORTA con menos de 2 caracteres', async () => {
    const c = contrato.get('GET /api/pacientes')!.errores.get(400)!;
    for (const consulta of ['pagina=0', 'tamanoPagina=101', 'tamanoPagina=abc']) {
      const r = await get(`/api/pacientes?q=luna&${consulta}`).expect(400);
      expect(r.body).toMatchObject({
        codigoError: c.codigoError,
        mensaje: expect.any(String),
        detalles: [{ campo: consulta.split('=')[0] }],
      });
    }
    for (const q of ['', 'a', '%20']) {
      const r = await get(`/api/pacientes?q=${q}`).expect(400);
      expect(r.body).toMatchObject({
        codigoError: 'BUSQUEDA_MUY_CORTA',
        mensaje: 'La búsqueda necesita al menos 2 caracteres.',
      });
    }
    await get('/api/pacientes').expect(400);
  });

  it('roles: recepción, veterinaria, caja y administración consultan los tres endpoints', async () => {
    const t = await tutorNuevo({ nombres: 'Roles', apellidos: 'Todos' });
    const m = await mascotaNueva(t);
    for (const rol of contrato.get('GET /api/pacientes')!.roles) {
      const token = tokenDe([rol]);
      await get('/api/pacientes?q=roles', token).expect(200);
      await get(`/api/pacientes/${m}`, token).expect(200);
      await get(`/api/tutores/${t}`, token).expect(200);
    }
  });

  it('las cabeceras del contrato (Authorization, X-Modulo-Cliente, X-Correlacion-Id) se aceptan y la correlación se conserva', async () => {
    const correlacion = '5b0c0a7e-3c1f-4c43-9a43-0d7a4a4c2b11';
    const r = await get('/api/pacientes?q=luna')
      .set('X-Modulo-Cliente', 'AGENDA')
      .set('X-Correlacion-Id', correlacion)
      .expect(200);
    expect(r.headers['x-correlacion-id']).toBe(correlacion);
  });

  it('FR-004: la ficha no expone datos clínicos ni la versión interna ni la auditoría', async () => {
    const t = await tutorNuevo();
    const m = await mascotaNueva(t, { alergias: 'Penicilina' });
    const texto = JSON.stringify((await get(`/api/pacientes/${m}`).expect(200)).body);
    for (const prohibido of [
      'atencion',
      'diagnostico',
      'version',
      'creadoPor',
      'actualizadoEn',
      'microchip',
    ]) {
      expect(texto).not.toContain(prohibido);
    }
  });
});
