// Feature M0-002
// Registrar clínica y suscripción, de punta a punta: la app de M0 con el módulo REAL de identidad
// y el módulo REAL de clínicas (controllers, casos de uso, bcrypt, firma RS256) y acceso a datos en
// memoria. El superadministrador y el administrador de cada clínica inician sesión de verdad.
// Hay una sola app de M0 en el archivo (la estrategia de passport es global).
import request from 'supertest';
import { HasheadorBcrypt } from '../../src/infrastructure/adapters/out/security/hasheador-bcrypt';
import { crearAppIdentidad, type AppIdentidad } from '../support/app-identidad';
import { crearUsuarioDePrueba } from '../support/identidad-memoria';

const hasheador = new HasheadorBcrypt();
const CONTRASENA = 'Contrasena123';
const SUPERADMIN_EMAIL = 'root@veterinaria.co';
let m0: AppIdentidad;
let tokenSuper: string;
let tokenAdminDeOtraClinica: string;
let idSuperadmin: string;
let contador = 0;

const registro = (cambios: Record<string, unknown> = {}) => {
  contador += 1;
  return {
    razonSocial: `Patitas ${contador} SAS`,
    nombreComercial: `Patitas ${contador}`,
    nit: `900.${String(100 + contador).padStart(3, '0')}.456-7`,
    plan: 'BASICO',
    primeraSede: {
      nombre: 'Sede Centro',
      direccion: 'Calle 15 # 4-20',
      ciudad: 'Santa Marta',
      telefono: '605 4210000',
    },
    administrador: { nombre: 'Ana Pérez', email: `admin${contador}@patitas.co` },
    ...cambios,
  };
};

const comoSuper = (r: request.Test) => r.set('Authorization', `Bearer ${tokenSuper}`);
const registrar = (cuerpo: unknown, token: string = tokenSuper) =>
  request(m0.url)
    .post('/admin/clinicas')
    .set('Authorization', `Bearer ${token}`)
    .send(cuerpo as object);
const detalle = (id: string) => comoSuper(request(m0.url).get(`/admin/clinicas/${id}`));
const login = (email: string, contrasena: string) =>
  request(m0.url).post('/auth/login').send({ email, contrasena });
const cambiarEstado = (id: string, cuerpo: object) =>
  comoSuper(request(m0.url).patch(`/admin/clinicas/${id}/estado`)).send(cuerpo);
const cambiarPlan = (id: string, cuerpo: object) =>
  comoSuper(request(m0.url).patch(`/admin/clinicas/${id}/plan`)).send(cuerpo);

/** Registra una clínica y devuelve lo que entregó la API. */
async function registrada(cambios: Record<string, unknown> = {}) {
  const r = await registrar(registro(cambios)).expect(201);
  return r.body as {
    clinicaId: string;
    sedeId: string;
    administrador: { usuarioId: string; email: string; contrasenaTemporal: string };
  };
}

/** Usuarios de la clínica creados "a mano" (los gestionará M0-004) con la contraseña de prueba. */
async function sembrarUsuarios(clinicaId: string, cantidad: number, activo = true) {
  const hash = await hasheador.hashear(CONTRASENA);
  const creados = [];
  for (let i = 0; i < cantidad; i += 1) {
    contador += 1;
    creados.push(
      m0.usuarios.agregar(
        crearUsuarioDePrueba({
          email: `sembrado${contador}@patitas.co`,
          contrasenaHash: hash,
          activo,
          clinica: { id: clinicaId, estado: 'ACTIVA', zonaHoraria: 'America/Bogota' },
          roles: ['RECEPCIONISTA'],
          sedes: [],
        }),
      ),
    );
  }
  return creados;
}

beforeAll(async () => {
  m0 = await crearAppIdentidad({ conClinicas: true });
  const hash = await hasheador.hashear(CONTRASENA);
  const superadmin = m0.usuarios.agregar(
    crearUsuarioDePrueba({
      email: SUPERADMIN_EMAIL,
      contrasenaHash: hash,
      clinica: null,
      roles: ['SUPERADMIN'],
      sedes: [],
    }),
  );
  idSuperadmin = superadmin.id;
  tokenSuper = (await login(SUPERADMIN_EMAIL, CONTRASENA).expect(200)).body.tokenAcceso;

  // Un administrador de clínica con sesión: no puede usar las rutas de /admin/clinicas.
  const otra = await registrada();
  tokenAdminDeOtraClinica = (
    await login(otra.administrador.email, otra.administrador.contrasenaTemporal).expect(200)
  ).body.tokenAcceso;
});

afterAll(async () => {
  await m0.app.close();
});

describe('US1 · El superadministrador registra una clínica', () => {
  it('Registro completo: crea clínica, primera sede y administrador, y entrega la contraseña temporal una única vez', async () => {
    const cuerpo = registro({ plan: 'PRO', zonaHoraria: 'America/Lima' });
    const r = await registrar(cuerpo).expect(201);

    expect(r.body).toEqual({
      clinicaId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      sedeId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      administrador: {
        usuarioId: expect.stringMatching(/^[0-9a-f-]{36}$/),
        email: cuerpo.administrador.email,
        contrasenaTemporal: expect.stringMatching(/^[A-HJ-NP-Za-km-z2-9]{16}$/),
      },
    });
    const { clinicaId, sedeId, administrador } = r.body;

    const d = (await detalle(clinicaId).expect(200)).body;
    expect(d).toMatchObject({
      clinicaId,
      razonSocial: cuerpo.razonSocial,
      nombreComercial: cuerpo.nombreComercial,
      nit: cuerpo.nit.replace(/[.-]/g, ''),
      plan: 'PRO',
      estado: 'ACTIVA',
      zonaHoraria: 'America/Lima',
      motivoSuspension: null,
      sedes: 1,
      usuariosActivos: 1,
      version: 1,
    });
    expect(m0.clinicas.sedes.get(sedeId)).toMatchObject({
      clinicaId,
      nombre: 'Sede Centro',
      ciudad: 'Santa Marta',
    });
    const admin = m0.usuarios.actual(administrador.usuarioId);
    expect(admin).toMatchObject({ roles: ['ADMIN_CLINICA'], sedes: [sedeId], activo: true });
  });

  it('SC-001: el administrador inicia sesión con la contraseña temporal entregada y la sesión lo lleva a cambiarla', async () => {
    const { clinicaId, sedeId, administrador } = await registrada({ plan: 'PRO' });
    const r = await login(administrador.email, administrador.contrasenaTemporal).expect(200);
    expect(r.body.usuario).toMatchObject({
      usuarioId: administrador.usuarioId,
      clinicaId,
      roles: ['ADMIN_CLINICA'],
      sedes: [sedeId],
      debeCambiarContrasena: true,
    });
  });

  it('NFR-002: la contraseña temporal no se guarda en claro ni se vuelve a mostrar', async () => {
    const { clinicaId, administrador } = await registrada();
    const guardado = m0.usuarios.actual(administrador.usuarioId);
    expect(guardado.contrasenaHash).toMatch(/^\$2[aby]\$10\$/);
    expect(guardado.contrasenaHash).not.toContain(administrador.contrasenaTemporal);

    const lectura = JSON.stringify([
      (await detalle(clinicaId)).body,
      (await comoSuper(request(m0.url).get('/admin/clinicas')).query({ tamanoPagina: 100 })).body,
    ]);
    expect(lectura).not.toContain(administrador.contrasenaTemporal);
    expect(lectura).not.toContain(guardado.contrasenaHash);
  });

  it('Registro sin zona horaria: la clínica queda con la hora de Colombia', async () => {
    const { clinicaId } = await registrada();
    expect((await detalle(clinicaId).expect(200)).body.zonaHoraria).toBe('America/Bogota');
  });

  it('NIT repetido: se rechaza con «Ya existe una clínica con ese NIT» sin crear nada', async () => {
    const primera = registro();
    await registrar(primera).expect(201);
    const antes = {
      clinicas: m0.clinicas.filas.size,
      sedes: m0.clinicas.sedes.size,
      usuarios: m0.usuarios.usuarios.size,
    };

    const r = await registrar(registro({ nit: primera.nit })).expect(409);
    expect(r.body).toMatchObject({
      codigoError: 'NIT_DUPLICADO',
      mensaje: 'Ya existe una clínica con ese NIT.',
    });
    expect({
      clinicas: m0.clinicas.filas.size,
      sedes: m0.clinicas.sedes.size,
      usuarios: m0.usuarios.usuarios.size,
    }).toEqual(antes);
  });

  it('caso límite: el NIT se normaliza antes de comparar (puntos, espacios y guion)', async () => {
    await registrar(registro({ nit: '800.555.111-2' })).expect(201);
    for (const nit of ['8005551112', '800 555 111 2', ' 800.555.111-2 ']) {
      const r = await registrar(registro({ nit })).expect(409);
      expect(r.body.codigoError).toBe('NIT_DUPLICADO');
    }
  });

  it('Correo del administrador repetido: se rechaza con «Ya existe un usuario con ese correo» sin crear nada', async () => {
    const existente = await registrada();
    const antes = {
      clinicas: m0.clinicas.filas.size,
      sedes: m0.clinicas.sedes.size,
      usuarios: m0.usuarios.usuarios.size,
    };

    // También con otras mayúsculas y espacios: el correo se compara normalizado.
    const cuerpo = registro({
      administrador: { nombre: 'Otra', email: ` ${existente.administrador.email.toUpperCase()} ` },
    });
    const r = await registrar(cuerpo).expect(409);
    expect(r.body).toMatchObject({
      codigoError: 'EMAIL_DUPLICADO',
      mensaje: 'Ya existe un usuario con ese correo.',
    });
    expect({
      clinicas: m0.clinicas.filas.size,
      sedes: m0.clinicas.sedes.size,
      usuarios: m0.usuarios.usuarios.size,
    }).toEqual(antes);
  });

  it('el correo del superadministrador tampoco se puede usar como administrador de una clínica', async () => {
    const r = await registrar(
      registro({ administrador: { nombre: 'X', email: SUPERADMIN_EMAIL } }),
    ).expect(409);
    expect(r.body.codigoError).toBe('EMAIL_DUPLICADO');
  });

  it('NFR-001: si algo falla a la mitad no se crea nada y la respuesta no es un 5xx', async () => {
    const antes = {
      clinicas: m0.clinicas.filas.size,
      sedes: m0.clinicas.sedes.size,
      usuarios: m0.usuarios.usuarios.size,
    };
    m0.clinicas.falloDespuesDeLaSede = new Error('la base se cayó');
    try {
      const r = await registrar(registro());
      expect(r.status).toBeLessThan(500);
      expect(r.body.codigoError).toBe('ERROR_INESPERADO');
    } finally {
      m0.clinicas.falloDespuesDeLaSede = null;
    }
    expect({
      clinicas: m0.clinicas.filas.size,
      sedes: m0.clinicas.sedes.size,
      usuarios: m0.usuarios.usuarios.size,
    }).toEqual(antes);
  });

  it('FR-006: una zona horaria que no existe se rechaza con ZONA_HORARIA_INVALIDA', async () => {
    const r = await registrar(registro({ zonaHoraria: 'Marte/Olympus' })).expect(400);
    expect(r.body).toMatchObject({
      codigoError: 'ZONA_HORARIA_INVALIDA',
      mensaje: 'La zona horaria no es una zona IANA válida.',
    });
  });

  it('datos incompletos o inválidos: DATOS_INVALIDOS con el campo de cada problema', async () => {
    const r = await registrar({
      nombreComercial: '',
      nit: 'abc',
      plan: 'GRATIS',
      primeraSede: {},
      administrador: { nombre: 'Ana', email: 'no-es-correo' },
    }).expect(400);
    expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
    const campos = r.body.detalles.map((d: { campo: string }) => d.campo);
    expect(campos).toEqual(
      expect.arrayContaining([
        'razonSocial',
        'nombreComercial',
        'plan',
        'primeraSede.nombre',
        'administrador.email',
      ]),
    );
  });

  it('un NIT que no son dígitos: DATOS_INVALIDOS en el campo nit', async () => {
    const r = await registrar(registro({ nit: 'ABC-123' })).expect(400);
    expect(r.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', detalles: [{ campo: 'nit' }] });
  });

  it('FR-001 y FR-007: solo el superadministrador registra, y el registro deja quién lo hizo', async () => {
    const r = await registrar(registro(), tokenAdminDeOtraClinica).expect(403);
    expect(r.body.codigoError).toBe('PROHIBIDO');
    await request(m0.url).post('/admin/clinicas').send(registro()).expect(401);

    const { clinicaId } = await registrada();
    expect(m0.clinicas.autoresDe(clinicaId)).toEqual({
      creadoPor: idSuperadmin,
      actualizadoPor: idSuperadmin,
    });
  });

  it('las demás rutas de /admin/clinicas también son solo del superadministrador', async () => {
    const { clinicaId } = await registrada();
    const comoAdmin = (r: request.Test) =>
      r.set('Authorization', `Bearer ${tokenAdminDeOtraClinica}`);
    await comoAdmin(request(m0.url).get('/admin/clinicas')).expect(403);
    await comoAdmin(request(m0.url).get(`/admin/clinicas/${clinicaId}`)).expect(403);
    await comoAdmin(request(m0.url).patch(`/admin/clinicas/${clinicaId}/estado`))
      .send({ estado: 'SUSPENDIDA', motivo: 'x', version: 1 })
      .expect(403);
    await comoAdmin(request(m0.url).patch(`/admin/clinicas/${clinicaId}/plan`))
      .send({ plan: 'PRO', version: 1 })
      .expect(403);
    await request(m0.url).get('/admin/clinicas').expect(401);
    expect((await detalle(clinicaId)).body.estado).toBe('ACTIVA');
  });

  it('SC-002: ningún registro con NIT o correo repetido deja datos a medias (10 intentos)', async () => {
    const base = await registrada();
    const nitBase = m0.clinicas.filas.get(base.clinicaId)!.clinica.nit;
    const antes = {
      clinicas: m0.clinicas.filas.size,
      sedes: m0.clinicas.sedes.size,
      usuarios: m0.usuarios.usuarios.size,
    };
    for (let i = 0; i < 5; i += 1) {
      await registrar(registro({ nit: nitBase })).expect(409);
      await registrar(
        registro({ administrador: { nombre: 'X', email: base.administrador.email } }),
      ).expect(409);
    }
    expect({
      clinicas: m0.clinicas.filas.size,
      sedes: m0.clinicas.sedes.size,
      usuarios: m0.usuarios.usuarios.size,
    }).toEqual(antes);
  });

  it('SC-001: el 100% de los registros válidos deja un administrador que inicia sesión (5 registros)', async () => {
    for (let i = 0; i < 5; i += 1) {
      const { administrador } = await registrada({ plan: i % 2 ? 'PRO' : 'BASICO' });
      await login(administrador.email, administrador.contrasenaTemporal).expect(200);
    }
  });
});

describe('US1 · Lista y detalle de clínicas', () => {
  it('lista paginada con plan, estado, sedes activas y usuarios activos', async () => {
    const { clinicaId } = await registrada({ nombreComercial: 'Zeta Lista', plan: 'PRO' });
    m0.clinicas.agregarSedes(clinicaId, 2);
    m0.clinicas.agregarSedes(clinicaId, 1, false);
    await sembrarUsuarios(clinicaId, 2);
    await sembrarUsuarios(clinicaId, 1, false);

    const r = await comoSuper(request(m0.url).get('/admin/clinicas'))
      .query({ q: 'zeta lista' })
      .expect(200);
    expect(r.body).toEqual({
      items: [
        {
          clinicaId,
          nombreComercial: 'Zeta Lista',
          nit: expect.stringMatching(/^\d+$/),
          plan: 'PRO',
          estado: 'ACTIVA',
          sedes: 3,
          usuariosActivos: 3,
        },
      ],
      pagina: 1,
      tamanoPagina: 20,
      total: 1,
    });
  });

  it('filtra por NIT con puntos y por estado, y pagina', async () => {
    const { clinicaId } = await registrada({
      nit: '700.111.222-3',
      nombreComercial: 'Buscada por NIT',
    });
    const porNit = await comoSuper(request(m0.url).get('/admin/clinicas'))
      .query({ q: '700.111.222' })
      .expect(200);
    expect(porNit.body.items.map((i: { clinicaId: string }) => i.clinicaId)).toEqual([clinicaId]);

    await cambiarEstado(clinicaId, {
      estado: 'SUSPENDIDA',
      motivo: 'Falta de pago',
      version: 1,
    }).expect(200);
    const suspendidas = await comoSuper(request(m0.url).get('/admin/clinicas'))
      .query({ estado: 'SUSPENDIDA' })
      .expect(200);
    expect(suspendidas.body.items.every((i: { estado: string }) => i.estado === 'SUSPENDIDA')).toBe(
      true,
    );
    expect(suspendidas.body.items.map((i: { clinicaId: string }) => i.clinicaId)).toContain(
      clinicaId,
    );

    const paginas = await comoSuper(request(m0.url).get('/admin/clinicas'))
      .query({ pagina: 2, tamanoPagina: 1 })
      .expect(200);
    expect(paginas.body).toMatchObject({ pagina: 2, tamanoPagina: 1, items: [expect.anything()] });
    expect(paginas.body.total).toBeGreaterThan(2);
  });

  it('parámetros inválidos de la lista: DATOS_INVALIDOS', async () => {
    const a = await comoSuper(request(m0.url).get('/admin/clinicas'))
      .query({ estado: 'BORRADA' })
      .expect(400);
    expect(a.body.codigoError).toBe('DATOS_INVALIDOS');
    await comoSuper(request(m0.url).get('/admin/clinicas'))
      .query({ tamanoPagina: 500 })
      .expect(400);
  });

  it('el detalle trae la versión y las fechas con el offset de la zona de la clínica', async () => {
    const { clinicaId } = await registrada({ zonaHoraria: 'America/Lima' });
    const d = (await detalle(clinicaId).expect(200)).body;
    expect(d.version).toBe(1);
    expect(d.creadoEn).toMatch(/-05:00$/);
    expect(d.actualizadoEn).toMatch(/-05:00$/);
  });

  it('una clínica que no existe, o un identificador que no es un UUID: CLINICA_NO_ENCONTRADA', async () => {
    const r = await detalle('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa').expect(404);
    expect(r.body).toMatchObject({
      codigoError: 'CLINICA_NO_ENCONTRADA',
      mensaje: 'La clínica no existe.',
    });
    expect((await detalle('no-es-un-uuid').expect(404)).body.codigoError).toBe(
      'CLINICA_NO_ENCONTRADA',
    );
  });
});

describe('US2 · El superadministrador suspende, reactiva o cambia el plan', () => {
  it('Suspensión: sus usuarios no inician sesión (CLINICA_SUSPENDIDA) y sus datos se conservan', async () => {
    const { clinicaId, sedeId, administrador } = await registrada({ plan: 'PRO' });
    const [extra] = await sembrarUsuarios(clinicaId, 1);
    const antes = (await detalle(clinicaId)).body;

    const r = await cambiarEstado(clinicaId, {
      estado: 'SUSPENDIDA',
      motivo: 'Falta de pago',
      version: antes.version,
    }).expect(200);
    expect(r.body).toMatchObject({
      estado: 'SUSPENDIDA',
      motivoSuspension: 'Falta de pago',
      version: antes.version + 1,
    });

    for (const [email, contrasena] of [
      [administrador.email, administrador.contrasenaTemporal],
      [extra.email, CONTRASENA],
    ]) {
      const intento = await login(email, contrasena).expect(403);
      expect(intento.body).toMatchObject({ codigoError: 'CLINICA_SUSPENDIDA' });
    }

    const despues = (await detalle(clinicaId)).body;
    expect(despues).toMatchObject({
      plan: 'PRO',
      sedes: antes.sedes,
      usuariosActivos: antes.usuariosActivos,
      nit: antes.nit,
    });
    expect(m0.clinicas.sedes.get(sedeId)?.activa).toBe(true);
    expect(m0.usuarios.actual(administrador.usuarioId).activo).toBe(true);
    expect(m0.clinicas.autoresDe(clinicaId).actualizadoPor).toBe(idSuperadmin);
  });

  it('SC-003: el 100% de los usuarios de una clínica suspendida es rechazado al iniciar sesión (6 usuarios)', async () => {
    const { clinicaId, administrador } = await registrada();
    const extras = await sembrarUsuarios(clinicaId, 5);
    await cambiarEstado(clinicaId, { estado: 'SUSPENDIDA', motivo: 'Mora', version: 1 }).expect(
      200,
    );
    const credenciales = [
      [administrador.email, administrador.contrasenaTemporal],
      ...extras.map((u) => [u.email, CONTRASENA]),
    ];
    for (const [email, contrasena] of credenciales) {
      expect((await login(email, contrasena)).body.codigoError).toBe('CLINICA_SUSPENDIDA');
    }
  });

  it('caso límite: suspender no invalida las sesiones vigentes; dejan de emitirse nuevas', async () => {
    const { clinicaId, administrador } = await registrada();
    const sesion = await login(administrador.email, administrador.contrasenaTemporal).expect(200);
    const token = sesion.body.tokenAcceso;

    await cambiarEstado(clinicaId, {
      estado: 'SUSPENDIDA',
      motivo: 'Falta de pago',
      version: 1,
    }).expect(200);

    await request(m0.url).get('/auth/yo').set('Authorization', `Bearer ${token}`).expect(200);
    await login(administrador.email, administrador.contrasenaTemporal).expect(403);
  });

  it('Reactivación: sus usuarios vuelven a iniciar sesión y sus datos siguen como estaban', async () => {
    const { clinicaId, administrador } = await registrada({ plan: 'PRO' });
    const antes = (await detalle(clinicaId)).body;
    await cambiarEstado(clinicaId, {
      estado: 'SUSPENDIDA',
      motivo: 'Falta de pago',
      version: 1,
    }).expect(200);
    await login(administrador.email, administrador.contrasenaTemporal).expect(403);

    const r = await cambiarEstado(clinicaId, { estado: 'ACTIVA', version: 2 }).expect(200);
    expect(r.body).toMatchObject({ estado: 'ACTIVA', motivoSuspension: null, version: 3 });
    await login(administrador.email, administrador.contrasenaTemporal).expect(200);

    const despues = (await detalle(clinicaId)).body;
    expect(despues).toMatchObject({
      plan: 'PRO',
      nit: antes.nit,
      sedes: antes.sedes,
      usuariosActivos: antes.usuariosActivos,
      razonSocial: antes.razonSocial,
    });
  });

  it('suspender sin motivo: DATOS_INVALIDOS en el campo motivo', async () => {
    const { clinicaId } = await registrada();
    const r = await cambiarEstado(clinicaId, { estado: 'SUSPENDIDA', version: 1 }).expect(400);
    expect(r.body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'motivo' }],
    });
    expect((await detalle(clinicaId)).body.estado).toBe('ACTIVA');
  });

  it('Bajar de plan con exceso de sedes: se rechaza con «El plan de la clínica no permite más sedes o usuarios»', async () => {
    const { clinicaId } = await registrada({ plan: 'PRO' });
    m0.clinicas.agregarSedes(clinicaId, 3); // con la primera, 4 sedes
    expect((await detalle(clinicaId)).body.sedes).toBe(4);

    const r = await cambiarPlan(clinicaId, { plan: 'BASICO', version: 1 }).expect(409);
    expect(r.body).toMatchObject({
      codigoError: 'LIMITE_PLAN_ALCANZADO',
      mensaje: 'El plan de la clínica no permite más sedes o usuarios.',
    });
    expect((await detalle(clinicaId)).body).toMatchObject({ plan: 'PRO', version: 1 });
  });

  it('Bajar de plan con exceso de usuarios: se rechaza con el mismo aviso', async () => {
    const { clinicaId } = await registrada({ plan: 'PRO' });
    await sembrarUsuarios(clinicaId, 11); // con el administrador, 12 usuarios activos
    expect((await detalle(clinicaId)).body.usuariosActivos).toBe(12);

    const r = await cambiarPlan(clinicaId, { plan: 'BASICO', version: 1 }).expect(409);
    expect(r.body.codigoError).toBe('LIMITE_PLAN_ALCANZADO');
    expect((await detalle(clinicaId)).body.plan).toBe('PRO');
  });

  it('en el límite exacto del plan nuevo sí se puede bajar (2 sedes y 10 usuarios activos)', async () => {
    const { clinicaId } = await registrada({ plan: 'PRO' });
    m0.clinicas.agregarSedes(clinicaId, 1);
    await sembrarUsuarios(clinicaId, 9);
    await sembrarUsuarios(clinicaId, 4, false);
    const r = await cambiarPlan(clinicaId, { plan: 'BASICO', version: 1 }).expect(200);
    expect(r.body).toMatchObject({ plan: 'BASICO', version: 2, sedes: 2, usuariosActivos: 10 });
  });

  it('subir de plan: queda PRO, sube la versión y deja al autor', async () => {
    const { clinicaId } = await registrada({ plan: 'BASICO' });
    const r = await cambiarPlan(clinicaId, { plan: 'PRO', version: 1 }).expect(200);
    expect(r.body).toMatchObject({ plan: 'PRO', version: 2 });
    expect(m0.clinicas.autoresDe(clinicaId).actualizadoPor).toBe(idSuperadmin);
  });

  it('con una versión vieja: VERSION_EN_CONFLICTO, y no se cambia nada', async () => {
    const { clinicaId } = await registrada();
    await cambiarPlan(clinicaId, { plan: 'PRO', version: 1 }).expect(200);
    const a = await cambiarEstado(clinicaId, {
      estado: 'SUSPENDIDA',
      motivo: 'x',
      version: 1,
    }).expect(409);
    expect(a.body).toMatchObject({
      codigoError: 'VERSION_EN_CONFLICTO',
      mensaje: 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
    });
    const b = await cambiarPlan(clinicaId, { plan: 'BASICO', version: 1 }).expect(409);
    expect(b.body.codigoError).toBe('VERSION_EN_CONFLICTO');
    expect((await detalle(clinicaId)).body).toMatchObject({
      estado: 'ACTIVA',
      plan: 'PRO',
      version: 2,
    });
  });

  it('una clínica que no existe: CLINICA_NO_ENCONTRADA en estado y plan', async () => {
    const inexistente = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    expect(
      (await cambiarEstado(inexistente, { estado: 'ACTIVA', version: 1 }).expect(404)).body
        .codigoError,
    ).toBe('CLINICA_NO_ENCONTRADA');
    expect(
      (await cambiarPlan(inexistente, { plan: 'PRO', version: 1 }).expect(404)).body.codigoError,
    ).toBe('CLINICA_NO_ENCONTRADA');
  });

  it('cuerpos inválidos: estado o plan que no existen, versión que falta', async () => {
    const { clinicaId } = await registrada();
    await cambiarEstado(clinicaId, { estado: 'BORRADA', version: 1 }).expect(400);
    await cambiarEstado(clinicaId, { estado: 'ACTIVA' }).expect(400);
    await cambiarPlan(clinicaId, { plan: 'GRATIS', version: 1 }).expect(400);
    await cambiarPlan(clinicaId, { plan: 'PRO' }).expect(400);
  });
});

describe('Casos límite, calidad y documentación', () => {
  it('caso límite: una clínica nunca se borra (no existe ninguna ruta para borrarla)', async () => {
    const { clinicaId } = await registrada();
    for (const ruta of ['/admin/clinicas', `/admin/clinicas/${clinicaId}`]) {
      const r = await comoSuper(request(m0.url).delete(ruta));
      expect(r.status).toBe(404);
      expect(r.body.codigoError).toBe('RUTA_NO_ENCONTRADA');
    }
    await detalle(clinicaId).expect(200);
  });

  it('T028: /docs documenta los cinco endpoints con su rol y sus errores', async () => {
    const doc = (await request(m0.url).get('/docs-json').expect(200)).body;
    const operaciones: Array<[string, string]> = [
      ['/admin/clinicas', 'post'],
      ['/admin/clinicas', 'get'],
      ['/admin/clinicas/{clinicaId}', 'get'],
      ['/admin/clinicas/{clinicaId}/estado', 'patch'],
      ['/admin/clinicas/{clinicaId}/plan', 'patch'],
    ];
    for (const [ruta, metodo] of operaciones) {
      const operacion = doc.paths[ruta]?.[metodo];
      expect(operacion).toBeDefined();
      expect(operacion.description).toContain('SUPERADMIN');
      expect(Object.keys(operacion.responses)).toEqual(expect.arrayContaining(['401', '403']));
      expect(operacion.security).toBeDefined();
    }
    expect(doc.paths['/admin/clinicas'].post.responses['409'].description).toContain(
      'NIT_DUPLICADO',
    );
    expect(
      doc.paths['/admin/clinicas/{clinicaId}/plan'].patch.responses['409'].description,
    ).toContain('LIMITE_PLAN_ALCANZADO');
  });
});
