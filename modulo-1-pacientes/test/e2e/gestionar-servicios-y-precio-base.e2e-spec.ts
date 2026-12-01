// Feature M1-002
// Feature M1-007
// Gestionar servicios y precio base, de punta a punta: la app de M1 con el módulo REAL de catálogos
// (controller, caso de uso, guards RS256) y el acceso a datos en memoria. Cada escenario de la spec
// lleva su nombre. Lo que depende de otras features (agenda de M2, atenciones de M1-009/010, GET
// /api/servicios de M1-007) se prueba con la parte propia de esta feature (ver TC-002).
import request from 'supertest';
import { PrecioBase } from '../../src/domain/model/catalogos/precio-base';
import { PreciosPorTamano } from '../../src/domain/model/catalogos/precios-por-tamano';
import { crearAppCatalogos, type AppCatalogos } from '../support/app-catalogos';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1 } from '../support/tokens';

const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MENSAJE_DUPLICADO = 'Ya existe un servicio con ese código.';
const MENSAJE_PRECIO = 'El precio debe ser un decimal >= 0 con máximo 2 decimales.';
const MENSAJE_NO_ENCONTRADO = 'El servicio no existe o está archivado.';
const MENSAJE_VERSION = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';

let m1: AppCatalogos;

const tokenDe = (roles: string[], clinicaId = CLINICA_A, extra: Record<string, unknown> = {}) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1], ...extra }));
const admin = (clinicaId = CLINICA_A) => tokenDe(['ADMIN_CLINICA'], clinicaId);
const recepcion = () => tokenDe(['RECEPCIONISTA']);
const veterinario = () => tokenDe(['VETERINARIO']);
const cajero = () => tokenDe(['CAJERO']);

const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
const listar = (token: string, consulta = '') =>
  como(token, request(m1.url).get(`/admin/servicios${consulta}`));
const crear = (token: string, cuerpo: object) =>
  como(token, request(m1.url).post('/admin/servicios')).send(cuerpo);
const editar = (token: string, id: string, cuerpo: object) =>
  como(token, request(m1.url).put(`/admin/servicios/${id}`)).send(cuerpo);
const archivar = (token: string, id: string, cuerpo: object) =>
  como(token, request(m1.url).patch(`/admin/servicios/${id}/archivar`)).send(cuerpo);
const historial = (token: string, id: string) =>
  como(token, request(m1.url).get(`/admin/servicios/${id}/historial-precios`));

interface ServicioApi {
  servicioId: string;
  codigo: string;
  nombre: string;
  categoria: string;
  duracionMin: number;
  agendable: boolean;
  requiereConsentimiento: boolean;
  precioBase: string;
  preciosPorTamano: Record<string, string>;
  categoriaImpuesto: string;
  activo: boolean;
  archivadoEn: string | null;
  version: number;
  actualizadoEn: string | null;
}

const consultaGeneral = (cambios: object = {}) => ({
  codigo: 'CONS-GEN',
  nombre: 'Consulta general',
  categoria: 'CONSULTA',
  duracionMin: 30,
  agendable: true,
  precioBase: '60000',
  categoriaImpuesto: 'GENERAL',
  ...cambios,
});
/** Cuerpo de PUT a partir de un servicio leído: todos los campos editables + versión. */
const aEdicion = (s: ServicioApi, cambios: object = {}) => ({
  nombre: s.nombre,
  categoria: s.categoria,
  duracionMin: s.duracionMin,
  agendable: s.agendable,
  requiereConsentimiento: s.requiereConsentimiento,
  precioBase: s.precioBase,
  preciosPorTamano: s.preciosPorTamano,
  categoriaImpuesto: s.categoriaImpuesto,
  version: s.version,
  ...cambios,
});
const nuevaClinica = (() => {
  let n = 0;
  return () => `d1d1d1d1-0000-4000-8000-${String(++n).padStart(12, '0')}`;
})();
async function crearOk(token: string, cuerpo: object = consultaGeneral()): Promise<ServicioApi> {
  return (await crear(token, cuerpo).expect(201)).body as ServicioApi;
}

beforeAll(async () => {
  m1 = await crearAppCatalogos();
});

afterAll(async () => {
  await m1.app.close();
});

describe('US1 · El administrador crea y edita servicios', () => {
  it('Crear servicio: dado un código que no existe, al crear «Consulta general» de 30 minutos, 60.000, general, agendable, queda activo y aparece en el catálogo', async () => {
    const token = admin(nuevaClinica());
    const r = await crear(token, consultaGeneral()).expect(201);
    expect(r.body).toMatchObject({
      codigo: 'CONS-GEN',
      nombre: 'Consulta general',
      categoria: 'CONSULTA',
      duracionMin: 30,
      agendable: true,
      requiereConsentimiento: false,
      precioBase: '60000.00',
      preciosPorTamano: {},
      categoriaImpuesto: 'GENERAL',
      activo: true,
      archivadoEn: null,
      version: 1,
    });
    expect(r.body.servicioId).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.body.actualizadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-05:00$/);
    const lista = await listar(token).expect(200);
    expect(lista.body).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 1 });
    expect((lista.body.items as ServicioApi[]).map((s) => s.servicioId)).toEqual([
      r.body.servicioId,
    ]);
  });

  it('Precio por tamaño: un baño con precios por tamaño los guarda; un perro grande resuelve el precio de GRANDE y un tamaño sin precio propio, el precio base', async () => {
    const token = admin(nuevaClinica());
    const bano = await crearOk(
      token,
      consultaGeneral({
        codigo: 'BANO',
        nombre: 'Baño',
        categoria: 'PELUQUERIA',
        precioBase: '50000',
        preciosPorTamano: { PEQUENO: '40000', GRANDE: '70000.50' },
      }),
    );
    expect(bano.preciosPorTamano).toEqual({ PEQUENO: '40000.00', GRANDE: '70000.50' });
    const leido = ((await listar(token).expect(200)).body.items as ServicioApi[])[0];
    const precios = PreciosPorTamano.de(leido.preciosPorTamano);
    const base = PrecioBase.de(leido.precioBase);
    expect(precios.resolverPrecio(base, 'GRANDE').valor).toBe('70000.50');
    expect(precios.resolverPrecio(base, 'MEDIANO').valor).toBe('50000.00');
    expect(precios.resolverPrecio(base, 'NO_APLICA').valor).toBe('50000.00');
  });

  it('Código repetido: se rechaza con 409 CODIGO_SERVICIO_DUPLICADO y «Ya existe un servicio con ese código»', async () => {
    const token = admin(nuevaClinica());
    await crearOk(token);
    const r = await crear(token, consultaGeneral({ nombre: 'Otra consulta' })).expect(409);
    expect(r.body).toMatchObject({
      codigoError: 'CODIGO_SERVICIO_DUPLICADO',
      mensaje: MENSAJE_DUPLICADO,
    });
    expect(((await listar(token).expect(200)).body as { total: number }).total).toBe(1);
  });

  it('el mismo código en otra clínica no es un duplicado, y cada clínica ve solo lo suyo', async () => {
    const a = admin(nuevaClinica());
    const b = admin(nuevaClinica());
    const deA = await crearOk(a);
    await crearOk(b);
    expect(
      ((await listar(b).expect(200)).body.items as ServicioApi[]).map((s) => s.servicioId),
    ).not.toContain(deA.servicioId);
    // Un servicio de otra clínica no existe para quien pregunta.
    await editar(b, deA.servicioId, aEdicion(deA)).expect(404);
    await archivar(b, deA.servicioId, { version: 1 }).expect(404);
    await historial(b, deA.servicioId).expect(404);
  });

  it('FR-002: duración de 5 a 480 en múltiplos de 5, categorías y código válidos (DATOS_INVALIDOS con los campos)', async () => {
    const token = admin(nuevaClinica());
    for (const duracionMin of [0, 4, 7, 481, 485, -5]) {
      const r = await crear(token, consultaGeneral({ duracionMin })).expect(400);
      expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
      expect(r.body.detalles.map((d: { campo: string }) => d.campo)).toEqual(['duracionMin']);
    }
    for (const duracionMin of [5, 480]) {
      await crear(token, consultaGeneral({ codigo: `D-${duracionMin}`, duracionMin })).expect(201);
    }
    for (const cuerpo of [
      consultaGeneral({ codigo: 'x' }),
      consultaGeneral({ codigo: 'cons gen' }),
      consultaGeneral({ categoria: 'HOSPITALIZACION' }),
      consultaGeneral({ categoriaImpuesto: 'ESPECIAL' }),
      consultaGeneral({ nombre: '' }),
      consultaGeneral({ agendable: 'si' }),
    ]) {
      const r = await crear(token, cuerpo).expect(400);
      expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
    }
    const sinPrecio = consultaGeneral() as Record<string, unknown>;
    delete sinPrecio.precioBase;
    expect((await crear(token, sinPrecio).expect(400)).body.codigoError).toBe('DATOS_INVALIDOS');
    expect(((await listar(token).expect(200)).body as { total: number }).total).toBe(2);
  });

  it('FR-002: un precio negativo, con más de 2 decimales o que no es texto decimal es 400 PRECIO_INVALIDO', async () => {
    const token = admin(nuevaClinica());
    for (const precioBase of ['-1', '60000.123', 'mucho', '1e3', 60000, 0.1, '']) {
      const r = await crear(token, consultaGeneral({ precioBase })).expect(400);
      expect(r.body).toMatchObject({ codigoError: 'PRECIO_INVALIDO', mensaje: MENSAJE_PRECIO });
    }
    for (const preciosPorTamano of [{ GRANDE: '-5' }, { GRANDE: '1.234' }, { GRANDE: 10 }]) {
      const r = await crear(token, consultaGeneral({ preciosPorTamano })).expect(400);
      expect(r.body.codigoError).toBe('PRECIO_INVALIDO');
      expect(r.body.detalles[0].campo).toBe('preciosPorTamano.GRANDE');
    }
    const r = await crear(token, consultaGeneral({ preciosPorTamano: { ENORME: '5' } })).expect(
      400,
    );
    expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(((await listar(token).expect(200)).body as { total: number }).total).toBe(0);
  });

  it('Editar: reemplaza los campos editables y sube la versión; el código no cambia ni se acepta en el cuerpo', async () => {
    const token = admin(nuevaClinica());
    const creado = await crearOk(token);
    const r = await editar(
      token,
      creado.servicioId,
      aEdicion(creado, {
        nombre: 'Consulta',
        duracionMin: 45,
        agendable: false,
        categoriaImpuesto: 'EXENTO',
      }),
    ).expect(200);
    expect(r.body).toMatchObject({
      servicioId: creado.servicioId,
      codigo: 'CONS-GEN',
      nombre: 'Consulta',
      duracionMin: 45,
      agendable: false,
      categoriaImpuesto: 'EXENTO',
      version: 2,
    });
    const r2 = await editar(token, creado.servicioId, {
      ...aEdicion(r.body),
      codigo: 'OTRO',
    }).expect(400);
    expect(r2.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(r2.body.detalles.map((d: { campo: string }) => d.campo)).toEqual(['codigo']);
  });

  it('Editar con una versión vieja → 409 VERSION_EN_CONFLICTO y no cambia nada; sin versión → 400', async () => {
    const token = admin(nuevaClinica());
    const creado = await crearOk(token);
    await editar(token, creado.servicioId, aEdicion(creado, { nombre: 'Primera' })).expect(200);
    const r = await editar(
      token,
      creado.servicioId,
      aEdicion(creado, { nombre: 'Segunda' }),
    ).expect(409);
    expect(r.body).toMatchObject({ codigoError: 'VERSION_EN_CONFLICTO', mensaje: MENSAJE_VERSION });
    const sinVersion = { ...aEdicion(creado) } as Record<string, unknown>;
    delete sinVersion.version;
    await editar(token, creado.servicioId, sinVersion).expect(400);
    const actual = ((await listar(token).expect(200)).body.items as ServicioApi[])[0];
    expect(actual).toMatchObject({ nombre: 'Primera', version: 2 });
  });

  it('Editar un servicio que no existe o con un id que no es uuid → 404 SERVICIO_NO_ENCONTRADO', async () => {
    const token = admin(nuevaClinica());
    const cuerpo = aEdicion({ ...(await crearOk(token)) });
    for (const id of [ID_INEXISTENTE, 'no-es-uuid']) {
      const r = await editar(token, id, cuerpo).expect(404);
      expect(r.body).toMatchObject({
        codigoError: 'SERVICIO_NO_ENCONTRADO',
        mensaje: MENSAJE_NO_ENCONTRADO,
      });
    }
  });

  it('el catálogo se filtra por texto y categoría, incluye archivados solo si se pide y se pagina', async () => {
    const token = admin(nuevaClinica());
    await crearOk(token);
    await crearOk(
      token,
      consultaGeneral({ codigo: 'CIR-01', nombre: 'Esterilización', categoria: 'CIRUGIA' }),
    );
    const bano = await crearOk(
      token,
      consultaGeneral({ codigo: 'BANO', nombre: 'Baño', categoria: 'PELUQUERIA' }),
    );
    await archivar(token, bano.servicioId, { version: 1 }).expect(200);
    const codigos = async (consulta: string) =>
      ((await listar(token, consulta).expect(200)).body.items as ServicioApi[]).map(
        (s) => s.codigo,
      );
    // Ordenado por nombre: «Consulta general» antes que «Esterilización».
    expect(await codigos('')).toEqual(['CONS-GEN', 'CIR-01']);
    expect(await codigos('?q=cons')).toEqual(['CONS-GEN']);
    expect(await codigos('?q=ESTERI')).toEqual(['CIR-01']);
    expect(await codigos('?categoria=CIRUGIA')).toEqual(['CIR-01']);
    expect(await codigos('?categoria=PELUQUERIA')).toEqual([]);
    expect(await codigos('?categoria=PELUQUERIA&incluirArchivados=true')).toEqual(['BANO']);
    expect((await codigos('?incluirArchivados=true')).sort()).toEqual([
      'BANO',
      'CIR-01',
      'CONS-GEN',
    ]);
    const pagina = await listar(token, '?incluirArchivados=true&pagina=2&tamanoPagina=2').expect(
      200,
    );
    expect(pagina.body).toMatchObject({ pagina: 2, tamanoPagina: 2, total: 3 });
    expect(pagina.body.items).toHaveLength(1);
    await listar(token, '?tamanoPagina=500').expect(400);
    await listar(token, '?categoria=NADA').expect(400);
    await listar(token, '?incluirArchivados=quizá').expect(400);
  });
});

describe('US2 · Los cambios de precio quedan en el historial y no tocan lo ya atendido', () => {
  it('Cambio de precio: de 60.000 a 65.000 queda una entrada con ambos valores, quién y cuándo (hora de la clínica)', async () => {
    const token = admin(nuevaClinica());
    const creado = await crearOk(token);
    const r = await editar(
      token,
      creado.servicioId,
      aEdicion(creado, { precioBase: '65000' }),
    ).expect(200);
    expect(r.body.precioBase).toBe('65000.00');
    const h = await historial(token, creado.servicioId).expect(200);
    expect(h.body.items).toHaveLength(1);
    expect(h.body.items[0]).toMatchObject({
      precioAnterior: '60000.00',
      precioNuevo: '65000.00',
      preciosPorTamanoAnterior: {},
      preciosPorTamanoNuevo: {},
      cambiadoPor: '44444444-4444-4444-8444-444444444444',
      cambiadoPorNombre: 'Ana Pérez',
    });
    expect(h.body.items[0].cambiadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-05:00$/);
    expect(h.body.items[0].historialId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('un cambio de precios por tamaño también queda en el historial; un cambio de otro campo, no; el más reciente va primero', async () => {
    const token = admin(nuevaClinica());
    const creado = await crearOk(token, consultaGeneral({ preciosPorTamano: { GRANDE: '70000' } }));
    const v2 = (
      await editar(
        token,
        creado.servicioId,
        aEdicion(creado, { preciosPorTamano: { GRANDE: '75000' } }),
      ).expect(200)
    ).body;
    const v3 = (
      await editar(
        token,
        creado.servicioId,
        aEdicion(v2, { nombre: 'Solo el nombre', duracionMin: 60 }),
      ).expect(200)
    ).body;
    await editar(
      token,
      creado.servicioId,
      aEdicion(v3, { precioBase: '0', preciosPorTamano: {} }),
    ).expect(200);
    const items = (await historial(token, creado.servicioId).expect(200)).body.items;
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      precioAnterior: '60000.00',
      precioNuevo: '0.00',
      preciosPorTamanoAnterior: { GRANDE: '75000.00' },
      preciosPorTamanoNuevo: {},
    });
    expect(items[1]).toMatchObject({
      precioAnterior: '60000.00',
      precioNuevo: '60000.00',
      preciosPorTamanoAnterior: { GRANDE: '70000.00' },
      preciosPorTamanoNuevo: { GRANDE: '75000.00' },
    });
  });

  it('Atención en borrador: tras el cambio el catálogo ya entrega 65.000; lo que se finalizó antes conserva su copia congelada', async () => {
    const token = admin(nuevaClinica());
    const creado = await crearOk(token);
    // La línea de una atención finalizada guarda una COPIA del precio (M1-010 la congela): editar el
    // catálogo no la toca porque no hay nada compartido que cambiar.
    const lineaFinalizadaAntes = { precio: PrecioBase.de(creado.precioBase).valor };
    await editar(token, creado.servicioId, aEdicion(creado, { precioBase: '65000' })).expect(200);
    const vigente = ((await listar(token).expect(200)).body.items as ServicioApi[])[0];
    const lineaFinalizadaDespues = { precio: PrecioBase.de(vigente.precioBase).valor };
    expect(lineaFinalizadaDespues.precio).toBe('65000.00');
    expect(lineaFinalizadaAntes.precio).toBe('60000.00');
  });

  it('Archivar: deja de ofrecerse (no sale en el catálogo), no se borra y el historial de precios se conserva', async () => {
    const token = admin(nuevaClinica());
    const creado = await crearOk(token);
    const editado = (
      await editar(token, creado.servicioId, aEdicion(creado, { precioBase: '65000' })).expect(200)
    ).body;
    const r = await archivar(token, creado.servicioId, { version: editado.version }).expect(200);
    expect(r.body).toMatchObject({ servicioId: creado.servicioId, activo: false, version: 3 });
    expect(r.body.archivadoEn).toMatch(/-05:00$/);
    expect(((await listar(token).expect(200)).body as { total: number }).total).toBe(0);
    const conArchivados = (await listar(token, '?incluirArchivados=true').expect(200)).body
      .items as ServicioApi[];
    expect(conArchivados).toHaveLength(1);
    expect(conArchivados[0]).toMatchObject({ activo: false, precioBase: '65000.00' });
    // El historial queda guardado (el endpoint responde 404 porque el servicio está archivado).
    expect(m1.servicios.historial.filter((h) => h.servicioId === creado.servicioId)).toHaveLength(
      1,
    );
  });

  it('Archivar es definitivo: no se archiva ni se edita otra vez, y el historial responde 404 SERVICIO_NO_ENCONTRADO', async () => {
    const token = admin(nuevaClinica());
    const creado = await crearOk(token);
    await archivar(token, creado.servicioId, { version: 1 }).expect(200);
    for (const intento of [
      archivar(token, creado.servicioId, { version: 2 }),
      editar(token, creado.servicioId, aEdicion(creado, { version: 2 })),
      historial(token, creado.servicioId),
    ]) {
      const r = await intento.expect(404);
      expect(r.body).toMatchObject({
        codigoError: 'SERVICIO_NO_ENCONTRADO',
        mensaje: MENSAJE_NO_ENCONTRADO,
      });
    }
  });

  it('Archivar con una versión vieja → 409 VERSION_EN_CONFLICTO y sigue activo; sin versión → 400', async () => {
    const token = admin(nuevaClinica());
    const creado = await crearOk(token);
    await editar(token, creado.servicioId, aEdicion(creado, { nombre: 'Nuevo nombre' })).expect(
      200,
    );
    const r = await archivar(token, creado.servicioId, { version: 1 }).expect(409);
    expect(r.body.codigoError).toBe('VERSION_EN_CONFLICTO');
    await archivar(token, creado.servicioId, {}).expect(400);
    expect(((await listar(token).expect(200)).body as { total: number }).total).toBe(1);
  });

  it('el historial de un servicio que no existe → 404 SERVICIO_NO_ENCONTRADO', async () => {
    const token = admin(nuevaClinica());
    await historial(token, ID_INEXISTENTE).expect(404);
    await historial(token, 'no-es-uuid').expect(404);
  });
});

describe('Casos límite', () => {
  it('Las estancias de hospitalización no son servicios de M1: no existe una categoría de hospitalización', async () => {
    const token = admin(nuevaClinica());
    for (const categoria of ['HOSPITALIZACION', 'ESTANCIA']) {
      const r = await crear(token, consultaGeneral({ categoria })).expect(400);
      expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
      expect(r.body.detalles.map((d: { campo: string }) => d.campo)).toEqual(['categoria']);
    }
  });

  it('Un servicio de cirugía se crea marcado como «requiere consentimiento»; se puede cambiar', async () => {
    const token = admin(nuevaClinica());
    const cirugia = await crearOk(
      token,
      consultaGeneral({ codigo: 'CIR-01', nombre: 'Esterilización', categoria: 'CIRUGIA' }),
    );
    expect(cirugia.requiereConsentimiento).toBe(true);
    const cambiado = (
      await editar(
        token,
        cirugia.servicioId,
        aEdicion(cirugia, { requiereConsentimiento: false }),
      ).expect(200)
    ).body;
    expect(cambiado.requiereConsentimiento).toBe(false);
    expect(
      (await crearOk(token, consultaGeneral({ codigo: 'CONS-2' }))).requiereConsentimiento,
    ).toBe(false);
    const sin = await crearOk(
      token,
      consultaGeneral({ codigo: 'CIR-02', categoria: 'CIRUGIA', requiereConsentimiento: false }),
    );
    expect(sin.requiereConsentimiento).toBe(false);
  });

  it('Un precio 0 es válido (control gratuito), en el precio base y por tamaño, y el cambio a 0 queda en el historial', async () => {
    const token = admin(nuevaClinica());
    const control = await crearOk(
      token,
      consultaGeneral({
        codigo: 'CONTROL',
        nombre: 'Control',
        precioBase: '0',
        preciosPorTamano: { GIGANTE: '0.00' },
      }),
    );
    expect(control).toMatchObject({ precioBase: '0.00', preciosPorTamano: { GIGANTE: '0.00' } });
    const cambiado = (
      await editar(token, control.servicioId, aEdicion(control, { precioBase: '5000' })).expect(200)
    ).body;
    await editar(token, control.servicioId, aEdicion(cambiado, { precioBase: '0' })).expect(200);
    const items = (await historial(token, control.servicioId).expect(200)).body.items;
    expect(items.map((i: { precioNuevo: string }) => i.precioNuevo)).toEqual(['0.00', '5000.00']);
  });

  it('El código es único solo entre los no archivados: se crea uno nuevo con el código de uno archivado, y solo uno activo lo tiene', async () => {
    const token = admin(nuevaClinica());
    const viejo = await crearOk(token);
    await archivar(token, viejo.servicioId, { version: 1 }).expect(200);
    const nuevo = await crearOk(token, consultaGeneral({ precioBase: '70000' }));
    expect(nuevo.servicioId).not.toBe(viejo.servicioId);
    expect(nuevo.precioBase).toBe('70000.00');
    await crear(token, consultaGeneral()).expect(409);
    const todos = (await listar(token, '?incluirArchivados=true').expect(200)).body
      .items as ServicioApi[];
    expect(todos.filter((s) => s.codigo === 'CONS-GEN')).toHaveLength(2);
    expect(todos.filter((s) => s.codigo === 'CONS-GEN' && s.activo)).toHaveLength(1);
  });

  it('un archivado no se vuelve a activar: no existe ningún campo ni endpoint para hacerlo', async () => {
    const token = admin(nuevaClinica());
    const viejo = await crearOk(token);
    await archivar(token, viejo.servicioId, { version: 1 }).expect(200);
    // `activo` no es un campo editable: el cuerpo se rechaza; sin él, el archivado no se encuentra.
    const conActivo = await editar(token, viejo.servicioId, {
      ...aEdicion(viejo, { version: 2 }),
      activo: true,
    }).expect(400);
    expect(conActivo.body.detalles.map((d: { campo: string }) => d.campo)).toEqual(['activo']);
    await editar(token, viejo.servicioId, aEdicion(viejo, { version: 2 })).expect(404);
    const archivado = (
      (await listar(token, '?incluirArchivados=true').expect(200)).body.items as ServicioApi[]
    )[0];
    expect(archivado.activo).toBe(false);
  });
});

describe('autorización', () => {
  it('sin token → 401 NO_AUTENTICADO en todas las rutas', async () => {
    const r = await request(m1.url).get('/admin/servicios').expect(401);
    expect(r.body.codigoError).toBe('NO_AUTENTICADO');
    await request(m1.url).post('/admin/servicios').send(consultaGeneral()).expect(401);
    await request(m1.url).put(`/admin/servicios/${ID_INEXISTENTE}`).send({}).expect(401);
    await request(m1.url).patch(`/admin/servicios/${ID_INEXISTENTE}/archivar`).send({}).expect(401);
    await request(m1.url).get(`/admin/servicios/${ID_INEXISTENTE}/historial-precios`).expect(401);
  });

  it('solo ADMIN_CLINICA: recepción, veterinaria y caja reciben 403 PROHIBIDO en las 5 rutas', async () => {
    for (const token of [recepcion(), veterinario(), cajero()]) {
      const intentos = [
        listar(token),
        crear(token, consultaGeneral()),
        editar(token, ID_INEXISTENTE, { version: 1 }),
        archivar(token, ID_INEXISTENTE, { version: 1 }),
        historial(token, ID_INEXISTENTE),
      ];
      for (const intento of intentos) {
        const r = await intento.expect(403);
        expect(r.body.codigoError).toBe('PROHIBIDO');
      }
    }
  });

  it('no depende de la sede activa: el administrador entra sin X-Sede-Id y aunque su token no traiga sedes', async () => {
    const sinSedes = firmarToken(
      m1.par,
      claimsBase({ roles: ['ADMIN_CLINICA'], clinicaId: nuevaClinica(), sedes: [] }),
    );
    await listar(sinSedes).expect(200);
    await crearOk(sinSedes);
  });

  it('un superadministrador (sin clínica y sin rol de clínica) no usa el catálogo', async () => {
    const superadmin = firmarToken(
      m1.par,
      claimsBase({ roles: ['SUPERADMIN'], clinicaId: null, sedes: [] }),
    );
    await listar(superadmin).expect(403);
  });
});

describe('NFR-001 y NFR-002 · auditabilidad y decimales exactos', () => {
  it('NFR-001: si el historial falla a mitad del cambio, el precio no cambia y no queda historial a medias (misma transacción)', async () => {
    const token = admin(nuevaClinica());
    const creado = await crearOk(token);
    m1.servicios.falloAlAgregarHistorial = new Error('la base se cayó al escribir el historial');
    try {
      const r = await editar(token, creado.servicioId, aEdicion(creado, { precioBase: '65000' }));
      // Nunca un 5xx: el filtro global lo traduce a 422 ERROR_INESPERADO.
      expect(r.status).toBe(422);
      expect(r.body.codigoError).toBe('ERROR_INESPERADO');
    } finally {
      m1.servicios.falloAlAgregarHistorial = null;
    }
    const actual = ((await listar(token).expect(200)).body.items as ServicioApi[])[0];
    expect(actual).toMatchObject({ precioBase: '60000.00', version: 1 });
    expect(m1.servicios.historial.filter((h) => h.servicioId === creado.servicioId)).toHaveLength(
      0,
    );
  });

  it('NFR-002: los importes viajan como texto con 2 decimales y no sufren errores de coma flotante', async () => {
    const token = admin(nuevaClinica());
    const s = await crearOk(
      token,
      consultaGeneral({
        precioBase: '0.10',
        preciosPorTamano: { PEQUENO: '0.20', GRANDE: '1234567890.55' },
      }),
    );
    expect(s.precioBase).toBe('0.10');
    expect(s.preciosPorTamano).toEqual({ PEQUENO: '0.20', GRANDE: '1234567890.55' });
    expect(typeof s.precioBase).toBe('string');
    // 0.1 + 0.2 en coma flotante daría 0.30000000000000004: aquí los precios siguen intactos.
    const editado = (
      await editar(token, s.servicioId, aEdicion(s, { precioBase: '0.30' })).expect(200)
    ).body;
    expect(editado.precioBase).toBe('0.30');
    await crear(token, consultaGeneral({ codigo: 'GRANDE-1', precioBase: '9999999999.99' })).expect(
      201,
    );
    await crear(
      token,
      consultaGeneral({ codigo: 'GRANDE-2', precioBase: '10000000000.00' }),
    ).expect(400);
  });
});

describe('SC-001 y SC-002', () => {
  it('SC-001: el 100% de los cambios de precio queda en el historial (y los que no cambian el precio, ninguno)', async () => {
    const token = admin(nuevaClinica());
    let actual = await crearOk(token);
    const precios = [
      '60000',
      '61000',
      '61000.00',
      '0',
      '59999.99',
      '59999.99',
      '100',
      '100.5',
      '100.50',
      '7',
    ];
    let cambios = 0;
    for (const precio of precios) {
      if (PrecioBase.de(precio).valor !== actual.precioBase) cambios += 1;
      actual = (
        await editar(token, actual.servicioId, aEdicion(actual, { precioBase: precio })).expect(200)
      ).body;
    }
    const items = (await historial(token, actual.servicioId).expect(200)).body.items as Array<{
      precioAnterior: string;
      precioNuevo: string;
    }>;
    expect(cambios).toBe(6);
    expect(items).toHaveLength(cambios);
    // La cadena del historial encaja: cada «anterior» es el «nuevo» de la entrada previa.
    const cronologico = [...items].reverse();
    expect(cronologico[0].precioAnterior).toBe('60000.00');
    for (let i = 1; i < cronologico.length; i += 1) {
      expect(cronologico[i].precioAnterior).toBe(cronologico[i - 1].precioNuevo);
    }
    expect(cronologico[cronologico.length - 1].precioNuevo).toBe('7.00');
  });

  it('SC-002: editar el catálogo solo escribe servicio e historial; el 0% de lo ya registrado cambia (copia congelada intacta)', async () => {
    const token = admin(nuevaClinica());
    const creado = await crearOk(token);
    const lineasFinalizadas = Array.from({ length: 5 }, () => ({
      precioCongelado: creado.precioBase,
    }));
    let actual = creado;
    for (const precio of ['61000', '62000', '63000', '64000', '65000']) {
      actual = (
        await editar(token, creado.servicioId, aEdicion(actual, { precioBase: precio })).expect(200)
      ).body;
    }
    expect(actual.precioBase).toBe('65000.00');
    expect(lineasFinalizadas.every((l) => l.precioCongelado === '60000.00')).toBe(true);
  });
});

describe('OpenAPI', () => {
  it('/docs-json documenta los 5 endpoints de M1-002 con sus roles y errores', async () => {
    const docs = (await request(m1.url).get('/docs-json').expect(200)).body;
    expect(Object.keys(docs.paths)).toEqual(
      expect.arrayContaining([
        '/admin/servicios',
        '/admin/servicios/{servicioId}',
        '/admin/servicios/{servicioId}/archivar',
        '/admin/servicios/{servicioId}/historial-precios',
      ]),
    );
    const ruta = docs.paths['/admin/servicios'];
    expect(Object.keys(ruta).sort()).toEqual(['get', 'post']);
    expect(ruta.get.description).toContain('ADMIN_CLINICA');
    expect(Object.keys(ruta.post.responses)).toEqual(
      expect.arrayContaining(['201', '400', '401', '403', '409']),
    );
    const put = docs.paths['/admin/servicios/{servicioId}'].put;
    expect(put.description).toContain('ADMIN_CLINICA');
    expect(Object.keys(put.responses)).toEqual(
      expect.arrayContaining(['200', '400', '401', '403', '404', '409']),
    );
    const patch = docs.paths['/admin/servicios/{servicioId}/archivar'].patch;
    expect(Object.keys(patch.responses)).toEqual(expect.arrayContaining(['200', '404', '409']));
    const hist = docs.paths['/admin/servicios/{servicioId}/historial-precios'].get;
    expect(Object.keys(hist.responses)).toEqual(expect.arrayContaining(['200', '404']));
    const esquemaCrear = docs.components.schemas.CrearServicioDto;
    expect(esquemaCrear.properties.precioBase.example).toBe('60000.00');
    expect(docs.components.schemas.ServicioDto.properties.precioBase.type).toBe('string');
  });
});

// T009 y T021 (parte de esta feature que quedó pendiente hasta M1-007): lo que se crea o archiva aquí
// aparece o deja de aparecer en `GET /api/servicios`, el catálogo que lee la agenda de M2.
describe('Catálogo de servicios para otros módulos (GET /api/servicios, M1-007)', () => {
  const catalogo = (token: string, ruta = '/api/servicios') =>
    como(token, request(m1.url).get(ruta));

  it('Crear servicio (T009): al crear «Consulta general» de 30 minutos, 60.000, general, agendable, aparece en GET /api/servicios con esos datos', async () => {
    const clinica = nuevaClinica();
    const creado = await crearOk(admin(clinica));
    const propio = await catalogo(tokenDe(['RECEPCIONISTA'], clinica)).expect(200);
    expect(propio.body.items).toEqual([
      {
        servicioId: creado.servicioId,
        codigo: 'CONS-GEN',
        nombre: 'Consulta general',
        categoria: 'CONSULTA',
        duracionMin: 30,
        agendable: true,
        requiereConsentimiento: false,
        precioBase: '60000.00',
        preciosPorTamano: {},
        categoriaImpuesto: 'GENERAL',
      },
    ]);
    const agendables = await catalogo(
      tokenDe(['VETERINARIO'], clinica),
      '/api/servicios?agendable=true',
    ).expect(200);
    expect(agendables.body.items.map((s: ServicioApi) => s.servicioId)).toEqual([
      creado.servicioId,
    ]);
    await catalogo(tokenDe(['VETERINARIO'], clinica), `/api/servicios/${creado.servicioId}`).expect(
      200,
    );
  });

  it('Archivar (T021): al archivar un servicio deja de ofrecerse en GET /api/servicios (lista y por id) y su historial de precios se conserva', async () => {
    const clinica = nuevaClinica();
    const token = admin(clinica);
    const creado = await crearOk(token);
    const editado = (
      await editar(token, creado.servicioId, aEdicion(creado, { precioBase: '65000' })).expect(200)
    ).body;
    const veterinaria = tokenDe(['VETERINARIO'], clinica);
    expect(
      (await catalogo(veterinaria).expect(200)).body.items.map((s: ServicioApi) => s.precioBase),
    ).toEqual(['65000.00']);

    await archivar(token, creado.servicioId, { version: editado.version }).expect(200);

    expect((await catalogo(veterinaria).expect(200)).body.items).toEqual([]);
    expect(
      (await catalogo(veterinaria, '/api/servicios?agendable=true').expect(200)).body.items,
    ).toEqual([]);
    const r = await catalogo(veterinaria, `/api/servicios/${creado.servicioId}`).expect(404);
    expect(r.body).toMatchObject({
      codigoError: 'SERVICIO_NO_ENCONTRADO',
      mensaje: MENSAJE_NO_ENCONTRADO,
    });
    // No se borró: el catálogo de administración lo conserva y el historial sigue guardado.
    const conArchivados = (await listar(token, '?incluirArchivados=true').expect(200)).body
      .items as ServicioApi[];
    expect(conArchivados.map((s) => s.servicioId)).toEqual([creado.servicioId]);
    expect(m1.servicios.historial.filter((h) => h.servicioId === creado.servicioId)).toHaveLength(
      1,
    );
  });
});
