// Feature M0-004
// Gestionar usuarios y roles, de punta a punta: la app de M0 con los módulos REALES de identidad,
// clínicas y usuarios (controllers, casos de uso, bcrypt, firma RS256) y acceso a datos en memoria.
// El superadministrador registra las clínicas (M0-002), los administradores y los usuarios creados
// inician sesión de verdad. Hay una sola app de M0 en el archivo (la estrategia de passport es global).
import request from 'supertest';
import { HasheadorBcrypt } from '../../src/infrastructure/adapters/out/security/hasheador-bcrypt';
import { crearAppIdentidad, type AppIdentidad } from '../support/app-identidad';
import { crearUsuarioDePrueba } from '../support/identidad-memoria';

const hasheador = new HasheadorBcrypt();
const CONTRASENA = 'Contrasena123';
const MENSAJE_LIMITE = 'El plan de la clínica no permite más sedes o usuarios.';
const MENSAJE_ULTIMO = 'La clínica debe conservar al menos un administrador activo.';
let m0: AppIdentidad;
let tokenSuper: string;
let contador = 0;

interface Administrada {
  clinicaId: string;
  sedeId: string;
  adminId: string;
  email: string;
  token: string;
}

const login = (email: string, contrasena: string) =>
  request(m0.url).post('/auth/login').send({ email, contrasena });

const claimsDe = (token: string) =>
  JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as Record<
    string,
    unknown
  >;

const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);

/** Registra una clínica (M0-002), inicia sesión con su administrador y devuelve su token. */
async function clinicaAdministrada(plan: 'BASICO' | 'PRO' = 'BASICO'): Promise<Administrada> {
  contador += 1;
  const r = await request(m0.url)
    .post('/admin/clinicas')
    .set('Authorization', `Bearer ${tokenSuper}`)
    .send({
      razonSocial: `Patitas ${contador} SAS`,
      nombreComercial: `Patitas ${contador}`,
      nit: `900.${String(300 + contador).padStart(3, '0')}.456-7`,
      plan,
      primeraSede: { nombre: 'Sede Centro', ciudad: 'Santa Marta' },
      administrador: { nombre: 'Ana Pérez', email: `admin${contador}@patitas.co` },
    })
    .expect(201);
  const { clinicaId, sedeId, administrador } = r.body;
  const sesion = await login(administrador.email, administrador.contrasenaTemporal).expect(200);
  return {
    clinicaId,
    sedeId,
    adminId: administrador.usuarioId,
    email: administrador.email,
    token: sesion.body.tokenAcceso,
  };
}

const listar = (token: string, consulta = '') =>
  como(token, request(m0.url).get(`/admin/usuarios${consulta}`));
const crear = (token: string, cuerpo: object) =>
  como(token, request(m0.url).post('/admin/usuarios')).send(cuerpo);
const editar = (token: string, id: string, cuerpo: object) =>
  como(token, request(m0.url).put(`/admin/usuarios/${id}`)).send(cuerpo);
const estado = (token: string, id: string, cuerpo: object) =>
  como(token, request(m0.url).patch(`/admin/usuarios/${id}/estado`)).send(cuerpo);
const restablecer = (token: string, id: string) =>
  como(token, request(m0.url).post(`/admin/usuarios/${id}/restablecer-contrasena`));
const detalleSuper = (clinicaId: string) =>
  como(tokenSuper, request(m0.url).get(`/admin/clinicas/${clinicaId}`));

let secuencia = 0;
/** Crea un usuario por la API y devuelve lo que entregó junto con su correo. */
async function usuarioNuevo(a: Administrada, cambios: Record<string, unknown> = {}) {
  secuencia += 1;
  const cuerpo = {
    nombre: `Usuario ${secuencia}`,
    email: `usuario${secuencia}@patitas.co`,
    roles: ['RECEPCIONISTA'],
    sedes: [a.sedeId],
    ...cambios,
  };
  const r = await crear(a.token, cuerpo).expect(201);
  return { ...(r.body as { usuarioId: string; contrasenaTemporal: string }), email: cuerpo.email };
}

/** Rellena la clínica con usuarios activos "sembrados" (sin pasar por la API) hasta `total`. */
function llenarHasta(clinicaId: string, sedeId: string, total: number) {
  const actuales = [...m0.usuarios.usuarios.values()].filter(
    (u) => u.clinicaId === clinicaId && u.activo,
  ).length;
  for (let i = actuales; i < total; i += 1) {
    secuencia += 1;
    m0.usuarios.agregar(
      crearUsuarioDePrueba({
        email: `relleno${secuencia}@patitas.co`,
        clinica: { id: clinicaId, estado: 'ACTIVA', zonaHoraria: 'America/Bogota' },
        roles: ['CAJERO'],
        sedes: [sedeId],
      }),
    );
  }
}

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

describe('US1 · El administrador crea y edita usuarios', () => {
  it('Crear veterinario: queda activo con contraseña temporal, inicia sesión con rol y tarjeta, y aparece en la lista de veterinarios', async () => {
    const a = await clinicaAdministrada('BASICO');
    const r = await crear(a.token, {
      nombre: '  Luis Gómez ',
      email: ' Luis.Gomez@Patitas.co ',
      roles: ['VETERINARIO'],
      sedes: [a.sedeId],
      tarjetaProfesional: 'TP-12345',
    }).expect(201);

    expect(r.body).toEqual({
      usuarioId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      contrasenaTemporal: expect.stringMatching(/^[A-Za-z0-9]{16}$/),
    });

    // Su sesión trae el rol, la sede y la tarjeta profesional; debe cambiar la contraseña.
    const sesion = await login('luis.gomez@patitas.co', r.body.contrasenaTemporal).expect(200);
    expect(sesion.body.usuario).toMatchObject({
      usuarioId: r.body.usuarioId,
      nombre: 'Luis Gómez',
      clinicaId: a.clinicaId,
      roles: ['VETERINARIO'],
      sedes: [a.sedeId],
      debeCambiarContrasena: true,
    });
    expect(claimsDe(sesion.body.tokenAcceso)).toMatchObject({
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-12345',
      debeCambiarContrasena: true,
    });

    // «Aparece en la lista de veterinarios»: la lista del administrador filtrada por rol (el
    // endpoint `GET /api/usuarios` de los demás módulos es de M0-005 y lee estos mismos datos).
    const lista = await listar(a.token, '?rol=VETERINARIO').expect(200);
    expect(lista.body).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 1 });
    expect(lista.body.items).toEqual([
      {
        usuarioId: r.body.usuarioId,
        nombre: 'Luis Gómez',
        email: 'luis.gomez@patitas.co',
        roles: ['VETERINARIO'],
        sedes: [a.sedeId],
        tarjetaProfesional: 'TP-12345',
        activo: true,
        version: 1,
        actualizadoEn: expect.stringMatching(/-05:00$/),
      },
    ]);
    expect(m0.gestionUsuarios.autoresDe(r.body.usuarioId)).toEqual({
      creadoPor: a.adminId,
      actualizadoPor: a.adminId,
    });
  });

  it('Límite de usuarios del plan: con Básico y 10 usuarios activos, crear uno más se rechaza con «El plan de la clínica no permite más sedes o usuarios»', async () => {
    const a = await clinicaAdministrada('BASICO');
    llenarHasta(a.clinicaId, a.sedeId, 10);
    expect((await detalleSuper(a.clinicaId)).body.usuariosActivos).toBe(10);

    const r = await crear(a.token, {
      nombre: 'Uno más',
      email: 'unomas@patitas.co',
      roles: ['CAJERO'],
      sedes: [a.sedeId],
    }).expect(409);
    expect(r.body).toMatchObject({ codigoError: 'LIMITE_PLAN_ALCANZADO', mensaje: MENSAJE_LIMITE });
    expect((await detalleSuper(a.clinicaId)).body.usuariosActivos).toBe(10);
  });

  it('el límite cuenta usuarios ACTIVOS: con uno desactivado todavía cabe uno nuevo', async () => {
    const a = await clinicaAdministrada('BASICO');
    llenarHasta(a.clinicaId, a.sedeId, 10);
    const [relleno] = [...m0.usuarios.usuarios.values()].filter(
      (u) => u.clinicaId === a.clinicaId && u.id !== a.adminId,
    );
    await estado(a.token, relleno.id, { activo: false, version: 1 }).expect(200);
    await crear(a.token, {
      nombre: 'Cabe',
      email: 'cabe@patitas.co',
      roles: ['CAJERO'],
      sedes: [a.sedeId],
    }).expect(201);
  });

  it('Veterinario sin tarjeta: se rechaza con «Un veterinario necesita tarjeta profesional»', async () => {
    const a = await clinicaAdministrada();
    for (const tarjeta of [{}, { tarjetaProfesional: '' }, { tarjetaProfesional: '   ' }]) {
      const r = await crear(a.token, {
        nombre: 'Luis',
        email: 'luis@patitas.co',
        roles: ['VETERINARIO'],
        sedes: [a.sedeId],
        ...tarjeta,
      }).expect(400);
      expect(r.body).toMatchObject({
        codigoError: 'TARJETA_PROFESIONAL_REQUERIDA',
        mensaje: 'Un veterinario necesita tarjeta profesional.',
        detalles: [{ campo: 'tarjetaProfesional', problema: expect.any(String) }],
      });
    }
    expect((await detalleSuper(a.clinicaId)).body.usuariosActivos).toBe(1);
  });

  it('Varios roles: recepcionista y cajero en la misma persona, su sesión trae ambos roles', async () => {
    const a = await clinicaAdministrada();
    const u = await usuarioNuevo(a, { roles: ['RECEPCIONISTA', 'CAJERO'] });
    const sesion = await login(u.email, u.contrasenaTemporal).expect(200);
    expect(sesion.body.usuario.roles).toEqual(['RECEPCIONISTA', 'CAJERO']);
    expect(claimsDe(sesion.body.tokenAcceso).roles).toEqual(['RECEPCIONISTA', 'CAJERO']);
  });

  it('FR-001: editar cambia nombre, roles, sedes y tarjeta y sube la versión; el cambio rige desde la siguiente sesión (BR-001)', async () => {
    const a = await clinicaAdministrada('PRO');
    const norte = (
      await como(a.token, request(m0.url).post('/admin/sedes'))
        .send({ nombre: 'Sede Norte' })
        .expect(201)
    ).body.sedeId as string;
    const u = await usuarioNuevo(a);
    const sesionVieja = await login(u.email, u.contrasenaTemporal).expect(200);

    const r = await editar(a.token, u.usuarioId, {
      nombre: '  Ana María ',
      roles: ['VETERINARIO', 'CAJERO'],
      sedes: [a.sedeId, norte],
      tarjetaProfesional: 'TP-9',
      version: 1,
    }).expect(200);
    expect(r.body).toMatchObject({
      usuarioId: u.usuarioId,
      nombre: 'Ana María',
      email: u.email,
      roles: ['VETERINARIO', 'CAJERO'],
      tarjetaProfesional: 'TP-9',
      activo: true,
      version: 2,
    });
    expect([...r.body.sedes].sort()).toEqual([a.sedeId, norte].sort());

    // El token que ya estaba emitido conserva lo anterior; el siguiente inicio de sesión trae lo nuevo.
    expect(claimsDe(sesionVieja.body.tokenAcceso).roles).toEqual(['RECEPCIONISTA']);
    const nueva = await login(u.email, u.contrasenaTemporal).expect(200);
    expect(nueva.body.usuario.roles).toEqual(['VETERINARIO', 'CAJERO']);
    expect(claimsDe(nueva.body.tokenAcceso).tarjetaProfesional).toBe('TP-9');
  });

  it('FR-001: editar con una versión vieja responde VERSION_EN_CONFLICTO', async () => {
    const a = await clinicaAdministrada();
    const u = await usuarioNuevo(a);
    const cuerpo = { nombre: 'Nuevo', roles: ['CAJERO'], sedes: [a.sedeId] };
    await editar(a.token, u.usuarioId, { ...cuerpo, version: 1 }).expect(200);
    const r = await editar(a.token, u.usuarioId, { ...cuerpo, version: 1 }).expect(409);
    expect(r.body.codigoError).toBe('VERSION_EN_CONFLICTO');
  });

  it('FR-002: sin roles, con SUPERADMIN, sin sedes, con campos de más o con un correo mal escrito se rechaza con DATOS_INVALIDOS', async () => {
    const a = await clinicaAdministrada();
    const base = { nombre: 'X', email: 'x@patitas.co', roles: ['CAJERO'], sedes: [a.sedeId] };
    const casos: Array<[object, string]> = [
      [{ roles: [] }, 'roles'],
      [{ roles: ['SUPERADMIN'] }, 'roles'],
      [{ sedes: [] }, 'sedes'],
      [{ email: 'no-es-un-correo' }, 'email'],
      [{ nombre: '   ' }, 'nombre'],
      [{ activo: false }, 'activo'],
      [{ clinicaId: a.clinicaId }, 'clinicaId'],
    ];
    for (const [cambio, campo] of casos) {
      const r = await crear(a.token, { ...base, ...cambio }).expect(400);
      expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
      expect(r.body.detalles.map((d: { campo: string }) => d.campo)).toContain(campo);
    }
    expect((await detalleSuper(a.clinicaId)).body.usuariosActivos).toBe(1);
  });

  it('SEDE_INACTIVA: no se puede asignar una sede inactiva (al crear ni al editar)', async () => {
    const a = await clinicaAdministrada('PRO');
    const norte = (
      await como(a.token, request(m0.url).post('/admin/sedes'))
        .send({ nombre: 'Sede Norte' })
        .expect(201)
    ).body as { sedeId: string; version: number };
    await como(a.token, request(m0.url).patch(`/admin/sedes/${norte.sedeId}/estado`))
      .send({ activa: false, version: norte.version })
      .expect(200);

    const alCrear = await crear(a.token, {
      nombre: 'X',
      email: 'x@patitas.co',
      roles: ['CAJERO'],
      sedes: [a.sedeId, norte.sedeId],
    }).expect(409);
    expect(alCrear.body).toMatchObject({
      codigoError: 'SEDE_INACTIVA',
      mensaje: 'No se puede asignar una sede inactiva.',
    });
    const u = await usuarioNuevo(a);
    const alEditar = await editar(a.token, u.usuarioId, {
      nombre: 'X',
      roles: ['CAJERO'],
      sedes: [norte.sedeId],
      version: 1,
    }).expect(409);
    expect(alEditar.body.codigoError).toBe('SEDE_INACTIVA');
  });

  it('una sede de otra clínica no se puede asignar (NFR-001)', async () => {
    const a = await clinicaAdministrada();
    const b = await clinicaAdministrada();
    const r = await crear(a.token, {
      nombre: 'X',
      email: 'x@patitas.co',
      roles: ['CAJERO'],
      sedes: [b.sedeId],
    }).expect(400);
    expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(r.body.detalles[0].campo).toBe('sedes');
  });
});

describe('US2 · El administrador desactiva usuarios y restablece contraseñas', () => {
  it('Desactivar: el siguiente inicio de sesión responde «El usuario está desactivado»; el usuario no se borra', async () => {
    const a = await clinicaAdministrada();
    const u = await usuarioNuevo(a);
    await login(u.email, u.contrasenaTemporal).expect(200);

    const r = await estado(a.token, u.usuarioId, { activo: false, version: 1 }).expect(200);
    expect(r.body).toMatchObject({ usuarioId: u.usuarioId, activo: false, version: 2 });

    const rechazo = await login(u.email, u.contrasenaTemporal).expect(401);
    expect(rechazo.body).toMatchObject({
      codigoError: 'USUARIO_INACTIVO',
      mensaje: 'El usuario está desactivado.',
    });
    // BR-002: sigue en la base y en la lista de inactivos.
    expect(m0.usuarios.usuarios.has(u.usuarioId)).toBe(true);
    const inactivos = await listar(a.token, '?activo=false').expect(200);
    expect(inactivos.body.items.map((i: { usuarioId: string }) => i.usuarioId)).toEqual([
      u.usuarioId,
    ]);
    expect(m0.gestionUsuarios.autoresDe(u.usuarioId).actualizadoPor).toBe(a.adminId);
  });

  it('Reactivar: con cupo vuelve a iniciar sesión', async () => {
    const a = await clinicaAdministrada();
    const u = await usuarioNuevo(a);
    await estado(a.token, u.usuarioId, { activo: false, version: 1 }).expect(200);
    await estado(a.token, u.usuarioId, { activo: true, version: 2 }).expect(200);
    await login(u.email, u.contrasenaTemporal).expect(200);
  });

  it('Reactivar un usuario cuenta contra el límite del plan', async () => {
    const a = await clinicaAdministrada('BASICO');
    const u = await usuarioNuevo(a);
    await estado(a.token, u.usuarioId, { activo: false, version: 1 }).expect(200);
    llenarHasta(a.clinicaId, a.sedeId, 10);

    const r = await estado(a.token, u.usuarioId, { activo: true, version: 2 }).expect(409);
    expect(r.body).toMatchObject({ codigoError: 'LIMITE_PLAN_ALCANZADO', mensaje: MENSAJE_LIMITE });
    await login(u.email, u.contrasenaTemporal).expect(401);
  });

  it('Último administrador: desactivarlo o quitarle el rol se rechaza con «La clínica debe conservar al menos un administrador activo»', async () => {
    const a = await clinicaAdministrada();
    const alDesactivar = await estado(a.token, a.adminId, { activo: false, version: 1 }).expect(
      409,
    );
    expect(alDesactivar.body).toMatchObject({
      codigoError: 'ULTIMO_ADMINISTRADOR',
      mensaje: MENSAJE_ULTIMO,
    });
    const alQuitarRol = await editar(a.token, a.adminId, {
      nombre: 'Ana Pérez',
      roles: ['RECEPCIONISTA'],
      sedes: [a.sedeId],
      version: 1,
    }).expect(409);
    expect(alQuitarRol.body.codigoError).toBe('ULTIMO_ADMINISTRADOR');
    expect(m0.usuarios.actual(a.adminId)).toMatchObject({ activo: true, roles: ['ADMIN_CLINICA'] });
  });

  it('con un segundo administrador el primero sí puede desactivarse; entonces el segundo queda protegido', async () => {
    const a = await clinicaAdministrada();
    const segundo = await usuarioNuevo(a, { roles: ['ADMIN_CLINICA'] });
    await estado(a.token, a.adminId, { activo: false, version: 1 }).expect(200);
    // El primer administrador ya está desactivado; el segundo inicia sesión y es el último.
    const sesion = await login(segundo.email, segundo.contrasenaTemporal).expect(200);
    const r = await estado(sesion.body.tokenAcceso, segundo.usuarioId, {
      activo: false,
      version: 1,
    }).expect(409);
    expect(r.body.codigoError).toBe('ULTIMO_ADMINISTRADOR');
  });

  it('Restablecer contraseña: queda una temporal que se muestra una sola vez y debe cambiarla al entrar', async () => {
    const a = await clinicaAdministrada();
    const u = await usuarioNuevo(a);
    // El usuario ya cambió la suya y luego la olvidó.
    const primera = await login(u.email, u.contrasenaTemporal).expect(200);
    await request(m0.url)
      .post('/auth/cambiar-contrasena')
      .set('Authorization', `Bearer ${primera.body.tokenAcceso}`)
      .send({ contrasenaActual: u.contrasenaTemporal, contrasenaNueva: 'ClaveNueva12345' })
      .expect(204);
    expect(
      (await login(u.email, 'ClaveNueva12345').expect(200)).body.usuario.debeCambiarContrasena,
    ).toBe(false);

    const r = await restablecer(a.token, u.usuarioId).expect(200);
    expect(Object.keys(r.body)).toEqual(['contrasenaTemporal']);
    expect(r.body.contrasenaTemporal).toMatch(/^[A-Za-z0-9]{16}$/);

    await login(u.email, 'ClaveNueva12345').expect(401);
    const entrada = await login(u.email, r.body.contrasenaTemporal).expect(200);
    expect(entrada.body.usuario.debeCambiarContrasena).toBe(true);
    // No se vuelve a mostrar: la lista no la trae y cada restablecimiento genera otra.
    expect(JSON.stringify((await listar(a.token)).body)).not.toContain(r.body.contrasenaTemporal);
    const otra = await restablecer(a.token, u.usuarioId).expect(200);
    expect(otra.body.contrasenaTemporal).not.toBe(r.body.contrasenaTemporal);
  });

  it('Restablecer contraseña desbloquea al usuario bloqueado por intentos fallidos', async () => {
    const a = await clinicaAdministrada();
    const u = await usuarioNuevo(a);
    for (let i = 0; i < 5; i += 1) await login(u.email, 'incorrecta1234').expect(401);
    expect((await login(u.email, u.contrasenaTemporal)).body.codigoError).toBe('USUARIO_BLOQUEADO');
    const r = await restablecer(a.token, u.usuarioId).expect(200);
    await login(u.email, r.body.contrasenaTemporal).expect(200);
  });
});

describe('Casos límite', () => {
  it('El correo es único en toda la plataforma: el de otra clínica, el de un superadministrador y el repetido con otras mayúsculas se rechazan', async () => {
    const a = await clinicaAdministrada();
    const b = await clinicaAdministrada();
    const cuerpo = { nombre: 'X', roles: ['CAJERO'], sedes: [a.sedeId] };
    for (const email of [b.email, 'ROOT@veterinaria.co', a.email.toUpperCase(), ` ${b.email} `]) {
      const r = await crear(a.token, { ...cuerpo, email }).expect(409);
      expect(r.body).toMatchObject({
        codigoError: 'EMAIL_DUPLICADO',
        mensaje: 'Ya existe un usuario con ese correo.',
      });
    }
    // Un usuario pertenece a una sola clínica: nada se creó en ninguna.
    expect((await detalleSuper(a.clinicaId)).body.usuariosActivos).toBe(1);
    expect((await detalleSuper(b.clinicaId)).body.usuariosActivos).toBe(1);
  });

  it('Un usuario necesita al menos un rol y al menos una sede activa: al editar también', async () => {
    const a = await clinicaAdministrada();
    const u = await usuarioNuevo(a);
    const sinRoles = await editar(a.token, u.usuarioId, {
      nombre: 'X',
      roles: [],
      sedes: [a.sedeId],
      version: 1,
    }).expect(400);
    expect(sinRoles.body.detalles[0].campo).toBe('roles');
    const sinSedes = await editar(a.token, u.usuarioId, {
      nombre: 'X',
      roles: ['CAJERO'],
      sedes: [],
      version: 1,
    }).expect(400);
    expect(sinSedes.body.detalles[0].campo).toBe('sedes');
    expect(m0.usuarios.actual(u.usuarioId).roles).toEqual(['RECEPCIONISTA']);
  });

  it('Reactivar con cupo pero sin ninguna sede activa se rechaza con USUARIO_SIN_SEDES (código de M0-003)', async () => {
    const a = await clinicaAdministrada('PRO');
    const norte = (
      await como(a.token, request(m0.url).post('/admin/sedes'))
        .send({ nombre: 'Sede Norte' })
        .expect(201)
    ).body as { sedeId: string; version: number };
    const u = await usuarioNuevo(a, { sedes: [norte.sedeId] });
    await estado(a.token, u.usuarioId, { activo: false, version: 1 }).expect(200);
    // Con el usuario inactivo, la sede se puede desactivar (ningún usuario ACTIVO depende de ella).
    await como(a.token, request(m0.url).patch(`/admin/sedes/${norte.sedeId}/estado`))
      .send({ activa: false, version: norte.version })
      .expect(200);
    const r = await estado(a.token, u.usuarioId, { activo: true, version: 2 }).expect(409);
    expect(r.body.codigoError).toBe('USUARIO_SIN_SEDES');
  });

  it('USUARIO_NO_ENCONTRADO: un usuario de otra clínica, uno inexistente y un identificador que no es UUID responden 404', async () => {
    const a = await clinicaAdministrada();
    const b = await clinicaAdministrada();
    const ajeno = await usuarioNuevo(b);
    const cuerpo = { nombre: 'X', roles: ['CAJERO'], sedes: [a.sedeId], version: 1 };
    for (const id of [ajeno.usuarioId, '00000000-0000-4000-8000-000000000000', 'no-es-uuid']) {
      expect((await editar(a.token, id, cuerpo).expect(404)).body).toMatchObject({
        codigoError: 'USUARIO_NO_ENCONTRADO',
        mensaje: 'El usuario no existe en la clínica.',
      });
      await estado(a.token, id, { activo: false, version: 1 }).expect(404);
      await restablecer(a.token, id).expect(404);
    }
    // Lo del vecino no se tocó.
    expect(m0.usuarios.actual(ajeno.usuarioId)).toMatchObject({
      activo: true,
      roles: ['RECEPCIONISTA'],
    });
    expect(m0.gestionUsuarios.versionDe(ajeno.usuarioId)).toBe(1);
  });

  it('NFR-001 de aislamiento: la lista solo trae los usuarios de la propia clínica', async () => {
    const a = await clinicaAdministrada();
    const b = await clinicaAdministrada();
    await usuarioNuevo(b);
    const lista = (await listar(a.token).expect(200)).body;
    expect(lista.total).toBe(1);
    expect(lista.items[0].usuarioId).toBe(a.adminId);
  });

  it('solo ADMIN_CLINICA entra: sin token 401; recepcionista y superadministrador 403 en las cinco rutas', async () => {
    const a = await clinicaAdministrada();
    const u = await usuarioNuevo(a);
    const sesion = await login(u.email, u.contrasenaTemporal).expect(200);
    const rutas: Array<[string, string, object?]> = [
      ['get', '/admin/usuarios'],
      [
        'post',
        '/admin/usuarios',
        { nombre: 'X', email: 'x@patitas.co', roles: ['CAJERO'], sedes: [a.sedeId] },
      ],
      [
        'put',
        `/admin/usuarios/${u.usuarioId}`,
        { nombre: 'X', roles: ['CAJERO'], sedes: [a.sedeId], version: 1 },
      ],
      ['patch', `/admin/usuarios/${u.usuarioId}/estado`, { activo: false, version: 1 }],
      ['post', `/admin/usuarios/${u.usuarioId}/restablecer-contrasena`],
    ];
    for (const [metodo, ruta, cuerpo] of rutas) {
      const llamar = (token?: string) => {
        let r = (request(m0.url) as unknown as Record<string, (r: string) => request.Test>)[metodo](
          ruta,
        );
        if (token) r = r.set('Authorization', `Bearer ${token}`);
        return cuerpo ? r.send(cuerpo) : r;
      };
      expect((await llamar().expect(401)).body.codigoError).toBe('NO_AUTENTICADO');
      expect((await llamar(sesion.body.tokenAcceso).expect(403)).body.codigoError).toBe(
        'PROHIBIDO',
      );
      expect((await llamar(tokenSuper).expect(403)).body.codigoError).toBe('PROHIBIDO');
    }
    expect(m0.usuarios.actual(u.usuarioId).activo).toBe(true);
  });
});

describe('Seguridad y criterios de éxito', () => {
  it('NFR-001: ninguna respuesta de la feature incluye el hash de la contraseña', async () => {
    const a = await clinicaAdministrada();
    const u = await usuarioNuevo(a);
    const respuestas = [
      (await listar(a.token).expect(200)).body,
      (
        await editar(a.token, u.usuarioId, {
          nombre: 'X',
          roles: ['CAJERO'],
          sedes: [a.sedeId],
          version: 1,
        }).expect(200)
      ).body,
      (await estado(a.token, u.usuarioId, { activo: false, version: 2 }).expect(200)).body,
      (await restablecer(a.token, u.usuarioId).expect(200)).body,
    ];
    const hash = m0.usuarios.actual(u.usuarioId).contrasenaHash;
    for (const cuerpo of respuestas) {
      const texto = JSON.stringify(cuerpo);
      expect(texto).not.toContain(hash);
      expect(texto).not.toMatch(/hash|\$2[aby]\$/i);
    }
    // En la base solo hay hash: la temporal no está en claro.
    const temporal = respuestas[3].contrasenaTemporal as string;
    expect(m0.usuarios.actual(u.usuarioId).contrasenaHash).not.toContain(temporal);
    expect(m0.usuarios.actual(u.usuarioId).contrasenaHash).toMatch(/^\$2[aby]\$/);
  });

  it('SC-001: el 100% de los usuarios creados (8, con todos los roles) inicia sesión con su contraseña temporal', async () => {
    const a = await clinicaAdministrada('PRO');
    const combinaciones: Array<Record<string, unknown>> = [
      { roles: ['ADMIN_CLINICA'] },
      { roles: ['RECEPCIONISTA'] },
      { roles: ['VETERINARIO'], tarjetaProfesional: 'TP-1' },
      { roles: ['CAJERO'] },
      { roles: ['AUX_FARMACIA'] },
      { roles: ['RECEPCIONISTA', 'CAJERO'] },
      { roles: ['VETERINARIO', 'AUX_FARMACIA'], tarjetaProfesional: 'TP-2' },
      { roles: ['ADMIN_CLINICA', 'VETERINARIO'], tarjetaProfesional: 'TP-3' },
    ];
    let entraron = 0;
    for (const cambios of combinaciones) {
      const u = await usuarioNuevo(a, cambios);
      const sesion = await login(u.email, u.contrasenaTemporal);
      if (sesion.status === 200 && sesion.body.usuario.debeCambiarContrasena === true)
        entraron += 1;
      expect(sesion.body.usuario.roles).toEqual(cambios.roles);
    }
    expect(entraron).toBe(combinaciones.length);
  });

  it('SC-002: ninguna de 12 operaciones (desactivar o quitar el rol) deja la clínica sin administrador activo', async () => {
    const a = await clinicaAdministrada('PRO');
    const segundo = await usuarioNuevo(a, { roles: ['ADMIN_CLINICA'] });
    const administradoresActivos = () =>
      [...m0.usuarios.usuarios.values()].filter(
        (x) => x.clinicaId === a.clinicaId && x.activo && x.roles.includes('ADMIN_CLINICA'),
      ).length;
    const objetivos = [a.adminId, segundo.usuarioId];

    let aceptadas = 0;
    let rechazadas = 0;
    for (let i = 0; i < 12; i += 1) {
      const id = objetivos[i % 2];
      const version = m0.gestionUsuarios.versionDe(id);
      const r =
        i % 4 < 2
          ? await estado(a.token, id, { activo: false, version })
          : await editar(a.token, id, {
              nombre: 'X',
              roles: ['CAJERO'],
              sedes: [a.sedeId],
              version,
            });
      if (r.status === 200) aceptadas += 1;
      else {
        expect(r.body.codigoError).toBe('ULTIMO_ADMINISTRADOR');
        rechazadas += 1;
      }
      expect(administradoresActivos()).toBeGreaterThanOrEqual(1);
    }
    // Se acepta lo que deja a otro administrador activo; lo demás se rechaza con ULTIMO_ADMINISTRADOR.
    expect(aceptadas).toBeGreaterThanOrEqual(1);
    expect(rechazadas).toBeGreaterThanOrEqual(1);
    expect(aceptadas + rechazadas).toBe(12);
    expect(administradoresActivos()).toBe(1);
  });

  it('T024: /docs documenta los cinco endpoints con su rol y sus errores', async () => {
    const doc = (await request(m0.url).get('/docs-json').expect(200)).body;
    const operaciones: Array<[string, string]> = [
      ['/admin/usuarios', 'get'],
      ['/admin/usuarios', 'post'],
      ['/admin/usuarios/{usuarioId}', 'put'],
      ['/admin/usuarios/{usuarioId}/estado', 'patch'],
      ['/admin/usuarios/{usuarioId}/restablecer-contrasena', 'post'],
    ];
    for (const [ruta, metodo] of operaciones) {
      const operacion = doc.paths[ruta]?.[metodo];
      expect(operacion).toBeDefined();
      expect(operacion.description).toContain('ADMIN_CLINICA');
      expect(Object.keys(operacion.responses)).toEqual(expect.arrayContaining(['401', '403']));
      expect(operacion.security).toBeDefined();
    }
    const errores = (ruta: string, metodo: string, codigo: string) =>
      doc.paths[ruta][metodo].responses[codigo].description as string;
    expect(errores('/admin/usuarios', 'post', '409')).toContain('LIMITE_PLAN_ALCANZADO');
    expect(errores('/admin/usuarios', 'post', '400')).toContain('TARJETA_PROFESIONAL_REQUERIDA');
    expect(errores('/admin/usuarios/{usuarioId}', 'put', '409')).toContain('ULTIMO_ADMINISTRADOR');
    expect(errores('/admin/usuarios/{usuarioId}/estado', 'patch', '409')).toContain(
      'VERSION_EN_CONFLICTO',
    );
    expect(errores('/admin/usuarios/{usuarioId}/restablecer-contrasena', 'post', '404')).toContain(
      'USUARIO_NO_ENCONTRADO',
    );
  });
});
