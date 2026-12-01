// Feature M0-005
// Prueba de contrato de S-M0-01 «Consultar datos de plataforma» (SC-001) y escenarios de la spec, de
// punta a punta: la app de M0 con los módulos REALES de identidad, clínicas y usuarios (guards,
// validación, filtro de errores, bcrypt, firma RS256) y acceso a datos en memoria. Los campos, tipos
// y errores esperados se LEEN de `docs/contratos-integracion.md` (raíz del monorrepo, que manda sobre
// la copia del módulo): si el contrato cambia y el servicio no, esta prueba falla. Se corre con
// `npm run test:e2e` (está aquí y no en `test/e2e/` porque es del contrato).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { HasheadorBcrypt } from '../../src/infrastructure/adapters/out/security/hasheador-bcrypt';
import { crearAppIdentidad, type AppIdentidad } from '../support/app-identidad';
import { crearUsuarioDePrueba } from '../support/identidad-memoria';
import { RAIZ } from '../support/fuentes';

// ---------------------------------------------------------------------------------------------
// El contrato, leído del documento
// ---------------------------------------------------------------------------------------------
const RUTA_CONTRATO_RAIZ = join(RAIZ, '..', 'docs', 'contratos-integracion.md');
const RUTA_CONTRATO_MODULO = join(
  RAIZ,
  'features/005-consultar-datos-de-plataforma/2-technical/contracts/S-M0-01-consultar-datos-de-plataforma.md',
);

interface ContratoEndpoint {
  roles: string;
  parametros: string;
  campos: Map<string, string>;
  errores: Map<number, { codigoError: string; cuando: string }>;
}

function seccionDelServicio(texto: string): string {
  // En el documento común el servicio es un encabezado `###`; en la copia del módulo, un `##`.
  const encabezado = /^(#{2,3}) `S-M0-01` Consultar datos de plataforma$/m.exec(texto);
  expect(encabezado).not.toBeNull();
  const inicio = encabezado!.index;
  const nivel = encabezado![1].length;
  const resto = texto.slice(inicio + encabezado![0].length);
  // Termina en el siguiente encabezado del mismo nivel o superior (los inferiores son sus endpoints).
  const fin = resto.search(new RegExp(`\\n#{2,${nivel}} `));
  return texto.slice(inicio, fin >= 0 ? inicio + encabezado![0].length + fin : texto.length);
}

function leerContrato(texto: string): Map<string, ContratoEndpoint> {
  const seccion = seccionDelServicio(texto);
  const resultado = new Map<string, ContratoEndpoint>();
  for (const bloque of seccion.split(/\n#{3,4} (?=`GET )/).slice(1)) {
    const titulo = bloque.split('\n', 1)[0].replace(/`/g, '').trim();
    // «Traducción en el cliente» es del consumidor, no de un endpoint.
    if (!titulo.startsWith('GET ')) continue;
    const endpoint: ContratoEndpoint = {
      roles: /- \*\*Roles\*\*: `([^`]+)`/.exec(bloque)?.[1] ?? '',
      parametros: /- \*\*Parámetros\*\*: (.+)/.exec(bloque)?.[1] ?? '',
      campos: new Map(),
      errores: new Map(),
    };
    const [respuesta, errores] = bloque.split('**Errores**');
    for (const fila of respuesta.split('\n')) {
      const m = /^\| ([\w[\].]+) \| (.+?) \|$/.exec(fila);
      if (m && m[1] !== 'Campo') endpoint.campos.set(m[1], m[2].replace(/\\\|/g, '|').trim());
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

/** Aplana el cuerpo a rutas del contrato: `items[].usuarioId`, `roles[]`... con sus valores. */
function aplanar(valor: unknown, ruta = ''): Array<[string, unknown]> {
  if (Array.isArray(valor)) {
    if (valor.length === 0) return [[`${ruta}[]`, undefined]];
    return valor.flatMap((v) => aplanar(v, `${ruta}[]`));
  }
  if (valor !== null && typeof valor === 'object') {
    return Object.entries(valor).flatMap(([k, v]) => aplanar(v, ruta ? `${ruta}.${k}` : k));
  }
  return [[ruta, valor]];
}

function cumpleTipo(tipo: string, valor: unknown): boolean {
  if (tipo === 'uuid') return typeof valor === 'string' && UUID.test(valor);
  if (tipo === 'string') return typeof valor === 'string';
  if (tipo === 'string|null') return valor === null || typeof valor === 'string';
  if (tipo === 'boolean') return typeof valor === 'boolean';
  if (tipo === 'enum') return typeof valor === 'string' && /^[A-Z_]+$/.test(valor);
  if (tipo === 'string IANA') {
    try {
      new Intl.DateTimeFormat('es', { timeZone: String(valor) });
      return typeof valor === 'string' && valor.includes('/');
    } catch {
      return false;
    }
  }
  const alternativas = [...tipo.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  if (tipo.startsWith('enum') && alternativas.length > 0)
    return alternativas.includes(String(valor));
  throw new Error(`Tipo de contrato sin regla en la prueba: ${tipo}`);
}

/** El cuerpo tiene EXACTAMENTE los campos del contrato, con sus tipos. */
function cumpleContrato(endpoint: string, cuerpo: unknown): void {
  const esperado = contrato.get(endpoint)!;
  const planos = aplanar(cuerpo);
  const rutas = new Set(planos.map(([r]) => r));
  // Los arreglos pueden venir vacíos (la ruta sola aparece); los demás campos deben estar todos.
  for (const campo of esperado.campos.keys()) {
    const hijo = [...rutas].some((r) => r === campo || r === `${campo.replace(/\[\]$/, '')}[]`);
    expect({ endpoint, campo, presente: hijo }).toEqual({ endpoint, campo, presente: true });
  }
  for (const ruta of rutas) {
    expect({ endpoint, ruta, enContrato: esperado.campos.has(ruta) }).toEqual({
      endpoint,
      ruta,
      enContrato: true,
    });
  }
  for (const [ruta, valor] of planos) {
    if (valor === undefined) continue;
    const tipo = esperado.campos.get(ruta)!;
    expect({ endpoint, ruta, valor, cumple: cumpleTipo(tipo, valor) }).toEqual({
      endpoint,
      ruta,
      valor,
      cumple: true,
    });
  }
}

// ---------------------------------------------------------------------------------------------
// La app
// ---------------------------------------------------------------------------------------------
const hasheador = new HasheadorBcrypt();
const CONTRASENA = 'Contrasena123';
let m0: AppIdentidad;
let tokenSuper: string;
let contador = 0;

interface Administrada {
  clinicaId: string;
  sedeId: string;
  token: string;
}

const login = (email: string, contrasena: string) =>
  request(m0.url).post('/auth/login').send({ email, contrasena });
const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);

async function clinicaAdministrada(plan: 'BASICO' | 'PRO' = 'PRO'): Promise<Administrada> {
  contador += 1;
  const r = await como(tokenSuper, request(m0.url).post('/admin/clinicas'))
    .send({
      razonSocial: `Patitas ${contador} SAS`,
      nombreComercial: `Patitas ${contador}`,
      nit: `900.${String(500 + contador).padStart(3, '0')}.456-7`,
      plan,
      primeraSede: { nombre: 'Sede Centro', ciudad: 'Santa Marta', direccion: 'Calle 1 # 2-3' },
      administrador: { nombre: 'Ana Pérez', email: `admin${contador}@patitas.co` },
    })
    .expect(201);
  const sesion = await login(
    r.body.administrador.email,
    r.body.administrador.contrasenaTemporal,
  ).expect(200);
  return { clinicaId: r.body.clinicaId, sedeId: r.body.sedeId, token: sesion.body.tokenAcceso };
}

const crearSede = async (a: Administrada, cuerpo: Record<string, string>) =>
  (await como(a.token, request(m0.url).post('/admin/sedes')).send(cuerpo).expect(201)).body
    .sedeId as string;

let secuencia = 0;
/** Crea un usuario por la API y devuelve su id, su correo y su contraseña temporal. */
async function usuarioNuevo(a: Administrada, cambios: Record<string, unknown> = {}) {
  secuencia += 1;
  const cuerpo = {
    nombre: `Usuario ${secuencia}`,
    email: `usuario${secuencia}@patitas.co`,
    roles: ['RECEPCIONISTA'],
    sedes: [a.sedeId],
    ...cambios,
  };
  const r = await como(a.token, request(m0.url).post('/admin/usuarios')).send(cuerpo).expect(201);
  return { ...(r.body as { usuarioId: string; contrasenaTemporal: string }), email: cuerpo.email };
}

const usuarios = (token: string, consulta = '') =>
  como(token, request(m0.url).get(`/api/usuarios${consulta}`));
const sedes = (token: string, consulta = '') =>
  como(token, request(m0.url).get(`/api/sedes${consulta}`));
const clinica = (token: string) => como(token, request(m0.url).get('/api/clinica'));

beforeAll(async () => {
  m0 = await crearAppIdentidad({ conUsuarios: true });
  const hash = await hasheador.hashear(CONTRASENA);
  m0.usuarios.agregar(
    crearUsuarioDePrueba({
      email: 'root@veterinaria.co',
      contrasenaHash: hash,
      clinica: null,
      roles: ['SUPERADMIN'],
      sedes: [],
    }),
  );
  tokenSuper = (await login('root@veterinaria.co', CONTRASENA).expect(200)).body.tokenAcceso;
});

afterAll(async () => {
  await m0.app.close();
});

// ---------------------------------------------------------------------------------------------
describe('Contrato S-M0-01: el documento de integración y la copia del módulo coinciden', () => {
  it('la copia de features/005/.../contracts tiene los mismos endpoints, campos, roles y errores', () => {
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
    expect([...contrato.keys()]).toEqual([
      'GET /api/usuarios',
      'GET /api/sedes',
      'GET /api/clinica',
    ]);
    expect(contrato.get('GET /api/usuarios')!.roles).toBe('ADMIN_CLINICA');
    expect(contrato.get('GET /api/sedes')!.roles).toBe('CUALQUIER_ROL');
    expect(contrato.get('GET /api/clinica')!.roles).toBe('CUALQUIER_ROL');
    expect([...contrato.get('GET /api/usuarios')!.campos.keys()]).toEqual([
      'items[].usuarioId',
      'items[].nombre',
      'items[].email',
      'items[].roles[]',
      'items[].sedes[]',
      'items[].tarjetaProfesional',
      'items[].activo',
    ]);
    expect(contrato.get('GET /api/sedes')!.campos.get('items[].telefono')).toBe('string|null');
    expect([...contrato.get('GET /api/clinica')!.campos.keys()]).toEqual([
      'clinicaId',
      'nombreComercial',
      'razonSocial',
      'nit',
      'zonaHoraria',
      'plan',
    ]);
  });
});

describe('Contrato S-M0-01: cada endpoint responde los campos, tipos y errores del contrato (SC-001)', () => {
  it('GET /api/usuarios: exactamente los campos y tipos del contrato (con tarjeta y sin tarjeta)', async () => {
    const a = await clinicaAdministrada();
    await usuarioNuevo(a, { roles: ['VETERINARIO'], tarjetaProfesional: 'TP-1', nombre: 'Vet' });
    await usuarioNuevo(a, {
      roles: ['VETERINARIO', 'CAJERO'],
      tarjetaProfesional: 'TP-2',
      nombre: 'Vet Cajero',
    });

    const r = await usuarios(a.token, '?rol=VETERINARIO').expect(200);
    expect(r.body.items).toHaveLength(2);
    cumpleContrato('GET /api/usuarios', r.body);
    expect(r.body.items[1].roles.sort()).toEqual(['CAJERO', 'VETERINARIO']);

    // Sin tarjeta: el campo está y vale null.
    const sinTarjeta = await usuarios(a.token, '?rol=ADMIN_CLINICA').expect(200);
    expect(sinTarjeta.body.items[0].tarjetaProfesional).toBeNull();
    cumpleContrato('GET /api/usuarios', sinTarjeta.body);
  });

  it('GET /api/sedes: exactamente los campos y tipos del contrato; items[].telefono es string o null', async () => {
    const a = await clinicaAdministrada();
    await crearSede(a, {
      nombre: 'Sede Norte',
      ciudad: 'Santa Marta',
      direccion: 'Carrera 5',
      telefono: '+57 605 4210001',
    });

    const r = await sedes(a.token).expect(200);
    cumpleContrato('GET /api/sedes', r.body);
    const porNombre = Object.fromEntries(
      r.body.items.map((s: { nombre: string }) => [s.nombre, s]),
    );
    expect(porNombre['Sede Norte'].telefono).toBe('+57 605 4210001');
    expect(porNombre['Sede Centro'].telefono).toBeNull();
    expect('telefono' in porNombre['Sede Centro']).toBe(true);
  });

  it('GET /api/clinica: exactamente los campos y tipos del contrato (plan BASICO o PRO)', async () => {
    for (const plan of ['BASICO', 'PRO'] as const) {
      const a = await clinicaAdministrada(plan);
      const r = await clinica(a.token).expect(200);
      cumpleContrato('GET /api/clinica', r.body);
      expect(r.body.plan).toBe(plan);
    }
  });

  it('errores: 401 NO_AUTENTICADO en los tres endpoints, con el mensaje del contrato', async () => {
    for (const ruta of ['/api/usuarios?rol=VETERINARIO', '/api/sedes', '/api/clinica']) {
      const r = await request(m0.url).get(ruta).expect(401);
      const esperado = contrato.get(`GET ${ruta.split('?')[0]}`)!.errores.get(401)!;
      expect(r.body).toMatchObject({ codigoError: esperado.codigoError, mensaje: esperado.cuando });
    }
  });

  it('errores: 403 PROHIBIDO a quien no es administrador, y 400 DATOS_INVALIDOS sin rol, con el mensaje del contrato', async () => {
    const a = await clinicaAdministrada();
    const vet = await usuarioNuevo(a, { roles: ['VETERINARIO'], tarjetaProfesional: 'TP-1' });
    const tokenVet = (await login(vet.email, vet.contrasenaTemporal).expect(200)).body.tokenAcceso;
    const contratoUsuarios = contrato.get('GET /api/usuarios')!;

    const prohibido = await usuarios(tokenVet, '?rol=VETERINARIO').expect(403);
    expect(prohibido.body).toMatchObject({
      codigoError: contratoUsuarios.errores.get(403)!.codigoError,
      mensaje: contratoUsuarios.errores.get(403)!.cuando,
    });
    // El mensaje de DATOS_INVALIDOS es el global de la base (`errores-globales`); la columna
    // «Cuándo» del contrato lo describe con otras palabras. Se compara el código, el HTTP y que
    // los campos marcados vengan en `detalles`.
    const invalido = await usuarios(a.token).expect(400);
    expect(invalido.body).toMatchObject({
      codigoError: contratoUsuarios.errores.get(400)!.codigoError,
      mensaje: expect.any(String),
      detalles: [{ campo: 'rol' }],
    });
  });

  it('roles: cualquier rol de la clínica consulta sedes y clínica; solo el administrador consulta usuarios', async () => {
    const a = await clinicaAdministrada();
    for (const rol of ['RECEPCIONISTA', 'VETERINARIO', 'CAJERO', 'AUX_FARMACIA', 'ADMIN_CLINICA']) {
      const u = await usuarioNuevo(a, {
        roles: [rol],
        ...(rol === 'VETERINARIO' ? { tarjetaProfesional: 'TP-1' } : {}),
      });
      const token = (await login(u.email, u.contrasenaTemporal).expect(200)).body.tokenAcceso;
      await sedes(token).expect(200);
      await clinica(token).expect(200);
      await usuarios(token, '?rol=VETERINARIO').expect(rol === 'ADMIN_CLINICA' ? 200 : 403);
    }
  });

  it('las cabeceras del contrato (Authorization, X-Modulo-Cliente, X-Correlacion-Id) se aceptan y la correlación se conserva', async () => {
    const a = await clinicaAdministrada();
    const correlacion = '5b0c0a7e-3c1f-4c43-9a43-0d7a4a4c2b11';
    const r = await como(a.token, request(m0.url).get('/api/usuarios?rol=VETERINARIO'))
      .set('X-Modulo-Cliente', 'AGENDA')
      .set('X-Correlacion-Id', correlacion)
      .expect(200);
    expect(r.headers['x-correlacion-id']).toBe(correlacion);
  });
});

describe('US1 · Los módulos consultan el personal y las sedes', () => {
  it('Veterinarios de una sede: con tres veterinarios, dos en la sede A, M2 recibe los dos activos de la sede A', async () => {
    const a = await clinicaAdministrada();
    const sedeB = await crearSede(a, { nombre: 'Sede B' });
    const vet1 = await usuarioNuevo(a, {
      nombre: 'Vet 1',
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-1',
    });
    const vet2 = await usuarioNuevo(a, {
      nombre: 'Vet 2',
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-2',
      sedes: [a.sedeId, sedeB],
    });
    await usuarioNuevo(a, {
      nombre: 'Vet 3',
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-3',
      sedes: [sedeB],
    });
    await usuarioNuevo(a, { nombre: 'Cajero', roles: ['CAJERO'] });

    const r = await usuarios(a.token, `?rol=VETERINARIO&sedeId=${a.sedeId}`).expect(200);
    expect(r.body.items.map((i: { usuarioId: string }) => i.usuarioId)).toEqual([
      vet1.usuarioId,
      vet2.usuarioId,
    ]);
    expect(r.body.items[1].sedes.sort()).toEqual([a.sedeId, sedeB].sort());
    expect(r.body.items[0]).toMatchObject({
      tarjetaProfesional: 'TP-1',
      activo: true,
      roles: ['VETERINARIO'],
    });

    // Sin sede: los tres veterinarios de la clínica.
    const todos = await usuarios(a.token, '?rol=VETERINARIO').expect(200);
    expect(todos.body.items).toHaveLength(3);
  });

  it('Otra clínica: un usuario de la clínica X nunca recibe usuarios, sedes ni datos de otra clínica', async () => {
    const x = await clinicaAdministrada();
    const y = await clinicaAdministrada();
    await usuarioNuevo(x, {
      nombre: 'Vet de X',
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-1',
    });
    await usuarioNuevo(y, {
      nombre: 'Vet de Y',
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-2',
    });

    const deX = await usuarios(x.token, '?rol=VETERINARIO').expect(200);
    expect(deX.body.items.map((i: { nombre: string }) => i.nombre)).toEqual(['Vet de X']);
    // Pedir la sede de la otra clínica no la revela: la lista queda vacía.
    const conSedeAjena = await usuarios(x.token, `?rol=VETERINARIO&sedeId=${y.sedeId}`).expect(200);
    expect(conSedeAjena.body.items).toEqual([]);
    // Ningún parámetro cambia la clínica: se rechaza el que no existe.
    await usuarios(x.token, `?rol=VETERINARIO&clinicaId=${y.clinicaId}`).expect(400);

    const sedesX = await sedes(x.token).expect(200);
    expect(sedesX.body.items.map((s: { sedeId: string }) => s.sedeId)).toEqual([x.sedeId]);
    expect((await clinica(x.token).expect(200)).body.clinicaId).toBe(x.clinicaId);
  });

  it('Datos de la clínica: cualquier usuario autenticado recibe nombre, NIT, zona horaria y plan', async () => {
    const a = await clinicaAdministrada('BASICO');
    const cajero = await usuarioNuevo(a, { roles: ['CAJERO'] });
    const token = (await login(cajero.email, cajero.contrasenaTemporal).expect(200)).body
      .tokenAcceso;
    const r = await clinica(token).expect(200);
    expect(r.body).toEqual({
      clinicaId: a.clinicaId,
      nombreComercial: expect.stringMatching(/^Patitas \d+$/),
      razonSocial: expect.stringMatching(/^Patitas \d+ SAS$/),
      nit: expect.stringMatching(/^\d+$/),
      zonaHoraria: 'America/Bogota',
      plan: 'BASICO',
    });
  });

  it('FR-002: las sedes salen con nombre, ciudad, dirección y teléfono, y el filtro activa separa activas e inactivas', async () => {
    const a = await clinicaAdministrada();
    const norte = await crearSede(a, {
      nombre: 'Sede Norte',
      ciudad: 'Ciénaga',
      direccion: 'Carrera 5',
      telefono: '3001234567',
    });
    await como(a.token, request(m0.url).patch(`/admin/sedes/${norte}/estado`))
      .send({ activa: false, version: 1 })
      .expect(200);

    const todas = await sedes(a.token).expect(200);
    expect(todas.body.items).toEqual([
      {
        sedeId: a.sedeId,
        nombre: 'Sede Centro',
        ciudad: 'Santa Marta',
        direccion: 'Calle 1 # 2-3',
        telefono: null,
        activa: true,
      },
      {
        sedeId: norte,
        nombre: 'Sede Norte',
        ciudad: 'Ciénaga',
        direccion: 'Carrera 5',
        telefono: '3001234567',
        activa: false,
      },
    ]);
    const activas = await sedes(a.token, '?activa=true').expect(200);
    expect(activas.body.items.map((s: { sedeId: string }) => s.sedeId)).toEqual([a.sedeId]);
    const inactivas = await sedes(a.token, '?activa=false').expect(200);
    expect(inactivas.body.items.map((s: { sedeId: string }) => s.sedeId)).toEqual([norte]);
    await sedes(a.token, '?activa=quizas').expect(400);
  });

  it('FR-003: ninguna respuesta incluye contraseñas, intentos fallidos ni datos de bloqueo (aunque el usuario esté bloqueado)', async () => {
    const a = await clinicaAdministrada();
    const u = await usuarioNuevo(a, { roles: ['CAJERO'], nombre: 'Marta Ruiz' });
    for (let i = 0; i < 6; i += 1) await login(u.email, 'incorrecta-xyz');

    const r = await usuarios(a.token, '?rol=CAJERO').expect(200);
    expect(r.body.items).toHaveLength(1);
    const texto = JSON.stringify([
      r.body,
      (await sedes(a.token)).body,
      (await clinica(a.token)).body,
    ]);
    expect(texto).not.toMatch(/contrasena|hash|intentos|bloquead|bloqueo|temporal|version/i);
    expect(texto).not.toContain(u.contrasenaTemporal);
  });

  it('BR-001: el servicio es de solo lectura: ningún método distinto de GET existe en /api', async () => {
    const a = await clinicaAdministrada();
    for (const ruta of ['/api/usuarios', '/api/sedes', '/api/clinica']) {
      for (const metodo of ['post', 'put', 'patch', 'delete'] as const) {
        const r = await como(a.token, request(m0.url)[metodo](ruta)).send({});
        expect({ ruta, metodo, estado: r.status }).toEqual({ ruta, metodo, estado: 404 });
      }
    }
  });

  it('un cambio hecho en M0-003/M0-004 se ve en la consulta siguiente (los datos no se duplican)', async () => {
    const a = await clinicaAdministrada();
    const vet = await usuarioNuevo(a, { roles: ['VETERINARIO'], tarjetaProfesional: 'TP-1' });
    expect((await usuarios(a.token, '?rol=VETERINARIO').expect(200)).body.items).toHaveLength(1);

    await como(a.token, request(m0.url).patch(`/admin/usuarios/${vet.usuarioId}/estado`))
      .send({ activo: false, version: 1 })
      .expect(200);
    expect((await usuarios(a.token, '?rol=VETERINARIO').expect(200)).body.items).toEqual([]);
    const inactivos = await usuarios(a.token, '?rol=VETERINARIO&activo=false').expect(200);
    expect(inactivos.body.items).toMatchObject([{ usuarioId: vet.usuarioId, activo: false }]);
  });
});

describe('OpenAPI', () => {
  it('/docs documenta los tres endpoints con su rol, sus cabeceras, su ejemplo y sus errores', async () => {
    const doc = (await request(m0.url).get('/docs-json').expect(200)).body;
    const esperados: Array<[string, string, string]> = [
      ['/api/usuarios', 'ADMIN_CLINICA', '403'],
      ['/api/sedes', 'cualquier usuario de la clínica', '400'],
      ['/api/clinica', 'cualquier usuario de la clínica', '401'],
    ];
    for (const [ruta, rol, codigo] of esperados) {
      const operacion = doc.paths[ruta]?.get;
      expect(operacion).toBeDefined();
      expect(operacion.description).toContain(rol);
      expect(operacion.description).toContain('X-Correlacion-Id');
      expect(Object.keys(operacion.responses)).toEqual(
        expect.arrayContaining(['200', '401', codigo]),
      );
      expect(operacion.security).toBeDefined();
      expect(operacion.tags).toEqual(['Consultar datos de plataforma (S-M0-01)']);
    }
    expect(doc.paths['/api/usuarios'].get.description).toContain('rol=VETERINARIO');
    const parametros = doc.paths['/api/usuarios'].get.parameters.map(
      (p: { name: string }) => p.name,
    );
    expect(parametros).toEqual(expect.arrayContaining(['rol', 'sedeId', 'activo']));
  });
});

describe('NFR-001 · Rendimiento', () => {
  it('p95 < 200 ms en los tres endpoints con una clínica de 60 usuarios (acceso a datos en memoria: mide la capa HTTP y el caso de uso, no PostgreSQL)', async () => {
    const a = await clinicaAdministrada();
    for (let i = 0; i < 59; i += 1) {
      m0.usuarios.agregar(
        crearUsuarioDePrueba({
          email: `carga${secuencia + i}@patitas.co`,
          nombre: `Carga ${i}`,
          clinica: { id: a.clinicaId, estado: 'ACTIVA', zonaHoraria: 'America/Bogota' },
          roles: ['VETERINARIO'],
          tarjetaProfesional: `TP-${i}`,
          sedes: [a.sedeId],
        }),
      );
    }
    const p95 = async (consulta: () => request.Test): Promise<number> => {
      const tiempos: number[] = [];
      for (let i = 0; i < 100; i += 1) {
        const inicio = process.hrtime.bigint();
        await consulta().expect(200);
        tiempos.push(Number(process.hrtime.bigint() - inicio) / 1e6);
      }
      return tiempos.sort((x, y) => x - y)[94];
    };
    expect(await p95(() => usuarios(a.token, '?rol=VETERINARIO'))).toBeLessThan(200);
    expect(await p95(() => sedes(a.token))).toBeLessThan(200);
    expect(await p95(() => clinica(a.token))).toBeLessThan(200);
  });
});

describe('Casos límite', () => {
  it('Sin rol, la consulta de usuarios se rechaza con DATOS_INVALIDOS: no se entrega la lista completa por error', async () => {
    const a = await clinicaAdministrada();
    await usuarioNuevo(a, { roles: ['CAJERO'] });
    for (const consulta of [
      '',
      '?rol=',
      '?activo=true',
      `?sedeId=${a.sedeId}`,
      '?rol=DIOS',
      '?rol=SUPERADMIN',
    ]) {
      const r = await usuarios(a.token, consulta).expect(400);
      expect({ consulta, ...r.body }).toMatchObject({
        consulta,
        codigoError: 'DATOS_INVALIDOS',
        detalles: [{ campo: expect.any(String) }],
      });
      expect(r.body.items).toBeUndefined();
    }
  });

  it('Los usuarios inactivos solo aparecen si se pide expresamente (activo=false); con activo=true o sin él, no', async () => {
    const a = await clinicaAdministrada();
    await usuarioNuevo(a, { nombre: 'Activo', roles: ['VETERINARIO'], tarjetaProfesional: 'TP-1' });
    const inactivo = await usuarioNuevo(a, {
      nombre: 'Inactivo',
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-2',
    });
    await como(a.token, request(m0.url).patch(`/admin/usuarios/${inactivo.usuarioId}/estado`))
      .send({ activo: false, version: 1 })
      .expect(200);

    const nombres = async (consulta: string) =>
      (await usuarios(a.token, consulta).expect(200)).body.items.map(
        (i: { nombre: string }) => i.nombre,
      );
    expect(await nombres('?rol=VETERINARIO')).toEqual(['Activo']);
    expect(await nombres('?rol=VETERINARIO&activo=true')).toEqual(['Activo']);
    expect(await nombres('?rol=VETERINARIO&activo=false')).toEqual(['Inactivo']);
  });

  it('El superadministrador no pertenece a una clínica: sus consultas responden 403 PROHIBIDO', async () => {
    await usuarios(tokenSuper, '?rol=VETERINARIO').expect(403);
    await sedes(tokenSuper).expect(403);
    await clinica(tokenSuper).expect(403);
  });
});
