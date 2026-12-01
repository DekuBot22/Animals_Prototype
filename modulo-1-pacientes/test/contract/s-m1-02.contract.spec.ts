// Feature M1-007
// Prueba de contrato de S-M1-02 «Consultar catálogo de servicios», del lado del PROVEEDOR (M1): la
// app de M1 con el módulo REAL del contexto `catalogos` (guards RS256, validación, filtro de
// errores, casos de uso) y el acceso a datos en memoria. Es solo de consulta. Los campos, tipos,
// roles, parámetros y errores esperados se LEEN de `docs/contratos-integracion.md` (raíz del
// monorrepo, que manda sobre la copia del módulo): si el contrato cambia y el servicio no, esta
// prueba falla. Se llama `.contract.spec.ts` (y no `.contract-spec.ts`, como dice el plan) porque
// Jest solo recoge `*.spec.ts`.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import {
  CATEGORIAS_DE_IMPUESTO,
  CATEGORIAS_DE_SERVICIO,
} from '../../src/domain/model/catalogos/servicio-clinico';
import { crearAppCatalogos, type AppCatalogos } from '../support/app-catalogos';
import { RAIZ } from '../support/fuentes';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1 } from '../support/tokens';

// ---------------------------------------------------------------------------------------------
// El contrato, leído del documento
// ---------------------------------------------------------------------------------------------
const RUTA_CONTRATO_RAIZ = join(RAIZ, '..', 'docs', 'contratos-integracion.md');
const RUTA_CONTRATO_MODULO = join(
  RAIZ,
  'features/007-consultar-catalogo-de-servicios/2-technical/contracts/S-M1-02-consultar-catalogo-de-servicios.md',
);
const LISTA = 'GET /api/servicios';
const DETALLE = 'GET /api/servicios/{servicioId}';

interface ContratoEndpoint {
  roles: string[];
  parametros: string;
  campos: Map<string, string>;
  errores: Map<number, { codigoError: string; cuando: string }>;
}

function seccionDelServicio(texto: string): string {
  // En el documento común el servicio es un encabezado `###`; en la copia del módulo, un `##`.
  const encabezado = /^(#{2,3}) `S-M1-02` Consultar catálogo de servicios$/m.exec(texto);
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
      if (m && m[1] !== 'Campo')
        endpoint.campos.set(m[1].trim(), m[2].replace(/\\\|/g, '|').trim());
    }
    for (const fila of (errores ?? '').split('\n')) {
      const m = /^\| (\d{3}) \| `(\w+)` \| (.+) \|$/.exec(fila);
      if (m) endpoint.errores.set(Number(m[1]), { codigoError: m[2], cuando: m[3].trim() });
    }
    resultado.set(titulo, endpoint);
  }
  // «(mismos campos de un item)»: el detalle trae los campos de `items[]` sin el prefijo.
  const detalle = resultado.get(DETALLE);
  const lista = resultado.get(LISTA);
  if (detalle && lista && detalle.campos.size === 0 && /mismos campos de un item/.test(texto)) {
    for (const [campo, tipo] of lista.campos) {
      if (campo.startsWith('items[].')) detalle.campos.set(campo.slice('items[].'.length), tipo);
    }
  }
  return resultado;
}

const contrato = leerContrato(readFileSync(RUTA_CONTRATO_RAIZ, 'utf8'));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^\d+\.\d{2}$/;

const esObjeto = (tipo: string) => tipo.startsWith('{');

function cumpleTipo(tipo: string, valor: unknown): boolean {
  if (tipo === 'uuid') return typeof valor === 'string' && UUID.test(valor);
  if (tipo === 'string') return typeof valor === 'string';
  if (tipo === 'int') return Number.isInteger(valor);
  if (tipo === 'boolean') return typeof valor === 'boolean';
  if (tipo === 'decimal') return typeof valor === 'string' && DECIMAL.test(valor);
  if (tipo === 'enum') return typeof valor === 'string' && /^[A-Z_]+$/.test(valor);
  if (esObjeto(tipo)) {
    // `{PEQUENO?, MEDIANO?, ...}`: claves opcionales, cada valor un decimal.
    const claves = tipo
      .replace(/^\{|\}$/g, '')
      .split(/,\s*/)
      .map((c) => c.replace('?', '').trim());
    if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) return false;
    return Object.entries(valor).every(
      ([k, v]) => claves.includes(k) && typeof v === 'string' && DECIMAL.test(v),
    );
  }
  throw new Error(`Tipo de contrato sin regla en la prueba: ${tipo}`);
}

/** Aplana el cuerpo a rutas del contrato; los tipos objeto del contrato son hojas. */
function aplanar(valor: unknown, hojas: Set<string>, ruta = ''): Array<[string, unknown]> {
  if (hojas.has(ruta)) return [[ruta, valor]];
  if (Array.isArray(valor)) {
    if (valor.length === 0) return [[`${ruta}[]`, undefined]];
    return valor.flatMap((v) => aplanar(v, hojas, `${ruta}[]`));
  }
  if (valor !== null && typeof valor === 'object') {
    return Object.entries(valor).flatMap(([k, v]) =>
      aplanar(v, hojas, ruta ? (ruta.endsWith('[]') ? `${ruta}.${k}` : `${ruta}.${k}`) : k),
    );
  }
  return [[ruta, valor]];
}

/** El cuerpo tiene EXACTAMENTE los campos del contrato, con sus tipos. */
function revisarContrato(endpoint: string, cuerpo: unknown): string[] {
  const esperado = contrato.get(endpoint)!;
  const hojas = new Set([...esperado.campos].filter(([, t]) => esObjeto(t)).map(([c]) => c));
  const planos = aplanar(cuerpo, hojas);
  const problemas: string[] = [];
  const rutas = new Set(planos.map(([r]) => r));
  for (const campo of esperado.campos.keys()) {
    if (![...rutas].some((r) => r === campo)) problemas.push(`falta ${campo}`);
  }
  for (const ruta of rutas) {
    if (ruta === 'items[]') continue; // lista vacía
    if (!esperado.campos.has(ruta)) problemas.push(`sobra ${ruta}`);
  }
  for (const [ruta, valor] of planos) {
    if (valor === undefined) continue;
    const tipo = esperado.campos.get(ruta);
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
let m1: AppCatalogos;

const tokenDe = (roles: string[], clinicaId: string | null = CLINICA_A) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1] }));
const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
const get = (ruta: string, token = tokenDe(['RECEPCIONISTA'])) =>
  como(token, request(m1.url).get(ruta));
const admin = (clinicaId = CLINICA_A) => tokenDe(['ADMIN_CLINICA'], clinicaId);

let n = 0;
async function servicioNuevo(cambios: object = {}, clinicaId = CLINICA_A): Promise<string> {
  n += 1;
  const r = await como(admin(clinicaId), request(m1.url).post('/admin/servicios'))
    .send({
      codigo: `SRV-${n}`,
      nombre: `Servicio ${n}`,
      categoria: 'CONSULTA',
      duracionMin: 30,
      agendable: true,
      precioBase: '60000',
      categoriaImpuesto: 'GENERAL',
      ...cambios,
    })
    .expect(201);
  return r.body.servicioId as string;
}
const archivar = async (servicioId: string, clinicaId = CLINICA_A) => {
  const actual = (
    await como(admin(clinicaId), request(m1.url).get('/admin/servicios')).expect(200)
  ).body.items.find((s: { servicioId: string }) => s.servicioId === servicioId);
  await como(admin(clinicaId), request(m1.url).patch(`/admin/servicios/${servicioId}/archivar`))
    .send({ version: actual.version })
    .expect(200);
};

beforeAll(async () => {
  m1 = await crearAppCatalogos();
});
afterAll(async () => {
  await m1.app.close();
});

// ---------------------------------------------------------------------------------------------
describe('Contrato S-M1-02: el documento de integración y la copia del módulo coinciden', () => {
  it('la copia de features/007/.../contracts tiene los mismos endpoints, campos, roles y errores', () => {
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

  it('el documento define los dos endpoints con los roles, parámetros y campos que el servicio implementa', () => {
    expect([...contrato.keys()]).toEqual([LISTA, DETALLE]);
    for (const c of contrato.values()) {
      expect(c.roles).toEqual(['RECEPCIONISTA', 'VETERINARIO', 'ADMIN_CLINICA']);
    }
    expect(contrato.get(LISTA)!.parametros).toContain('`agendable`');
    expect(contrato.get(LISTA)!.parametros).toContain('`categoria`');
    expect(contrato.get(LISTA)!.parametros).toContain('`q`');
    expect([...contrato.get(LISTA)!.campos.keys()]).toEqual([
      'items[].servicioId',
      'items[].codigo',
      'items[].nombre',
      'items[].categoria',
      'items[].duracionMin',
      'items[].agendable',
      'items[].requiereConsentimiento',
      'items[].precioBase',
      'items[].preciosPorTamano',
      'items[].categoriaImpuesto',
    ]);
    // El detalle tiene los mismos campos que un item.
    expect([...contrato.get(DETALLE)!.campos]).toEqual(
      [...contrato.get(LISTA)!.campos].map(([c, t]) => [c.replace('items[].', ''), t]),
    );
    expect([...contrato.get(LISTA)!.errores.keys()].sort()).toEqual([400, 401, 403]);
    expect([...contrato.get(DETALLE)!.errores.keys()].sort()).toEqual([401, 403, 404]);
  });

  it('la prueba detecta un campo que falta, uno que sobra y un tipo equivocado (no es vacía)', () => {
    const servicio = {
      servicioId: ID_INEXISTENTE,
      codigo: 'CONS-GEN',
      nombre: 'Consulta general',
      categoria: 'CONSULTA',
      duracionMin: 30,
      agendable: true,
      requiereConsentimiento: false,
      precioBase: '60000.00',
      preciosPorTamano: { GRANDE: '70000.00' },
      categoriaImpuesto: 'GENERAL',
    };
    expect(revisarContrato(DETALLE, servicio)).toEqual([]);
    expect(revisarContrato(LISTA, { items: [servicio] })).toEqual([]);
    expect(revisarContrato(LISTA, { items: [] })).toEqual(
      expect.arrayContaining(['falta items[].servicioId']),
    );
    const { duracionMin: _quitado, ...sinDuracion } = servicio;
    expect(revisarContrato(DETALLE, sinDuracion)).toEqual(['falta duracionMin']);
    expect(revisarContrato(DETALLE, { ...servicio, version: 1 })).toEqual(['sobra version']);
    expect(revisarContrato(DETALLE, { ...servicio, duracionMin: '30' })).toHaveLength(1);
    expect(revisarContrato(DETALLE, { ...servicio, precioBase: 60000 })).toHaveLength(1);
    expect(
      revisarContrato(DETALLE, { ...servicio, preciosPorTamano: { ENANO: '1.00' } }),
    ).toHaveLength(1);
    expect(revisarContrato(DETALLE, { ...servicio, servicioId: 'no-uuid' })).toHaveLength(1);
  });
});

describe('Contrato S-M1-02: cada endpoint responde los campos, tipos y errores del contrato (SC-001)', () => {
  it('GET /api/servicios: exactamente los campos y tipos del contrato (con y sin precios por tamaño, con y sin consentimiento)', async () => {
    const clinica = '77777777-7777-4777-8777-777777777771';
    await servicioNuevo(
      {
        codigo: 'BANO',
        nombre: 'Baño',
        categoria: 'PELUQUERIA',
        duracionMin: 45,
        precioBase: '40000',
        preciosPorTamano: { GRANDE: '70000', GIGANTE: '90000.5' },
        categoriaImpuesto: 'EXCLUIDO',
      },
      clinica,
    );
    await servicioNuevo(
      { codigo: 'CIR-1', nombre: 'Esterilización', categoria: 'CIRUGIA' },
      clinica,
    );
    const r = await get(LISTA.replace('GET ', ''), tokenDe(['RECEPCIONISTA'], clinica)).expect(200);
    expect(r.body.items).toHaveLength(2);
    cumpleContrato(LISTA, r.body);
    const porCodigo = Object.fromEntries(
      r.body.items.map((i: { codigo: string }) => [i.codigo, i]),
    );
    expect(porCodigo.BANO).toMatchObject({
      nombre: 'Baño',
      categoria: 'PELUQUERIA',
      duracionMin: 45,
      agendable: true,
      requiereConsentimiento: false,
      precioBase: '40000.00',
      preciosPorTamano: { GRANDE: '70000.00', GIGANTE: '90000.50' },
      categoriaImpuesto: 'EXCLUIDO',
    });
    expect(porCodigo['CIR-1']).toMatchObject({
      requiereConsentimiento: true,
      preciosPorTamano: {},
    });
    expect(CATEGORIAS_DE_SERVICIO).toContain(porCodigo.BANO.categoria);
    expect(CATEGORIAS_DE_IMPUESTO).toContain(porCodigo.BANO.categoriaImpuesto);
    // La respuesta es solo `items` (sin paginación): lo que el contrato define.
    expect(Object.keys(r.body)).toEqual(['items']);
  });

  it('GET /api/servicios/{servicioId}: exactamente los mismos campos y tipos que un item', async () => {
    const clinica = '77777777-7777-4777-8777-777777777772';
    const id = await servicioNuevo(
      { preciosPorTamano: { PEQUENO: '50000', MEDIANO: '55000' } },
      clinica,
    );
    const r = await get(`/api/servicios/${id}`, tokenDe(['VETERINARIO'], clinica)).expect(200);
    cumpleContrato(DETALLE, r.body);
    expect(r.body).toMatchObject({
      servicioId: id,
      duracionMin: 30,
      precioBase: '60000.00',
      preciosPorTamano: { PEQUENO: '50000.00', MEDIANO: '55000.00' },
    });
    const lista = await get('/api/servicios', tokenDe(['VETERINARIO'], clinica)).expect(200);
    expect(lista.body.items).toEqual([r.body]);
  });

  it('Agendables (T007): dado 10 servicios, 6 agendables activos y 1 archivado, M2 consulta agendable=true y recibe los 6 activos agendables', async () => {
    const clinica = '77777777-7777-4777-8777-777777777773';
    const agendables: string[] = [];
    for (let i = 1; i <= 6; i++) {
      agendables.push(
        await servicioNuevo({ nombre: `Agendable ${i}`, duracionMin: 5 * i }, clinica),
      );
    }
    for (let i = 1; i <= 3; i++) {
      await servicioNuevo({ nombre: `Interno ${i}`, agendable: false }, clinica);
    }
    const archivado = await servicioNuevo({ nombre: 'Agendable archivado' }, clinica);
    await archivar(archivado, clinica);

    const todos = await get('/api/servicios', tokenDe(['RECEPCIONISTA'], clinica)).expect(200);
    expect(todos.body.items).toHaveLength(9); // 10 menos el archivado
    const r = await get(
      '/api/servicios?agendable=true',
      tokenDe(['RECEPCIONISTA'], clinica),
    ).expect(200);
    cumpleContrato(LISTA, r.body);
    expect(r.body.items.map((s: { servicioId: string }) => s.servicioId).sort()).toEqual(
      [...agendables].sort(),
    );
    // M2 ve la duración de cada servicio (lo que necesita para reservar el tiempo correcto).
    expect(r.body.items.map((s: { duracionMin: number }) => s.duracionMin)).toEqual(
      expect.arrayContaining([5, 10, 15, 20, 25, 30]),
    );
    expect(r.body.items.every((s: { agendable: boolean }) => s.agendable)).toBe(true);
    const noAgendables = await get(
      '/api/servicios?agendable=false',
      tokenDe(['RECEPCIONISTA'], clinica),
    ).expect(200);
    expect(noAgendables.body.items).toHaveLength(3);
  });

  it('Servicio archivado (T008): consultado por id responde 404 SERVICIO_NO_ENCONTRADO con el mensaje del contrato', async () => {
    const id = await servicioNuevo();
    await get(`/api/servicios/${id}`).expect(200);
    await archivar(id);
    const esperado = contrato.get(DETALLE)!.errores.get(404)!;
    const r = await get(`/api/servicios/${id}`).expect(404);
    expect(r.body).toMatchObject({ codigoError: esperado.codigoError, mensaje: esperado.cuando });
    expect(esperado.cuando).toBe('El servicio no existe o está archivado.');
  });

  it('errores: 401 NO_AUTENTICADO en los dos endpoints, con el mensaje del contrato', async () => {
    for (const [ruta, endpoint] of [
      ['/api/servicios', LISTA],
      [`/api/servicios/${ID_INEXISTENTE}`, DETALLE],
    ]) {
      const r = await request(m1.url).get(ruta).expect(401);
      const esperado = contrato.get(endpoint)!.errores.get(401)!;
      expect(r.body).toMatchObject({ codigoError: esperado.codigoError, mensaje: esperado.cuando });
    }
  });

  it('errores: 403 PROHIBIDO a quien no tiene un rol del contrato (caja, farmacia, superadministrador), con el mensaje del contrato', async () => {
    for (const [ruta, endpoint] of [
      ['/api/servicios', LISTA],
      [`/api/servicios/${ID_INEXISTENTE}`, DETALLE],
    ]) {
      const esperado = contrato.get(endpoint)!.errores.get(403)!;
      for (const rol of ['CAJERO', 'AUX_FARMACIA', 'SUPERADMIN']) {
        const r = await get(ruta, tokenDe([rol])).expect(403);
        expect(r.body).toMatchObject({
          codigoError: esperado.codigoError,
          mensaje: esperado.cuando,
        });
      }
    }
  });

  it('errores: 404 con el código y el mensaje del contrato (inexistente, de otra clínica o id mal formado)', async () => {
    const deB = await servicioNuevo({}, CLINICA_B);
    const esperado = contrato.get(DETALLE)!.errores.get(404)!;
    for (const id of [ID_INEXISTENTE, 'no-es-uuid', deB]) {
      const r = await get(`/api/servicios/${id}`).expect(404);
      expect(r.body).toMatchObject({ codigoError: esperado.codigoError, mensaje: esperado.cuando });
    }
  });

  it('errores: 400 DATOS_INVALIDOS con el mensaje del contrato si un parámetro no cumple las reglas', async () => {
    const esperado = contrato.get(LISTA)!.errores.get(400)!;
    for (const [consulta, campo] of [
      ['agendable=quizas', 'agendable'],
      ['categoria=HOSPITALIZACION', 'categoria'],
      [`q=${'x'.repeat(101)}`, 'q'],
      ['pagina=2', 'pagina'], // el catálogo no se pagina: un parámetro ajeno se rechaza
    ]) {
      const r = await get(`/api/servicios?${consulta}`).expect(400);
      expect(r.body).toMatchObject({
        codigoError: esperado.codigoError,
        mensaje: esperado.cuando,
        detalles: [expect.objectContaining({ campo })],
      });
    }
  });

  it('roles: recepción, veterinaria y administración consultan los dos endpoints', async () => {
    const id = await servicioNuevo();
    for (const rol of contrato.get(LISTA)!.roles) {
      const token = tokenDe([rol]);
      await get('/api/servicios', token).expect(200);
      await get(`/api/servicios/${id}`, token).expect(200);
    }
  });

  it('las cabeceras del contrato (Authorization, X-Modulo-Cliente, X-Correlacion-Id) se aceptan y la correlación se conserva', async () => {
    const correlacion = '5b0c0a7e-3c1f-4c43-9a43-0d7a4a4c2b11';
    const r = await get('/api/servicios?agendable=true')
      .set('X-Modulo-Cliente', 'AGENDA')
      .set('X-Correlacion-Id', correlacion)
      .expect(200);
    expect(r.headers['x-correlacion-id']).toBe(correlacion);
  });

  it('casos límite (T013): el precio es informativo: refleja el vigente, y el cuerpo no trae versión, estado ni auditoría', async () => {
    const clinica = '77777777-7777-4777-8777-777777777774';
    const id = await servicioNuevo({}, clinica);
    const antes = (
      await get(`/api/servicios/${id}`, tokenDe(['RECEPCIONISTA'], clinica)).expect(200)
    ).body;
    const lista = (await como(admin(clinica), request(m1.url).get('/admin/servicios')).expect(200))
      .body.items[0];
    await como(admin(clinica), request(m1.url).put(`/admin/servicios/${id}`))
      .send({
        nombre: lista.nombre,
        categoria: lista.categoria,
        duracionMin: lista.duracionMin,
        agendable: lista.agendable,
        precioBase: '65000',
        categoriaImpuesto: lista.categoriaImpuesto,
        version: lista.version,
      })
      .expect(200);
    const despues = await get(`/api/servicios/${id}`, tokenDe(['RECEPCIONISTA'], clinica)).expect(
      200,
    );
    expect(antes.precioBase).toBe('60000.00');
    expect(despues.body.precioBase).toBe('65000.00');
    const texto = JSON.stringify(despues.body);
    for (const prohibido of ['version', 'activo', 'archivadoEn', 'actualizadoEn', 'creadoPor']) {
      expect(texto).not.toContain(prohibido);
    }
  });
});
