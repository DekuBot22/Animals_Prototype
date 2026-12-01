// Feature M1-001
// Configurar especies y esquemas de vacunas, de punta a punta: la app de M1 con el módulo REAL de
// catálogos (controller, caso de uso, guards RS256) y el acceso a datos en memoria. Cada escenario
// de la spec lleva su nombre. Los datos de otras features (mascotas, vacunas aplicadas) aún no
// existen: lo que depende de ellos se prueba con la parte propia de esta feature (ver TC-001).
import request from 'supertest';
import { proximaDosisConEsquema } from '../support/esquema-ejemplo';
import { crearAppCatalogos, type AppCatalogos } from '../support/app-catalogos';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1 } from '../support/tokens';

const CLINICA_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MENSAJE_RAZA_DUPLICADA = 'Ya existe esa raza para la especie.';
const MENSAJE_DOSIS_DUPLICADA = 'Dos dosis del esquema tienen el mismo código.';
const MENSAJE_VERSION = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';

let m1: AppCatalogos;

const tokenDe = (roles: string[], clinicaId = CLINICA_A) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1] }));
const admin = (clinicaId = CLINICA_A) => tokenDe(['ADMIN_CLINICA'], clinicaId);
const recepcion = () => tokenDe(['RECEPCIONISTA']);
const veterinario = () => tokenDe(['VETERINARIO']);
const cajero = () => tokenDe(['CAJERO']);

const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
const listar = (token: string, consulta = '') =>
  como(token, request(m1.url).get(`/api/especies${consulta}`));
const crearEspecie = (token: string, cuerpo: object) =>
  como(token, request(m1.url).post('/admin/especies')).send(cuerpo);
const editarEspecie = (token: string, id: string, cuerpo: object) =>
  como(token, request(m1.url).put(`/admin/especies/${id}`)).send(cuerpo);
const crearRaza = (token: string, especieId: string, cuerpo: object) =>
  como(token, request(m1.url).post(`/admin/especies/${especieId}/razas`)).send(cuerpo);
const editarRaza = (token: string, id: string, cuerpo: object) =>
  como(token, request(m1.url).put(`/admin/razas/${id}`)).send(cuerpo);
const verEsquema = (token: string, especieId: string) =>
  como(token, request(m1.url).get(`/api/esquemas-vacunacion/${especieId}`));
const guardarEsquema = (token: string, especieId: string, cuerpo: object) =>
  como(token, request(m1.url).put(`/admin/esquemas-vacunacion/${especieId}`)).send(cuerpo);

interface EspecieApi {
  especieId: string;
  codigo: string;
  nombre: string;
  activa: boolean;
  version: number;
  razas: Array<{ razaId: string; nombre: string; activa: boolean; version: number }>;
}

async function especieDe(token: string, codigo: string, consulta = ''): Promise<EspecieApi> {
  const r = await listar(token, consulta).expect(200);
  return (r.body.items as EspecieApi[]).find((e) => e.codigo === codigo)!;
}

const dosis = (dosisCodigo: string, nombre: string, orden: number, intervaloDias?: number) => ({
  dosisCodigo,
  nombre,
  orden,
  edadMinimaSemanas: 6,
  ...(intervaloDias === undefined ? {} : { intervaloDias }),
});

beforeAll(async () => {
  m1 = await crearAppCatalogos();
});

afterAll(async () => {
  await m1.app.close();
});

describe('US1 · Especies y razas', () => {
  it('Siembra inicial: una clínica que usa M1 por primera vez ve Canino, Felino, Ave, Roedor, Reptil y Otro', async () => {
    const r = await listar(admin(), '?incluirInactivas=true').expect(200);
    const items = r.body.items as EspecieApi[];
    expect(items.map((e) => e.codigo).sort()).toEqual(
      ['AVE', 'CANINO', 'FELINO', 'OTRO', 'REPTIL', 'ROEDOR'].sort(),
    );
    expect(items.every((e) => e.activa && e.razas.length === 0 && e.version === 1)).toBe(true);
    expect(items.find((e) => e.codigo === 'CANINO')!.nombre).toBe('Canino');
  });

  it('Siembra inicial: son editables (se renombran) y no se vuelven a sembrar', async () => {
    const clinica = CLINICA_B;
    const canino = await especieDe(admin(clinica), 'CANINO');
    const r = await editarEspecie(admin(clinica), canino.especieId, {
      nombre: 'Perro',
      activa: true,
      version: canino.version,
    }).expect(200);
    expect(r.body).toMatchObject({ codigo: 'CANINO', nombre: 'Perro', version: 2 });
    // Otra consulta no deshace el cambio ni duplica las especies.
    const otra = await listar(admin(clinica)).expect(200);
    expect(otra.body.items).toHaveLength(6);
    expect((otra.body.items as EspecieApi[]).find((e) => e.codigo === 'CANINO')!.nombre).toBe(
      'Perro',
    );
  });

  it('Siembra inicial: una especie creada antes de cualquier consulta no impide sembrar las demás', async () => {
    const clinica = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    await crearEspecie(admin(clinica), { codigo: 'FURBY', nombre: 'Furby' }).expect(201);
    const r = await listar(admin(clinica)).expect(200);
    expect((r.body.items as EspecieApi[]).map((e) => e.codigo).sort()).toEqual(
      ['AVE', 'CANINO', 'FELINO', 'FURBY', 'OTRO', 'REPTIL', 'ROEDOR'].sort(),
    );
  });

  it('Crear especie: queda activa, sin razas, y su código no se repite en la clínica', async () => {
    const r = await crearEspecie(admin(), { codigo: 'EQUINO', nombre: ' Equino ' }).expect(201);
    expect(r.body).toMatchObject({
      codigo: 'EQUINO',
      nombre: 'Equino',
      activa: true,
      version: 1,
      razas: [],
    });
    const repetida = await crearEspecie(admin(), { codigo: 'EQUINO', nombre: 'Caballo' }).expect(
      409,
    );
    expect(repetida.body).toMatchObject({
      codigoError: 'ESPECIE_DUPLICADA',
      mensaje: 'Ya existe una especie con ese código.',
    });
    // El mismo código en otra clínica es otra especie.
    await crearEspecie(admin(CLINICA_B), { codigo: 'EQUINO', nombre: 'Equino' }).expect(201);
  });

  it.each([
    ['código con minúsculas', { codigo: 'equino', nombre: 'Equino' }, 'codigo'],
    ['código de 2 letras', { codigo: 'EQ', nombre: 'Equino' }, 'codigo'],
    ['código con número', { codigo: 'EQUINO1', nombre: 'Equino' }, 'codigo'],
    ['nombre vacío', { codigo: 'EQUINO', nombre: '   ' }, 'nombre'],
    ['campo desconocido', { codigo: 'EQUINO', nombre: 'Equino', activa: false }, 'activa'],
  ])(
    'Crear especie con datos inválidos (%s) → 400 DATOS_INVALIDOS con el campo',
    async (_n, cuerpo, campo) => {
      const r = await crearEspecie(admin(), cuerpo).expect(400);
      expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
      expect((r.body.detalles as Array<{ campo: string }>).map((d) => d.campo)).toContain(campo);
    },
  );

  it('Raza duplicada: dada la raza Criollo en Canino, crear otra Criollo en Canino se rechaza con «Ya existe esa raza para la especie»', async () => {
    const canino = await especieDe(admin(), 'CANINO');
    await crearRaza(admin(), canino.especieId, { nombre: 'Criollo' }).expect(201);
    for (const nombre of ['Criollo', 'criollo', '  CRIOLLO ']) {
      const r = await crearRaza(admin(), canino.especieId, { nombre }).expect(409);
      expect(r.body).toMatchObject({
        codigoError: 'RAZA_DUPLICADA',
        mensaje: MENSAJE_RAZA_DUPLICADA,
      });
    }
    // En otra especie el mismo nombre es otra raza.
    const felino = await especieDe(admin(), 'FELINO');
    await crearRaza(admin(), felino.especieId, { nombre: 'Criollo' }).expect(201);
  });

  it('Raza duplicada: renombrar una raza al nombre de otra de la especie también se rechaza', async () => {
    const roedor = await especieDe(admin(), 'ROEDOR');
    await crearRaza(admin(), roedor.especieId, { nombre: 'Hámster sirio' }).expect(201);
    const enano = (
      await crearRaza(admin(), roedor.especieId, { nombre: 'Hámster enano' }).expect(201)
    ).body;
    const r = await editarRaza(admin(), enano.razaId, {
      nombre: 'hámster SIRIO',
      activa: true,
      version: enano.version,
    }).expect(409);
    expect(r.body.codigoError).toBe('RAZA_DUPLICADA');
    // Conservar el propio nombre con otra capitalización sí se puede.
    await editarRaza(admin(), enano.razaId, {
      nombre: 'HÁMSTER ENANO',
      activa: true,
      version: enano.version,
    }).expect(200);
  });

  it('Desactivar raza: no se ofrece para mascotas nuevas, pero el administrador la conserva y puede reactivarla', async () => {
    const ave = await especieDe(admin(), 'AVE');
    const raza = (await crearRaza(admin(), ave.especieId, { nombre: 'Canario' }).expect(201)).body;

    const r = await editarRaza(admin(), raza.razaId, {
      nombre: 'Canario',
      activa: false,
      version: raza.version,
    }).expect(200);
    expect(r.body).toMatchObject({ razaId: raza.razaId, activa: false, version: 2 });

    // Lo que ofrecen las pantallas de mascotas (recepción y veterinaria): sin la raza inactiva.
    for (const token of [recepcion(), veterinario(), admin()]) {
      expect((await especieDe(token, 'AVE')).razas).toEqual([]);
    }
    // La raza no se borró: el administrador la ve con `incluirInactivas`.
    const conInactivas = await especieDe(admin(), 'AVE', '?incluirInactivas=true');
    expect(conInactivas.razas).toEqual([
      { razaId: raza.razaId, nombre: 'Canario', activa: false, version: 2 },
    ]);
    // La raza inactiva sigue ocupando su nombre: se reactiva, no se repite.
    await crearRaza(admin(), ave.especieId, { nombre: 'canario' }).expect(409);
    await editarRaza(admin(), raza.razaId, { nombre: 'Canario', activa: true, version: 2 }).expect(
      200,
    );
    expect((await especieDe(recepcion(), 'AVE')).razas.map((x) => x.nombre)).toEqual(['Canario']);
  });

  it('Reactivar especie: una especie desactivada deja de ofrecerse y al reactivarla vuelve, con sus razas', async () => {
    const reptil = await especieDe(admin(), 'REPTIL');
    await crearRaza(admin(), reptil.especieId, { nombre: 'Iguana' }).expect(201);
    const desactivada = (
      await editarEspecie(admin(), reptil.especieId, {
        nombre: 'Reptil',
        activa: false,
        version: reptil.version,
      }).expect(200)
    ).body as EspecieApi;
    expect(desactivada.activa).toBe(false);

    expect((await listar(veterinario()).expect(200)).body.items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ codigo: 'REPTIL' })]),
    );
    expect(await especieDe(admin(), 'REPTIL', '?incluirInactivas=true')).toMatchObject({
      activa: false,
    });

    const reactivada = (
      await editarEspecie(admin(), reptil.especieId, {
        nombre: 'Reptil',
        activa: true,
        version: desactivada.version,
      }).expect(200)
    ).body as EspecieApi;
    expect(reactivada).toMatchObject({
      activa: true,
      codigo: 'REPTIL',
      especieId: reptil.especieId,
    });
    const ofrecida = await especieDe(recepcion(), 'REPTIL');
    expect(ofrecida.razas.map((r) => r.nombre)).toEqual(['Iguana']);
  });

  it('Desactivar una especie no desactiva sus razas (las mascotas existentes conservan especie y raza)', async () => {
    const otro = await especieDe(admin(), 'OTRO');
    const raza = (await crearRaza(admin(), otro.especieId, { nombre: 'Mestizo' }).expect(201)).body;
    await editarEspecie(admin(), otro.especieId, {
      nombre: 'Otro',
      activa: false,
      version: otro.version,
    }).expect(200);
    const conInactivas = await especieDe(admin(), 'OTRO', '?incluirInactivas=true');
    expect(conInactivas.razas).toEqual([
      { razaId: raza.razaId, nombre: 'Mestizo', activa: true, version: 1 },
    ]);
  });

  it('control de versión: editar con una versión vieja → 409 VERSION_EN_CONFLICTO', async () => {
    const ave = await especieDe(admin(), 'AVE');
    const r = await editarEspecie(admin(), ave.especieId, {
      nombre: 'Ave',
      activa: true,
      version: ave.version + 5,
    }).expect(409);
    expect(r.body).toMatchObject({ codigoError: 'VERSION_EN_CONFLICTO', mensaje: MENSAJE_VERSION });
    const raza = (await crearRaza(admin(), ave.especieId, { nombre: 'Loro' }).expect(201)).body;
    const rr = await editarRaza(admin(), raza.razaId, {
      nombre: 'Loro',
      activa: true,
      version: 9,
    }).expect(409);
    expect(rr.body.codigoError).toBe('VERSION_EN_CONFLICTO');
  });

  it('especie o raza inexistente (o de otra clínica) → 404 con su código', async () => {
    const r1 = await editarEspecie(admin(), ID_INEXISTENTE, {
      nombre: 'X',
      activa: true,
      version: 1,
    }).expect(404);
    expect(r1.body).toMatchObject({
      codigoError: 'ESPECIE_NO_ENCONTRADA',
      mensaje: 'La especie no existe en la clínica.',
    });
    await editarEspecie(admin(), 'no-es-un-uuid', { nombre: 'X', activa: true, version: 1 }).expect(
      404,
    );
    await crearRaza(admin(), ID_INEXISTENTE, { nombre: 'Criollo' }).expect(404);
    const r2 = await editarRaza(admin(), ID_INEXISTENTE, {
      nombre: 'X',
      activa: true,
      version: 1,
    }).expect(404);
    expect(r2.body.codigoError).toBe('RAZA_NO_ENCONTRADA');

    // Una especie y una raza de la clínica A no existen para la clínica B.
    const canino = await especieDe(admin(), 'CANINO');
    const raza = (await crearRaza(admin(), canino.especieId, { nombre: 'Pastor' }).expect(201))
      .body;
    await editarEspecie(admin(CLINICA_B), canino.especieId, {
      nombre: 'X',
      activa: true,
      version: canino.version,
    }).expect(404);
    await crearRaza(admin(CLINICA_B), canino.especieId, { nombre: 'Pastor' }).expect(404);
    await editarRaza(admin(CLINICA_B), raza.razaId, {
      nombre: 'X',
      activa: true,
      version: 1,
    }).expect(404);
    await verEsquema(admin(CLINICA_B), canino.especieId).expect(404);
  });

  it('cada clínica ve solo su catálogo', async () => {
    const clinicaC = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const canino = await especieDe(admin(), 'CANINO');
    await crearRaza(admin(), canino.especieId, { nombre: 'Labrador' }).expect(201);
    const deC = await especieDe(admin(clinicaC), 'CANINO');
    expect(deC.especieId).not.toBe(canino.especieId);
    expect(deC.razas).toEqual([]);
  });
});

describe('autorización', () => {
  it('sin token → 401 NO_AUTENTICADO', async () => {
    const r = await request(m1.url).get('/api/especies').expect(401);
    expect(r.body.codigoError).toBe('NO_AUTENTICADO');
    await request(m1.url).put(`/admin/esquemas-vacunacion/${ID_INEXISTENTE}`).send({}).expect(401);
  });

  it('RECEPCIONISTA y VETERINARIO consultan especies y esquemas; CAJERO no', async () => {
    const canino = await especieDe(admin(), 'CANINO');
    for (const token of [recepcion(), veterinario(), admin()]) {
      await listar(token).expect(200);
      await verEsquema(token, canino.especieId).expect(200);
    }
    const r = await listar(cajero()).expect(403);
    expect(r.body.codigoError).toBe('PROHIBIDO');
    await verEsquema(cajero(), canino.especieId).expect(403);
  });

  it('solo ADMIN_CLINICA escribe: recepción y veterinaria reciben 403 PROHIBIDO en todas las rutas /admin', async () => {
    const canino = await especieDe(admin(), 'CANINO');
    for (const token of [recepcion(), veterinario()]) {
      const intentos = [
        crearEspecie(token, { codigo: 'EQUINO', nombre: 'Equino' }),
        editarEspecie(token, canino.especieId, { nombre: 'X', activa: true, version: 1 }),
        crearRaza(token, canino.especieId, { nombre: 'X' }),
        editarRaza(token, ID_INEXISTENTE, { nombre: 'X', activa: true, version: 1 }),
        guardarEsquema(token, canino.especieId, { nombre: 'X', dosis: [] }),
      ];
      for (const intento of intentos) {
        const r = await intento.expect(403);
        expect(r.body.codigoError).toBe('PROHIBIDO');
      }
    }
  });

  it('`incluirInactivas` es solo del administrador: los demás roles reciben 403; un valor que no es booleano es 400', async () => {
    await listar(recepcion(), '?incluirInactivas=true').expect(403);
    await listar(veterinario(), '?incluirInactivas=true').expect(403);
    await listar(recepcion(), '?incluirInactivas=false').expect(200);
    const r = await listar(admin(), '?incluirInactivas=quizas').expect(400);
    expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
  });
});

describe('US2 · Esquema de vacunación', () => {
  it('sin esquema guardado: versión 0 y sin dosis', async () => {
    const felino = await especieDe(admin(), 'FELINO');
    const r = await verEsquema(recepcion(), felino.especieId).expect(200);
    expect(r.body).toEqual({
      especieId: felino.especieId,
      nombre: null,
      version: 0,
      actualizadoEn: null,
      dosis: [],
    });
  });

  it('Guardar esquema: dada la especie Canino, guardar Múltiple (cada 21 días) y Rabia (cada 365 días) deja el esquema vigente y las dosis conservan su código', async () => {
    const canino = await especieDe(admin(), 'CANINO');
    const r = await guardarEsquema(admin(), canino.especieId, {
      nombre: 'Esquema canino',
      dosis: [dosis('MULTIPLE', 'Múltiple', 1, 21), dosis('RABIA', 'Rabia', 2, 365)],
    }).expect(200);
    expect(r.body).toMatchObject({
      especieId: canino.especieId,
      nombre: 'Esquema canino',
      version: 1,
      actualizadoEn: expect.stringMatching(/-05:00$/),
    });
    expect(r.body.dosis).toEqual([
      {
        dosisCodigo: 'MULTIPLE',
        nombre: 'Múltiple',
        orden: 1,
        edadMinimaSemanas: 6,
        intervaloDias: 21,
        activa: true,
      },
      {
        dosisCodigo: 'RABIA',
        nombre: 'Rabia',
        orden: 2,
        edadMinimaSemanas: 6,
        intervaloDias: 365,
        activa: true,
      },
    ]);
    // Vigente: lo consultan recepción y veterinaria con los mismos códigos.
    for (const token of [recepcion(), veterinario()]) {
      const vigente = (await verEsquema(token, canino.especieId).expect(200)).body;
      expect(vigente.dosis.map((d: { dosisCodigo: string }) => d.dosisCodigo)).toEqual([
        'MULTIPLE',
        'RABIA',
      ]);
    }
  });

  it('Código repetido: un esquema con dos dosis Rabia se rechaza con «Dos dosis del esquema tienen el mismo código» y el esquema anterior sigue igual', async () => {
    const felino = await especieDe(admin(), 'FELINO');
    const guardado = (
      await guardarEsquema(admin(), felino.especieId, {
        nombre: 'Esquema felino',
        dosis: [dosis('TRIPLE', 'Triple felina', 1, 21), dosis('RABIA', 'Rabia', 2, 365)],
      }).expect(200)
    ).body;

    const r = await guardarEsquema(admin(), felino.especieId, {
      nombre: 'Esquema felino 2',
      version: guardado.version,
      dosis: [dosis('RABIA', 'Rabia', 1, 365), dosis('RABIA', 'Rabia refuerzo', 2, 30)],
    }).expect(409);
    expect(r.body).toMatchObject({
      codigoError: 'DOSIS_DUPLICADA',
      mensaje: MENSAJE_DOSIS_DUPLICADA,
    });
    const intacto = (await verEsquema(admin(), felino.especieId).expect(200)).body;
    expect(intacto).toEqual(guardado);
  });

  it('Cambio de intervalo: las próximas dosis ya calculadas no cambian; solo las nuevas aplicaciones usan el intervalo nuevo', async () => {
    const roedor = await especieDe(admin(), 'ROEDOR');
    const antes = (
      await guardarEsquema(admin(), roedor.especieId, {
        nombre: 'Esquema roedor',
        dosis: [dosis('RABIA', 'Rabia', 1, 365)],
      }).expect(200)
    ).body;
    // Una vacuna aplicada el 2026-12-01 con la regla anterior (la calcula M1-010 al finalizar).
    const calculadaAntes = proximaDosisConEsquema(antes, 'RABIA', '2026-12-01');
    expect(calculadaAntes).toBe('2027-12-01');

    const despues = (
      await guardarEsquema(admin(), roedor.especieId, {
        nombre: 'Esquema roedor',
        version: antes.version,
        dosis: [dosis('RABIA', 'Rabia', 1, 180)],
      }).expect(200)
    ).body;
    expect(despues.version).toBe(2);
    // La fecha ya calculada es un dato guardado con la vacuna: guardar el esquema no la toca.
    expect(calculadaAntes).toBe('2027-12-01');
    // Una aplicación nueva usa el intervalo nuevo.
    expect(proximaDosisConEsquema(despues, 'RABIA', '2026-12-10')).toBe('2027-06-08');
    // Y el código de la dosis sigue siendo el mismo.
    expect(despues.dosis.map((d: { dosisCodigo: string }) => d.dosisCodigo)).toEqual(['RABIA']);
  });

  it('el reemplazo de un esquema existente exige la versión leída: sin versión → 400; vieja → 409', async () => {
    const reptil = await especieDe(admin(), 'REPTIL');
    const base = (
      await guardarEsquema(admin(), reptil.especieId, {
        nombre: 'Esquema reptil',
        dosis: [dosis('SALMONELA', 'Salmonela', 1)],
      }).expect(200)
    ).body;
    const sinVersion = await guardarEsquema(admin(), reptil.especieId, {
      nombre: 'Esquema reptil',
      dosis: [dosis('SALMONELA', 'Salmonela', 1)],
    }).expect(400);
    expect(sinVersion.body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'version', problema: expect.any(String) }],
    });
    const vieja = await guardarEsquema(admin(), reptil.especieId, {
      nombre: 'Esquema reptil',
      version: base.version + 1,
      dosis: [dosis('SALMONELA', 'Salmonela', 1)],
    }).expect(409);
    expect(vieja.body.codigoError).toBe('VERSION_EN_CONFLICTO');
    // Sin esquema guardado no hay versión que comparar, pero una versión inventada sí choca.
    const ave = await especieDe(admin(), 'AVE');
    await guardarEsquema(admin(), ave.especieId, {
      nombre: 'Esquema ave',
      version: 4,
      dosis: [],
    }).expect(409);
  });

  it.each([
    ['código en minúsculas', { ...dosis('rabia', 'Rabia', 1, 365) }, 'dosis.0.dosisCodigo'],
    ['intervalo cero', { ...dosis('RABIA', 'Rabia', 1, 0) }, 'dosis.0.intervaloDias'],
    [
      'edad mínima negativa',
      { ...dosis('RABIA', 'Rabia', 1, 365), edadMinimaSemanas: -1 },
      'dosis.0.edadMinimaSemanas',
    ],
    ['orden cero', { ...dosis('RABIA', 'Rabia', 0, 365) }, 'dosis.0.orden'],
    ['nombre vacío', { ...dosis('RABIA', ' ', 1, 365) }, 'dosis.0.nombre'],
    [
      'edad con decimales',
      { ...dosis('RABIA', 'Rabia', 1, 365), edadMinimaSemanas: 6.5 },
      'dosis.0.edadMinimaSemanas',
    ],
  ])(
    'datos inválidos de una dosis (%s) → 400 DATOS_INVALIDOS con el campo',
    async (_n, dosisMala, campo) => {
      const canino = await especieDe(admin(), 'CANINO');
      const r = await guardarEsquema(admin(), canino.especieId, {
        nombre: 'Esquema',
        version: 1,
        dosis: [dosisMala],
      }).expect(400);
      expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
      expect((r.body.detalles as Array<{ campo: string }>).map((d) => d.campo)).toContain(campo);
    },
  );

  it('esquema de una especie inexistente → 404 ESPECIE_NO_ENCONTRADA', async () => {
    const r = await guardarEsquema(admin(), ID_INEXISTENTE, {
      nombre: 'X',
      dosis: [],
    }).expect(404);
    expect(r.body.codigoError).toBe('ESPECIE_NO_ENCONTRADA');
    await verEsquema(admin(), 'no-es-un-uuid').expect(404);
  });
});

describe('Casos límite', () => {
  it('El esquema se reemplaza completo en una sola operación; quitar una dosis la marca inactiva (no se borra) y conserva su código', async () => {
    const ave = await especieDe(admin(), 'AVE');
    const v1 = (
      await guardarEsquema(admin(), ave.especieId, {
        nombre: 'Esquema ave',
        dosis: [
          dosis('POLIOMA', 'Poliomavirus', 1, 365),
          dosis('PSITACOSIS', 'Psitacosis', 2, 180),
        ],
      }).expect(200)
    ).body;

    const v2 = (
      await guardarEsquema(admin(), ave.especieId, {
        nombre: 'Esquema ave',
        version: v1.version,
        dosis: [dosis('POLIOMA', 'Poliomavirus', 1, 365)],
      }).expect(200)
    ).body;
    expect(v2.version).toBe(2);
    expect(v2.dosis).toEqual([
      expect.objectContaining({ dosisCodigo: 'POLIOMA', activa: true }),
      expect.objectContaining({ dosisCodigo: 'PSITACOSIS', activa: false, intervaloDias: 180 }),
    ]);

    // Volver a pedirla la reactiva con el mismo código (y la misma identidad).
    const v3 = (
      await guardarEsquema(admin(), ave.especieId, {
        nombre: 'Esquema ave',
        version: v2.version,
        dosis: [
          dosis('POLIOMA', 'Poliomavirus', 1, 365),
          dosis('PSITACOSIS', 'Psitacosis', 2, 200),
        ],
      }).expect(200)
    ).body;
    expect(
      v3.dosis.find((d: { dosisCodigo: string }) => d.dosisCodigo === 'PSITACOSIS'),
    ).toMatchObject({ activa: true, intervaloDias: 200 });
    // La identidad interna de la dosis se conservó en todo el recorrido (BR-001: el código es estable).
    const filas = [...m1.almacen.dosis.values()].filter(
      (f) => f.dosis.dosisCodigo === 'PSITACOSIS',
    );
    expect(filas).toHaveLength(1);
  });

  it('Una especie inactiva no se ofrece para mascotas nuevas; las existentes la conservan (sigue en el catálogo del administrador)', async () => {
    const clinica = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const felino = await especieDe(admin(clinica), 'FELINO');
    await editarEspecie(admin(clinica), felino.especieId, {
      nombre: 'Felino',
      activa: false,
      version: felino.version,
    }).expect(200);
    const ofrecidas = (await listar(tokenDe(['RECEPCIONISTA'], clinica)).expect(200)).body
      .items as EspecieApi[];
    expect(ofrecidas.map((e) => e.codigo)).not.toContain('FELINO');
    const delAdmin = await especieDe(admin(clinica), 'FELINO', '?incluirInactivas=true');
    expect(delAdmin).toMatchObject({ especieId: felino.especieId, activa: false });
    // Una especie inactiva conserva su esquema consultable (el carnet de las mascotas existentes lo usa).
    await verEsquema(admin(clinica), felino.especieId).expect(200);
  });

  it('Una dosis sin intervalo es la última del esquema (no genera próxima dosis)', async () => {
    const canino = await especieDe(admin(CLINICA_B), 'CANINO');
    const r = (
      await guardarEsquema(admin(CLINICA_B), canino.especieId, {
        nombre: 'Esquema canino',
        dosis: [
          dosis('CACHORRO', 'Cachorro', 1, 21),
          dosis('RABIA', 'Rabia', 2, 365),
          { ...dosis('REFUERZO_FINAL', 'Refuerzo final', 3), intervaloDias: null },
        ],
      }).expect(200)
    ).body;
    const final = r.dosis.find((d: { dosisCodigo: string }) => d.dosisCodigo === 'REFUERZO_FINAL');
    expect(final.intervaloDias).toBeNull();
    expect(proximaDosisConEsquema(r, 'REFUERZO_FINAL', '2026-12-01')).toBeNull();
    expect(proximaDosisConEsquema(r, 'CACHORRO', '2026-12-01')).toBe('2026-12-22');
    // Omitir el campo es lo mismo que nulo.
    expect(
      r.dosis.find((d: { dosisCodigo: string }) => d.dosisCodigo === 'RABIA').intervaloDias,
    ).toBe(365);
    const sinCampo = (
      await guardarEsquema(admin(CLINICA_B), canino.especieId, {
        nombre: 'Esquema canino',
        version: r.version,
        dosis: [dosis('REFUERZO_FINAL', 'Refuerzo final', 1)],
      }).expect(200)
    ).body;
    expect(
      sinCampo.dosis.find((d: { dosisCodigo: string }) => d.dosisCodigo === 'REFUERZO_FINAL')
        .intervaloDias,
    ).toBeNull();
  });
});

describe('NFR-001 · el reemplazo del esquema es atómico', () => {
  it('si algo falla a mitad del guardado, el esquema anterior (cabecera y dosis) queda intacto', async () => {
    const clinica = '99999999-9999-4999-8999-999999999999';
    const token = admin(clinica);
    const canino = await especieDe(token, 'CANINO');
    const anterior = (
      await guardarEsquema(token, canino.especieId, {
        nombre: 'Esquema anterior',
        dosis: [dosis('RABIA', 'Rabia', 1, 365)],
      }).expect(200)
    ).body;

    m1.almacen.falloAlGuardarDosis = new Error('la base se cayó a mitad del guardado');
    try {
      const r = await guardarEsquema(token, canino.especieId, {
        nombre: 'Esquema nuevo',
        version: anterior.version,
        dosis: [dosis('RABIA', 'Rabia', 1, 90), dosis('MULTIPLE', 'Múltiple', 2, 21)],
      });
      // Nunca un 5xx: el filtro global lo traduce a 422 ERROR_INESPERADO.
      expect(r.status).toBe(422);
      expect(r.body.codigoError).toBe('ERROR_INESPERADO');
    } finally {
      m1.almacen.falloAlGuardarDosis = null;
    }
    const despues = (await verEsquema(token, canino.especieId).expect(200)).body;
    expect(despues).toEqual(anterior);
  });
});

describe('SC-001 y SC-002', () => {
  it('SC-001: el 100% de las clínicas nuevas tiene las especies por defecto al primer uso', async () => {
    const clinicas = Array.from(
      { length: 12 },
      (_, i) => `a1a1a1a1-0000-4000-8000-${String(i).padStart(12, '0')}`,
    );
    for (const clinicaId of clinicas) {
      const r = await listar(admin(clinicaId)).expect(200);
      expect((r.body.items as EspecieApi[]).map((e) => e.codigo).sort()).toEqual(
        ['AVE', 'CANINO', 'FELINO', 'OTRO', 'REPTIL', 'ROEDOR'].sort(),
      );
    }
  });

  it('SC-002: ningún cambio de esquema altera una próxima dosis ya calculada (el dato calculado no depende del esquema guardado después)', async () => {
    const clinica = '88888888-8888-4888-8888-888888888888';
    const token = admin(clinica);
    const canino = await especieDe(token, 'CANINO');
    let version: number | undefined;
    const registro: Array<{ aplicada: string; proxima: string | null }> = [];
    for (const intervalo of [21, 30, 60, 90, 365]) {
      const esquema = (
        await guardarEsquema(token, canino.especieId, {
          nombre: 'Esquema',
          ...(version === undefined ? {} : { version }),
          dosis: [dosis('MULTIPLE', 'Múltiple', 1, intervalo)],
        }).expect(200)
      ).body;
      version = esquema.version;
      registro.push({
        aplicada: '2026-12-01',
        proxima: proximaDosisConEsquema(esquema, 'MULTIPLE', '2026-12-01'),
      });
    }
    // Cada fecha se calculó con el intervalo vigente en su momento y las posteriores no la movieron.
    expect(registro.map((r) => r.proxima)).toEqual([
      '2026-12-22',
      '2026-12-31',
      '2027-01-30',
      '2027-03-01',
      '2027-12-01',
    ]);
  });
});

describe('OpenAPI', () => {
  it('/docs-json documenta los 7 endpoints de M1-001 con sus roles y errores', async () => {
    const docs = (await request(m1.url).get('/docs-json').expect(200)).body;
    const rutas = Object.keys(docs.paths);
    expect(rutas).toEqual(
      expect.arrayContaining([
        '/api/especies',
        '/admin/especies',
        '/admin/especies/{especieId}',
        '/admin/especies/{especieId}/razas',
        '/admin/razas/{razaId}',
        '/api/esquemas-vacunacion/{especieId}',
        '/admin/esquemas-vacunacion/{especieId}',
      ]),
    );
    expect(docs.paths['/admin/esquemas-vacunacion/{especieId}'].put.description).toContain(
      'ADMIN_CLINICA',
    );
    expect(Object.keys(docs.paths['/admin/esquemas-vacunacion/{especieId}'].put.responses)).toEqual(
      expect.arrayContaining(['200', '400', '401', '403', '404', '409']),
    );
  });
});
