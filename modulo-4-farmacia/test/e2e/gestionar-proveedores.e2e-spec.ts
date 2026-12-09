// Feature M4-001
// Gestionar proveedores, de punta a punta: la app de M4 con el módulo REAL de catálogo (controller,
// caso de uso, guards RS256) y el acceso a datos en memoria, con reloj fijo. Cada escenario de la
// spec lleva su nombre. «Disponible para entradas y órdenes» se prueba con la parte propia de esta
// feature: el proveedor activo aparece en `GET /api/proveedores` (la lista de la que eligen M4-003
// y M4-012); su uso en entradas y órdenes se prueba en esas features.
import request from 'supertest';
import {
  PAGINA_POR_DEFECTO,
  TAMANO_PAGINA_MAXIMO,
  TAMANO_PAGINA_POR_DEFECTO,
} from '../../src/domain/model/shared/paginacion';
import { AHORA_FIJO, crearAppCatalogo, type AppCatalogo } from '../support/app-catalogo';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1 } from '../support/tokens';

const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MENSAJE_DUPLICADO = 'Ya existe un proveedor con ese NIT.';
const MENSAJE_NIT = 'El NIT o su dígito de verificación no son válidos.';
const MENSAJE_NO_ENCONTRADO = 'El proveedor no existe en la clínica.';
const MENSAJE_VERSION = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';
const MENSAJE_DATOS = 'Uno o más datos no cumplen las reglas; revise los campos marcados.';

let m4: AppCatalogo;

const tokenDe = (roles: string[], clinicaId = CLINICA_A) =>
  firmarToken(m4.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1] }));
const admin = (clinicaId = CLINICA_A) => tokenDe(['ADMIN_CLINICA'], clinicaId);
const auxiliar = (clinicaId = CLINICA_A) => tokenDe(['AUX_FARMACIA'], clinicaId);

const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
const listar = (token: string, consulta = '') =>
  como(token, request(m4.url).get(`/api/proveedores${consulta}`));
const crear = (token: string, cuerpo: object) =>
  como(token, request(m4.url).post('/admin/proveedores')).send(cuerpo);
const editar = (token: string, id: string, cuerpo: object) =>
  como(token, request(m4.url).put(`/admin/proveedores/${id}`)).send(cuerpo);

interface ProveedorApi {
  proveedorId: string;
  nit: string;
  digitoVerificacion: string;
  razonSocial: string;
  contacto: string | null;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  diasEntrega: number | null;
  activo: boolean;
  version: number;
  actualizadoEn: string | null;
}

const distribuidora = (cambios: object = {}) => ({
  nit: '900123456',
  digitoVerificacion: '8',
  razonSocial: 'Distribuidora Veterinaria del Caribe S.A.S.',
  contacto: 'Marta Gómez',
  email: 'pedidos@proveedor.example',
  telefono: '3001234567',
  ciudad: 'Santa Marta',
  diasEntrega: 3,
  ...cambios,
});
const otroNit = (cambios: object = {}) =>
  distribuidora({
    nit: '800197268',
    digitoVerificacion: '4',
    razonSocial: 'Laboratorios Andinos',
    ...cambios,
  });
/** Cuerpo de PUT a partir de un proveedor leído: todos los campos editables + `activo` + versión. */
const aEdicion = (p: ProveedorApi, cambios: object = {}) => ({
  nit: p.nit,
  digitoVerificacion: p.digitoVerificacion,
  razonSocial: p.razonSocial,
  contacto: p.contacto,
  email: p.email,
  telefono: p.telefono,
  direccion: p.direccion,
  ciudad: p.ciudad,
  diasEntrega: p.diasEntrega,
  activo: p.activo,
  version: p.version,
  ...cambios,
});
const nuevaClinica = (() => {
  let n = 0;
  return () => `d4d4d4d4-0000-4000-8000-${String(++n).padStart(12, '0')}`;
})();

async function crearOk(token: string, cuerpo: object = distribuidora()): Promise<ProveedorApi> {
  const creado = (await crear(token, cuerpo).expect(201)).body as { proveedorId: string };
  const lista = (await listar(token, '?tamanoPagina=100').expect(200)).body.items as ProveedorApi[];
  return lista.find((p) => p.proveedorId === creado.proveedorId)!;
}

beforeAll(async () => {
  m4 = await crearAppCatalogo();
});

afterAll(async () => {
  await m4.app.close();
});

describe('US1 · El administrador mantiene los proveedores', () => {
  it('Crear: dado un NIT que no existe, al registrar el proveedor con correo queda activo y disponible para entradas y órdenes', async () => {
    const token = admin(nuevaClinica());
    const r = await crear(token, distribuidora()).expect(201);
    expect(r.body).toEqual({ proveedorId: expect.stringMatching(/^[0-9a-f-]{36}$/), version: 1 });
    const lista = await listar(auxiliar(), '').expect(200);
    expect(lista.body.total).toBe(0); // otra clínica: no lo ve
    const propia = await listar(token).expect(200);
    expect(propia.body).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 1 });
    expect(propia.body.items[0]).toEqual({
      proveedorId: r.body.proveedorId,
      nit: '900123456',
      digitoVerificacion: '8',
      razonSocial: 'Distribuidora Veterinaria del Caribe S.A.S.',
      contacto: 'Marta Gómez',
      email: 'pedidos@proveedor.example',
      telefono: '3001234567',
      direccion: null,
      ciudad: 'Santa Marta',
      diasEntrega: 3,
      activo: true,
      version: 1,
      actualizadoEn: '2026-12-04T10:30:00-05:00',
    });
    expect(AHORA_FIJO.toISOString()).toBe('2026-12-04T15:30:00.000Z');
  });

  it('Crear: el auxiliar de farmacia de esa clínica ve el proveedor activo (la lista de la que elige al registrar una entrada)', async () => {
    const clinica = nuevaClinica();
    const nuevo = await crearOk(admin(clinica));
    const r = await listar(auxiliar(clinica)).expect(200);
    expect(r.body.items.map((p: ProveedorApi) => p.proveedorId)).toEqual([nuevo.proveedorId]);
  });

  it('NIT repetido: dado un proveedor con el mismo NIT, al registrar otro se rechaza con «Ya existe un proveedor con ese NIT»', async () => {
    const token = admin(nuevaClinica());
    await crearOk(token);
    const r = await crear(token, distribuidora({ razonSocial: 'Otra razón social' })).expect(409);
    expect(r.body).toMatchObject({
      codigoError: 'PROVEEDOR_DUPLICADO',
      mensaje: MENSAJE_DUPLICADO,
    });
    expect((await listar(token).expect(200)).body.total).toBe(1);
  });

  it('NIT repetido: el mismo NIT escrito con puntos también se rechaza; en otra clínica sí se permite', async () => {
    const token = admin(nuevaClinica());
    await crearOk(token);
    await crear(token, distribuidora({ nit: '900.123.456' })).expect(409);
    await crear(admin(nuevaClinica()), distribuidora()).expect(201);
  });

  it('NIT inválido: dado un dígito de verificación incorrecto, al registrar se rechaza con «El NIT o su dígito de verificación no son válidos»', async () => {
    const token = admin(nuevaClinica());
    const r = await crear(token, distribuidora({ digitoVerificacion: '3' })).expect(400);
    expect(r.body).toMatchObject({ codigoError: 'NIT_INVALIDO', mensaje: MENSAJE_NIT });
    await crear(token, distribuidora({ nit: '12ab5678', digitoVerificacion: '3' })).expect(400);
    expect((await listar(token).expect(200)).body.total).toBe(0);
  });

  it('Inactivar: dado un proveedor activo, al inactivarlo no se ofrece para entradas ni órdenes nuevas y su historial se conserva', async () => {
    const clinica = nuevaClinica();
    const token = admin(clinica);
    const p = await crearOk(token);
    const r = await editar(token, p.proveedorId, aEdicion(p, { activo: false })).expect(200);
    expect(r.body).toMatchObject({ proveedorId: p.proveedorId, activo: false, version: 2 });
    // No se ofrece: el auxiliar (que elige proveedor al registrar entradas) ya no lo ve.
    expect((await listar(auxiliar(clinica)).expect(200)).body.items).toEqual([]);
    // Se conserva: el administrador lo sigue viendo, inactivo, con sus datos.
    const guardado = (await listar(token, '?activo=false').expect(200)).body.items[0];
    expect(guardado).toMatchObject({
      proveedorId: p.proveedorId,
      activo: false,
      razonSocial: p.razonSocial,
      nit: '900123456',
    });
  });

  it('Reactivar: dado un proveedor inactivo, al reactivarlo vuelve a ofrecerse para entradas y órdenes nuevas', async () => {
    const clinica = nuevaClinica();
    const token = admin(clinica);
    const p = await crearOk(token);
    const inactivo = (
      await editar(token, p.proveedorId, aEdicion(p, { activo: false })).expect(200)
    ).body as ProveedorApi;
    const r = await editar(token, p.proveedorId, aEdicion(inactivo, { activo: true })).expect(200);
    expect(r.body).toMatchObject({ activo: true, version: 3 });
    const ofrecidos = (await listar(auxiliar(clinica)).expect(200)).body.items as ProveedorApi[];
    expect(ofrecidos.map((x) => x.proveedorId)).toEqual([p.proveedorId]);
  });
});

describe('Casos límite', () => {
  it('Un proveedor no se borra; se inactiva: no existe ninguna ruta de borrado', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    await como(token, request(m4.url).delete(`/admin/proveedores/${p.proveedorId}`)).expect(404);
    await como(token, request(m4.url).delete('/admin/proveedores')).expect(404);
    expect((await listar(token).expect(200)).body.total).toBe(1);
  });

  it('El NIT se guarda sin puntos y con su dígito de verificación aparte', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(
      token,
      distribuidora({ nit: ' 900.123.456 ', digitoVerificacion: ' 8 ' }),
    );
    expect(p).toMatchObject({ nit: '900123456', digitoVerificacion: '8' });
    expect(Object.values(p)).not.toContain('900123456-8');
  });
});

describe('Validación, edición y concurrencia', () => {
  it('datos faltantes o mal formados: 400 DATOS_INVALIDOS con los campos marcados y sin guardar', async () => {
    const token = admin(nuevaClinica());
    const r = await crear(token, {
      nit: '900123456',
      digitoVerificacion: '8',
      razonSocial: '  ',
      email: 'sin-arroba',
      telefono: '12',
      diasEntrega: 400,
    }).expect(400);
    expect(r.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', mensaje: MENSAJE_DATOS });
    expect(r.body.detalles.map((d: { campo: string }) => d.campo).sort()).toEqual([
      'diasEntrega',
      'email',
      'razonSocial',
      'telefono',
    ]);
    expect((await listar(token).expect(200)).body.total).toBe(0);
  });

  it('un campo que no existe, o un tipo equivocado, es 400 DATOS_INVALIDOS', async () => {
    const token = admin(nuevaClinica());
    const extra = await crear(token, distribuidora({ clinicaId: CLINICA_A })).expect(400);
    expect(extra.body.codigoError).toBe('DATOS_INVALIDOS');
    const tipo = await crear(token, distribuidora({ nit: 900123456 })).expect(400);
    expect(tipo.body.codigoError).toBe('DATOS_INVALIDOS');
    await crear(token, {}).expect(400);
  });

  it('editar cambia los datos, sube la versión y responde con el proveedor completo', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    const r = await editar(
      token,
      p.proveedorId,
      aEdicion(p, {
        razonSocial: 'Nueva razón social',
        email: 'Nuevo@Proveedor.Example',
        diasEntrega: null,
      }),
    ).expect(200);
    expect(r.body).toMatchObject({
      razonSocial: 'Nueva razón social',
      email: 'nuevo@proveedor.example',
      diasEntrega: null,
      version: 2,
      activo: true,
    });
  });

  it('editar sin `activo` o sin `version` es 400 DATOS_INVALIDOS', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    const { activo: _a, ...sinActivo } = aEdicion(p);
    await editar(token, p.proveedorId, sinActivo).expect(400);
    const { version: _v, ...sinVersion } = aEdicion(p);
    await editar(token, p.proveedorId, sinVersion).expect(400);
  });

  it('editar con una versión vieja: 409 VERSION_EN_CONFLICTO y no pisa el cambio de la otra persona', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    await editar(token, p.proveedorId, aEdicion(p, { razonSocial: 'Primero' })).expect(200);
    const r = await editar(token, p.proveedorId, aEdicion(p, { razonSocial: 'Segundo' })).expect(
      409,
    );
    expect(r.body).toMatchObject({ codigoError: 'VERSION_EN_CONFLICTO', mensaje: MENSAJE_VERSION });
    expect((await listar(token).expect(200)).body.items[0].razonSocial).toBe('Primero');
  });

  it('editar con el NIT de otro proveedor de la clínica: 409 PROVEEDOR_DUPLICADO; con NIT inválido: 400 NIT_INVALIDO', async () => {
    const token = admin(nuevaClinica());
    await crearOk(token);
    const segundo = await crearOk(token, otroNit());
    const dup = await editar(
      token,
      segundo.proveedorId,
      aEdicion(segundo, { nit: '900123456', digitoVerificacion: '8' }),
    ).expect(409);
    expect(dup.body.codigoError).toBe('PROVEEDOR_DUPLICADO');
    const mal = await editar(
      token,
      segundo.proveedorId,
      aEdicion(segundo, { digitoVerificacion: '1' }),
    ).expect(400);
    expect(mal.body.codigoError).toBe('NIT_INVALIDO');
  });

  it('editar un proveedor que no existe, de otra clínica o con un id que no es uuid: 404 PROVEEDOR_NO_ENCONTRADO', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    const cuerpo = aEdicion(p);
    for (const id of [ID_INEXISTENTE, 'no-es-un-uuid']) {
      const r = await editar(token, id, cuerpo).expect(404);
      expect(r.body).toMatchObject({
        codigoError: 'PROVEEDOR_NO_ENCONTRADO',
        mensaje: MENSAJE_NO_ENCONTRADO,
      });
    }
    await editar(admin(nuevaClinica()), p.proveedorId, cuerpo).expect(404);
  });
});

describe('Lista, roles y aislamiento', () => {
  it('FR-003: el auxiliar de farmacia solo recibe los activos aunque pida los inactivos; el administrador filtra', async () => {
    const clinica = nuevaClinica();
    const token = admin(clinica);
    const activo = await crearOk(token);
    const baja = await crearOk(token, otroNit());
    await editar(token, baja.proveedorId, aEdicion(baja, { activo: false })).expect(200);
    const delAuxiliar = await listar(auxiliar(clinica), '?activo=false').expect(200);
    expect(delAuxiliar.body.items.map((p: ProveedorApi) => p.proveedorId)).toEqual([
      activo.proveedorId,
    ]);
    expect((await listar(token).expect(200)).body.total).toBe(2);
    expect((await listar(token, '?activo=true').expect(200)).body.total).toBe(1);
    expect((await listar(token, '?activo=false').expect(200)).body.total).toBe(1);
  });

  it('busca por razón social, contacto o NIT (con o sin puntos), ordena por razón social y pagina', async () => {
    const token = admin(nuevaClinica());
    await crearOk(token, distribuidora({ razonSocial: 'Zeta Vet', contacto: 'Luis' }));
    await crearOk(token, otroNit({ razonSocial: 'Alfa Vet', contacto: 'Rosa' }));
    const todos = await listar(token).expect(200);
    expect(todos.body.items.map((p: ProveedorApi) => p.razonSocial)).toEqual([
      'Alfa Vet',
      'Zeta Vet',
    ]);
    for (const q of ['zeta', 'LUIS', '900.123', '900123']) {
      const r = await listar(token, `?q=${encodeURIComponent(q)}`).expect(200);
      expect(r.body.items.map((p: ProveedorApi) => p.razonSocial)).toEqual(['Zeta Vet']);
    }
    const pagina = await listar(token, '?pagina=2&tamanoPagina=1').expect(200);
    expect(pagina.body).toMatchObject({ pagina: 2, tamanoPagina: 1, total: 2 });
    expect(pagina.body.items.map((p: ProveedorApi) => p.razonSocial)).toEqual(['Zeta Vet']);
    await listar(token, '?activo=quizas').expect(400);
    await listar(token, '?tamanoPagina=0').expect(400);
  });

  it('aislamiento: cada clínica solo ve y edita lo suyo', async () => {
    const a = nuevaClinica();
    const b = nuevaClinica();
    await crearOk(admin(a));
    expect((await listar(admin(b)).expect(200)).body.total).toBe(0);
    expect((await listar(auxiliar(b)).expect(200)).body.total).toBe(0);
  });

  it('sin token: 401 NO_AUTENTICADO en las 3 rutas', async () => {
    for (const r of [
      request(m4.url).get('/api/proveedores'),
      request(m4.url).post('/admin/proveedores').send(distribuidora()),
      request(m4.url).put(`/admin/proveedores/${ID_INEXISTENTE}`).send({}),
    ]) {
      const res = await r.expect(401);
      expect(res.body.codigoError).toBe('NO_AUTENTICADO');
    }
  });

  it('crear y editar son solo del administrador: el auxiliar de farmacia recibe 403 PROHIBIDO', async () => {
    const token = auxiliar();
    expect((await crear(token, distribuidora()).expect(403)).body.codigoError).toBe('PROHIBIDO');
    expect((await editar(token, ID_INEXISTENTE, {}).expect(403)).body.codigoError).toBe(
      'PROHIBIDO',
    );
  });

  it('otros roles (cajero, veterinario, recepción) no ven ni modifican proveedores: 403 PROHIBIDO', async () => {
    for (const rol of ['CAJERO', 'VETERINARIO', 'RECEPCIONISTA']) {
      const token = tokenDe([rol]);
      expect((await listar(token).expect(403)).body.codigoError).toBe('PROHIBIDO');
      await crear(token, distribuidora()).expect(403);
      await editar(token, ID_INEXISTENTE, {}).expect(403);
    }
  });

  it('no exige la sede activa: funciona sin X-Sede-Id', async () => {
    await listar(admin(nuevaClinica())).expect(200);
  });
});

describe('Polish', () => {
  it('/docs-json documenta los 3 endpoints con sus roles y errores', async () => {
    const docs = (await request(m4.url).get('/docs-json').expect(200)).body;
    expect(Object.keys(docs.paths)).toEqual(
      expect.arrayContaining([
        '/api/proveedores',
        '/admin/proveedores',
        '/admin/proveedores/{proveedorId}',
      ]),
    );
    expect(docs.paths['/api/proveedores'].get.description).toContain('AUX_FARMACIA, ADMIN_CLINICA');
    expect(docs.paths['/admin/proveedores'].post.responses).toHaveProperty('409');
    expect(docs.paths['/admin/proveedores/{proveedorId}'].put.responses).toHaveProperty('404');
  });

  it('/docs-json documenta la paginación del listado de proveedores', async () => {
    const docs = (await request(m4.url).get('/docs-json').expect(200)).body;
    const parametros = docs.paths['/api/proveedores'].get.parameters;

    expect(parametros).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'pagina',
          in: 'query',
          required: false,
          schema: { type: 'integer', default: PAGINA_POR_DEFECTO, minimum: 1 },
        }),
        expect.objectContaining({
          name: 'tamanoPagina',
          in: 'query',
          required: false,
          schema: {
            type: 'integer',
            default: TAMANO_PAGINA_POR_DEFECTO,
            minimum: 1,
            maximum: TAMANO_PAGINA_MAXIMO,
          },
        }),
      ]),
    );
  });

  it('NFR-001 Auditoría: se guarda quién creó y quién cambió cada proveedor', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    expect(m4.proveedores.auditoria.get(p.proveedorId)).toEqual({
      creadoPor: claimsBase().sub,
      actualizadoPor: claimsBase().sub,
    });
  });
});
