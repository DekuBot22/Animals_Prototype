// Feature M0-003
// Gestionar sedes y datos de la clínica, de punta a punta: la app de M0 con los módulos REALES de
// identidad y clínicas (controllers, casos de uso, bcrypt, firma RS256) y acceso a datos en
// memoria. El superadministrador registra las clínicas (M0-002) y sus administradores inician
// sesión de verdad. Hay una sola app de M0 en el archivo (la estrategia de passport es global).
import request from 'supertest';
import { HasheadorBcrypt } from '../../src/infrastructure/adapters/out/security/hasheador-bcrypt';
import { crearAppIdentidad, type AppIdentidad } from '../support/app-identidad';
import { crearUsuarioDePrueba } from '../support/identidad-memoria';

const hasheador = new HasheadorBcrypt();
const CONTRASENA = 'Contrasena123';
const MENSAJE_LIMITE = 'El plan de la clínica no permite más sedes o usuarios.';
let m0: AppIdentidad;
let tokenSuper: string;
let contador = 0;

interface Administrada {
  clinicaId: string;
  sedeId: string;
  adminId: string;
  email: string;
  contrasena: string;
  token: string;
}

const login = (email: string, contrasena: string) =>
  request(m0.url).post('/auth/login').send({ email, contrasena });

const claimsDe = (token: string) =>
  JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as Record<
    string,
    unknown
  >;

/** Registra una clínica (M0-002), inicia sesión con su administrador y devuelve su token. */
async function clinicaAdministrada(plan: 'BASICO' | 'PRO' = 'BASICO'): Promise<Administrada> {
  contador += 1;
  const r = await request(m0.url)
    .post('/admin/clinicas')
    .set('Authorization', `Bearer ${tokenSuper}`)
    .send({
      razonSocial: `Patitas ${contador} SAS`,
      nombreComercial: `Patitas ${contador}`,
      nit: `900.${String(200 + contador).padStart(3, '0')}.456-7`,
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
    contrasena: administrador.contrasenaTemporal,
    token: sesion.body.tokenAcceso,
  };
}

const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
const listar = (token: string) => como(token, request(m0.url).get('/admin/sedes'));
const crear = (token: string, cuerpo: object) =>
  como(token, request(m0.url).post('/admin/sedes')).send(cuerpo);
const editar = (token: string, sedeId: string, cuerpo: object) =>
  como(token, request(m0.url).put(`/admin/sedes/${sedeId}`)).send(cuerpo);
const estado = (token: string, sedeId: string, cuerpo: object) =>
  como(token, request(m0.url).patch(`/admin/sedes/${sedeId}/estado`)).send(cuerpo);
const verClinica = (token: string) => como(token, request(m0.url).get('/admin/clinica'));
const guardarClinica = (token: string, cuerpo: object) =>
  como(token, request(m0.url).put('/admin/clinica')).send(cuerpo);
const detalleSuper = (clinicaId: string) =>
  como(tokenSuper, request(m0.url).get(`/admin/clinicas/${clinicaId}`));

/** Crea una sede y devuelve lo que entregó la API. */
async function sedeNueva(token: string, nombre: string) {
  const r = await crear(token, { nombre }).expect(201);
  return r.body as { sedeId: string; nombre: string; activa: boolean; version: number };
}

/** Usuario de la clínica "sembrado" (los gestionará M0-004) asignado a las sedes dadas. */
async function sembrarUsuario(clinicaId: string, sedes: string[], activo = true) {
  contador += 1;
  return m0.usuarios.agregar(
    crearUsuarioDePrueba({
      email: `sembrado${contador}@patitas.co`,
      contrasenaHash: await hasheador.hashear(CONTRASENA),
      activo,
      clinica: { id: clinicaId, estado: 'ACTIVA', zonaHoraria: 'America/Bogota' },
      roles: ['RECEPCIONISTA'],
      sedes,
    }),
  );
}

beforeAll(async () => {
  m0 = await crearAppIdentidad({ conClinicas: true });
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

describe('US1 · El administrador gestiona las sedes', () => {
  it('Crear sede: dada una clínica con cupo, la sede con nombre único queda activa y disponible para asignar usuarios', async () => {
    const a = await clinicaAdministrada('BASICO');
    const r = await crear(a.token, {
      nombre: 'Sede Norte',
      direccion: 'Carrera 5 # 20-10',
      ciudad: 'Santa Marta',
      telefono: '605 4210001',
    }).expect(201);

    expect(r.body).toEqual({
      sedeId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      nombre: 'Sede Norte',
      direccion: 'Carrera 5 # 20-10',
      ciudad: 'Santa Marta',
      telefono: '605 4210001',
      activa: true,
      version: 1,
      actualizadoEn: expect.stringMatching(/-05:00$/),
    });
    const lista = (await listar(a.token).expect(200)).body.items as Array<{ nombre: string }>;
    expect(lista.map((s) => s.nombre)).toEqual(['Sede Centro', 'Sede Norte']);
    // «Disponible para asignar usuarios»: es una sede activa de SU clínica y cuenta en el plan.
    expect(m0.clinicas.sedes.get(r.body.sedeId)).toMatchObject({
      clinicaId: a.clinicaId,
      activa: true,
    });
    expect((await detalleSuper(a.clinicaId)).body.sedes).toBe(2);
  });

  it('Límite del plan: con plan Básico y 2 sedes activas, crear una tercera se rechaza con «El plan de la clínica no permite más sedes o usuarios»', async () => {
    const a = await clinicaAdministrada('BASICO');
    await sedeNueva(a.token, 'Sede Norte');

    const r = await crear(a.token, { nombre: 'Sede Sur' }).expect(409);
    expect(r.body).toMatchObject({ codigoError: 'LIMITE_PLAN_ALCANZADO', mensaje: MENSAJE_LIMITE });
    expect((await listar(a.token)).body.items).toHaveLength(2);
  });

  it('Desactivar sede: la sede deja de contar como activa y sus datos históricos se conservan', async () => {
    const a = await clinicaAdministrada('BASICO');
    const norte = await sedeNueva(a.token, 'Sede Norte');
    const usuario = await sembrarUsuario(a.clinicaId, [a.sedeId, norte.sedeId]);

    const r = await estado(a.token, norte.sedeId, { activa: false, version: norte.version }).expect(
      200,
    );
    expect(r.body).toMatchObject({ sedeId: norte.sedeId, activa: false, version: 2 });

    // La sede sigue guardada con sus datos (nunca se borra) y deja de contar en el plan.
    expect(m0.clinicas.sedes.get(norte.sedeId)).toMatchObject({
      nombre: 'Sede Norte',
      activa: false,
    });
    const lista = (await listar(a.token)).body.items as Array<{ nombre: string; activa: boolean }>;
    expect(lista.find((s) => s.nombre === 'Sede Norte')?.activa).toBe(false);
    expect((await detalleSuper(a.clinicaId)).body.sedes).toBe(1);
    // Desactivar una sede no desactiva usuarios.
    expect(m0.usuarios.actual(usuario.id).activo).toBe(true);
  });

  it('Reactivar sede: con cupo en el plan, vuelve a quedar activa y disponible para asignar usuarios', async () => {
    const a = await clinicaAdministrada('BASICO');
    const norte = await sedeNueva(a.token, 'Sede Norte');
    const apagada = (await estado(a.token, norte.sedeId, { activa: false, version: 1 }).expect(200))
      .body;

    const r = await estado(a.token, norte.sedeId, {
      activa: true,
      version: apagada.version,
    }).expect(200);
    expect(r.body).toMatchObject({ activa: true, version: 3 });
    expect((await detalleSuper(a.clinicaId)).body.sedes).toBe(2);
  });

  it('Reactivar sin cupo: con plan Básico, 2 sedes activas y una desactivada, reactivarla se rechaza con «El plan de la clínica no permite más sedes o usuarios»', async () => {
    const a = await clinicaAdministrada('BASICO');
    const norte = await sedeNueva(a.token, 'Sede Norte');
    const apagada = (await estado(a.token, norte.sedeId, { activa: false, version: 1 }).expect(200))
      .body;
    await sedeNueva(a.token, 'Sede Sur'); // ocupa el cupo que quedó libre: 2 activas y 1 desactivada

    const r = await estado(a.token, norte.sedeId, {
      activa: true,
      version: apagada.version,
    }).expect(409);
    expect(r.body).toMatchObject({ codigoError: 'LIMITE_PLAN_ALCANZADO', mensaje: MENSAJE_LIMITE });
    expect(m0.clinicas.sedes.get(norte.sedeId)?.activa).toBe(false);
  });

  it('FR-001: editar una sede cambia su nombre y contacto y sube la versión', async () => {
    const a = await clinicaAdministrada();
    const norte = await sedeNueva(a.token, 'Sede Norte');
    const r = await editar(a.token, norte.sedeId, {
      nombre: '  Sede Norte 2 ',
      ciudad: 'Ciénaga',
      version: norte.version,
    }).expect(200);
    expect(r.body).toMatchObject({
      nombre: 'Sede Norte 2',
      ciudad: 'Ciénaga',
      direccion: null,
      version: 2,
    });
  });

  it('FR-001: pedir el estado que la sede ya tiene no cambia nada (ni la versión)', async () => {
    const a = await clinicaAdministrada();
    const r = await estado(a.token, a.sedeId, { activa: true, version: 1 }).expect(200);
    expect(r.body).toMatchObject({ activa: true, version: 1 });
  });

  it('FR-001: crear exige el nombre y rechaza campos que no existen', async () => {
    const a = await clinicaAdministrada();
    const sinNombre = await crear(a.token, { ciudad: 'Santa Marta' }).expect(400);
    expect(sinNombre.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(sinNombre.body.detalles.length).toBeGreaterThan(0);
    expect(sinNombre.body.detalles.map((d: { campo: string }) => d.campo)).toEqual(
      expect.arrayContaining(['nombre']),
    );
    const enBlanco = await crear(a.token, { nombre: '   ' }).expect(400);
    expect(enBlanco.body.codigoError).toBe('DATOS_INVALIDOS');
    const conActiva = await crear(a.token, { nombre: 'X', activa: false }).expect(400);
    expect(conActiva.body.codigoError).toBe('DATOS_INVALIDOS');
    expect((await listar(a.token)).body.items).toHaveLength(1);
  });

  it('SEDE_DUPLICADA: otro nombre igual se rechaza al crear y al editar con «Ya existe una sede con ese nombre»', async () => {
    const a = await clinicaAdministrada('PRO');
    const norte = await sedeNueva(a.token, 'Sede Norte');
    const alCrear = await crear(a.token, { nombre: 'Sede Norte' }).expect(409);
    expect(alCrear.body).toMatchObject({
      codigoError: 'SEDE_DUPLICADA',
      mensaje: 'Ya existe una sede con ese nombre.',
    });
    const alEditar = await editar(a.token, norte.sedeId, {
      nombre: 'Sede Centro',
      version: 1,
    }).expect(409);
    expect(alEditar.body.codigoError).toBe('SEDE_DUPLICADA');
    // Una sede puede conservar su propio nombre al editar el resto de sus datos.
    await editar(a.token, norte.sedeId, {
      nombre: 'Sede Norte',
      ciudad: 'Ciénaga',
      version: 1,
    }).expect(200);
  });

  it('SEDE_NO_ENCONTRADA: una sede que no existe, un identificador que no es UUID o la sede de otra clínica responden 404', async () => {
    const a = await clinicaAdministrada();
    const b = await clinicaAdministrada();
    const inexistente = '12345678-1234-4234-8234-123456789012';
    for (const id of [inexistente, 'no-es-uuid', b.sedeId]) {
      const alEditar = await editar(a.token, id, { nombre: 'X', version: 1 }).expect(404);
      expect(alEditar.body).toMatchObject({
        codigoError: 'SEDE_NO_ENCONTRADA',
        mensaje: 'La sede no existe en la clínica.',
      });
      const alCambiar = await estado(a.token, id, { activa: false, version: 1 }).expect(404);
      expect(alCambiar.body.codigoError).toBe('SEDE_NO_ENCONTRADA');
    }
    expect(m0.clinicas.sedes.get(b.sedeId)).toMatchObject({ nombre: 'Sede Centro', version: 1 });
  });

  it('VERSION_EN_CONFLICTO: editar o cambiar el estado con una versión vieja se rechaza', async () => {
    const a = await clinicaAdministrada();
    const norte = await sedeNueva(a.token, 'Sede Norte');
    await editar(a.token, norte.sedeId, { nombre: 'Sede Norte B', version: 1 }).expect(200);

    const alEditar = await editar(a.token, norte.sedeId, {
      nombre: 'Otro',
      version: 1,
    }).expect(409);
    expect(alEditar.body.codigoError).toBe('VERSION_EN_CONFLICTO');
    const alCambiar = await estado(a.token, norte.sedeId, { activa: false, version: 1 }).expect(
      409,
    );
    expect(alCambiar.body.codigoError).toBe('VERSION_EN_CONFLICTO');
    expect(m0.clinicas.sedes.get(norte.sedeId)).toMatchObject({
      nombre: 'Sede Norte B',
      activa: true,
    });
  });

  it('VERSION_EN_CONFLICTO: si otra persona se adelanta entre la lectura y el guardado, no se pisa su cambio', async () => {
    const a = await clinicaAdministrada();
    m0.sedes.conflictosPendientes = 1;
    const r = await editar(a.token, a.sedeId, { nombre: 'Otro nombre', version: 1 }).expect(409);
    expect(r.body.codigoError).toBe('VERSION_EN_CONFLICTO');
    expect(m0.clinicas.sedes.get(a.sedeId)?.nombre).toBe('Sede Centro');
  });
});

describe('US2 · El administrador actualiza los datos de la clínica', () => {
  it('Cambio de zona horaria: la siguiente sesión y el siguiente token usan la nueva zona', async () => {
    const a = await clinicaAdministrada();
    expect(claimsDe(a.token).zonaHoraria).toBe('America/Bogota');
    const antes = (await verClinica(a.token).expect(200)).body;
    expect(antes.zonaHoraria).toBe('America/Bogota');

    const r = await guardarClinica(a.token, {
      nombreComercial: 'Patitas Felices',
      telefono: '605 4210000',
      zonaHoraria: 'America/Mexico_City',
      version: antes.version,
    }).expect(200);
    expect(r.body).toMatchObject({
      nombreComercial: 'Patitas Felices',
      telefono: '605 4210000',
      direccion: null,
      zonaHoraria: 'America/Mexico_City',
      version: antes.version + 1,
    });

    // El token ya emitido conserva su zona hasta vencer; la siguiente sesión trae la nueva.
    expect(claimsDe(a.token).zonaHoraria).toBe('America/Bogota');
    const siguiente = await login(a.email, a.contrasena).expect(200);
    expect(claimsDe(siguiente.body.tokenAcceso).zonaHoraria).toBe('America/Mexico_City');
    expect((await detalleSuper(a.clinicaId)).body).toMatchObject({
      nombreComercial: 'Patitas Felices',
      zonaHoraria: 'America/Mexico_City',
    });
  });

  it('NIT no editable: el campo no existe en la pantalla ni en el cuerpo; solo el superadministrador lo corrige', async () => {
    const a = await clinicaAdministrada();
    const vista = (await verClinica(a.token).expect(200)).body;
    expect(Object.keys(vista).sort()).toEqual(
      [
        'actualizadoEn',
        'ciudad',
        'clinicaId',
        'direccion',
        'nombreComercial',
        'plan',
        'telefono',
        'version',
        'zonaHoraria',
      ].sort(),
    );

    const nitAntes = (await detalleSuper(a.clinicaId)).body.nit;
    for (const campo of [{ nit: '123456789' }, { razonSocial: 'Otra SAS' }]) {
      const r = await guardarClinica(a.token, {
        nombreComercial: 'X',
        zonaHoraria: 'America/Bogota',
        version: vista.version,
        ...campo,
      }).expect(400);
      expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
      expect(r.body.detalles).toEqual([expect.objectContaining({ campo: Object.keys(campo)[0] })]);
    }
    const despues = (await detalleSuper(a.clinicaId)).body;
    expect(despues.nit).toBe(nitAntes);
    expect(despues.razonSocial).toMatch(/^Patitas \d+ SAS$/);
    expect(despues.version).toBe(1);
  });

  it('ZONA_HORARIA_INVALIDA: una zona que no es IANA (o en blanco) se rechaza y no se guarda nada', async () => {
    const a = await clinicaAdministrada();
    for (const zonaHoraria of ['Marte/Olimpo', 'america/bogota', '']) {
      const r = await guardarClinica(a.token, {
        nombreComercial: 'Patitas',
        zonaHoraria,
        version: 1,
      }).expect(400);
      expect(r.body).toMatchObject({
        codigoError: 'ZONA_HORARIA_INVALIDA',
        mensaje: 'La zona horaria no es una zona IANA válida.',
      });
    }
    expect((await verClinica(a.token)).body).toMatchObject({
      zonaHoraria: 'America/Bogota',
      version: 1,
    });
  });

  it('DATOS_INVALIDOS: el nombre comercial es obligatorio y la versión debe ser un entero', async () => {
    const a = await clinicaAdministrada();
    const sinNombre = await guardarClinica(a.token, {
      nombreComercial: '  ',
      zonaHoraria: 'America/Bogota',
      version: 1,
    }).expect(400);
    expect(sinNombre.body.codigoError).toBe('DATOS_INVALIDOS');
    const sinVersion = await guardarClinica(a.token, {
      nombreComercial: 'Patitas',
      zonaHoraria: 'America/Bogota',
    }).expect(400);
    expect(sinVersion.body.detalles.map((d: { campo: string }) => d.campo)).toContain('version');
  });

  it('VERSION_EN_CONFLICTO: guardar con la versión vieja se rechaza y no pisa el cambio de la otra persona', async () => {
    const a = await clinicaAdministrada();
    await guardarClinica(a.token, {
      nombreComercial: 'Primero',
      zonaHoraria: 'America/Bogota',
      version: 1,
    }).expect(200);
    const r = await guardarClinica(a.token, {
      nombreComercial: 'Segundo',
      zonaHoraria: 'America/Bogota',
      version: 1,
    }).expect(409);
    expect(r.body.codigoError).toBe('VERSION_EN_CONFLICTO');
    expect((await verClinica(a.token)).body.nombreComercial).toBe('Primero');
  });
});

describe('Casos límite', () => {
  it('Desactivar una sede no desactiva usuarios, pero un usuario no puede quedar sin ninguna sede activa (USUARIO_SIN_SEDES)', async () => {
    const a = await clinicaAdministrada('PRO');
    const norte = await sedeNueva(a.token, 'Sede Norte');
    const soloNorte = await sembrarUsuario(a.clinicaId, [norte.sedeId]);
    const conDos = await sembrarUsuario(a.clinicaId, [a.sedeId, norte.sedeId]);

    const r = await estado(a.token, norte.sedeId, { activa: false, version: 1 }).expect(409);
    expect(r.body).toMatchObject({
      codigoError: 'USUARIO_SIN_SEDES',
      mensaje: 'El usuario quedaría sin ninguna sede activa.',
    });
    expect(m0.clinicas.sedes.get(norte.sedeId)?.activa).toBe(true);

    // Un usuario inactivo no cuenta: no inicia sesión, así que no «queda sin sedes».
    m0.usuarios.agregar(
      crearUsuarioDePrueba({ ...datosDe(m0.usuarios.actual(soloNorte.id)), activo: false }),
    );
    await estado(a.token, norte.sedeId, { activa: false, version: 1 }).expect(200);
    expect(m0.usuarios.actual(conDos.id).activo).toBe(true);
  });

  it('BR-001: la clínica conserva siempre al menos una sede activa (aunque ningún usuario dependa de la última)', async () => {
    const a = await clinicaAdministrada('PRO');
    const norte = await sedeNueva(a.token, 'Sede Norte');
    // El administrador (que depende de la sede del centro) se mueve a la sede norte.
    m0.usuarios.agregar(
      crearUsuarioDePrueba({
        ...datosDe(m0.usuarios.actual(a.adminId)),
        sedes: [norte.sedeId],
      }),
    );
    await estado(a.token, a.sedeId, { activa: false, version: 1 }).expect(200);

    const r = await estado(a.token, norte.sedeId, { activa: false, version: 1 }).expect(409);
    expect(r.body.codigoError).toBe('USUARIO_SIN_SEDES');
    expect(m0.clinicas.sedes.get(norte.sedeId)?.activa).toBe(true);

    // Sin ningún usuario en la última sede activa, también se rechaza (BR-001).
    m0.usuarios.agregar(
      crearUsuarioDePrueba({ ...datosDe(m0.usuarios.actual(a.adminId)), sedes: [] }),
    );
    const sola = await estado(a.token, norte.sedeId, { activa: false, version: 1 }).expect(409);
    expect(sola.body).toMatchObject({
      codigoError: 'USUARIO_SIN_SEDES',
      mensaje: 'La clínica debe conservar al menos una sede activa.',
    });
  });

  it('Los nombres de sede se comparan sin distinguir mayúsculas ni espacios de los extremos', async () => {
    const a = await clinicaAdministrada('PRO');
    for (const nombre of ['SEDE CENTRO', 'sede centro', '  sEdE cEnTrO  ']) {
      const r = await crear(a.token, { nombre }).expect(409);
      expect(r.body.codigoError).toBe('SEDE_DUPLICADA');
    }
    // La misma sede en otra clínica no choca: el nombre es único dentro de cada clínica.
    const b = await clinicaAdministrada('PRO');
    await crear(b.token, { nombre: 'Sede Norte' }).expect(201);
    await crear(a.token, { nombre: 'sede norte' }).expect(201);
  });

  it('El cambio de zona horaria no reescribe datos ya guardados: los instantes quedan iguales y solo cambia el offset con que se muestran', async () => {
    const a = await clinicaAdministrada();
    const antes = (await listar(a.token).expect(200)).body.items[0];
    const guardadoAntes = { ...m0.clinicas.sedes.get(a.sedeId)! };
    const clinicaAntes = (await verClinica(a.token)).body;

    await guardarClinica(a.token, {
      nombreComercial: 'Patitas',
      zonaHoraria: 'Asia/Tokyo',
      version: clinicaAntes.version,
    }).expect(200);

    const despues = (await listar(a.token).expect(200)).body.items[0];
    expect(antes.actualizadoEn).toMatch(/-05:00$/);
    expect(despues.actualizadoEn).toMatch(/\+09:00$/);
    expect(Date.parse(despues.actualizadoEn)).toBe(Date.parse(antes.actualizadoEn));
    // Lo guardado (instantes, versión y autor de la sede) no se tocó.
    expect(m0.clinicas.sedes.get(a.sedeId)).toEqual(guardadoAntes);
  });
});

describe('FR-005 · Quién y cuándo', () => {
  it('toda operación exitosa deja quién la hizo y cuándo, y los datos de la clínica también', async () => {
    const a = await clinicaAdministrada();
    const norte = await sedeNueva(a.token, 'Sede Norte');
    expect(m0.sedes.autoresDe(norte.sedeId)).toEqual({
      creadoPor: a.adminId,
      actualizadoPor: a.adminId,
    });

    const otro = await sembrarUsuario(a.clinicaId, [a.sedeId]);
    m0.usuarios.agregar(
      crearUsuarioDePrueba({ ...datosDe(m0.usuarios.actual(otro.id)), roles: ['ADMIN_CLINICA'] }),
    );
    const sesionOtro = await login(m0.usuarios.actual(otro.id).email, CONTRASENA).expect(200);
    await editar(sesionOtro.body.tokenAcceso, norte.sedeId, {
      nombre: 'Sede Norte B',
      version: 1,
    }).expect(200);
    expect(m0.sedes.autoresDe(norte.sedeId)).toEqual({
      creadoPor: a.adminId,
      actualizadoPor: otro.id,
    });

    await guardarClinica(sesionOtro.body.tokenAcceso, {
      nombreComercial: 'Nuevo',
      zonaHoraria: 'America/Bogota',
      version: 1,
    }).expect(200);
    expect(m0.clinicas.autoresDe(a.clinicaId).actualizadoPor).toBe(otro.id);
  });
});

describe('NFR-001 · Aislamiento: un administrador solo ve y edita su clínica', () => {
  it('lista, lee y edita solo lo suyo; lo de otra clínica no existe para él', async () => {
    const a = await clinicaAdministrada('PRO');
    const b = await clinicaAdministrada('PRO');
    await sedeNueva(b.token, 'Sede Solo De B');

    const deA = (await listar(a.token).expect(200)).body.items as Array<{ nombre: string }>;
    expect(deA.map((s) => s.nombre)).toEqual(['Sede Centro']);
    expect((await verClinica(a.token)).body.clinicaId).toBe(a.clinicaId);

    // Cambiar la clínica de A no toca la de B (la clínica sale del token, no del cuerpo).
    await guardarClinica(a.token, {
      clinicaId: b.clinicaId,
      nombreComercial: 'Cambiada',
      zonaHoraria: 'America/Bogota',
      version: 1,
    }).expect(400);
    await guardarClinica(a.token, {
      nombreComercial: 'Cambiada',
      zonaHoraria: 'America/Lima',
      version: 1,
    }).expect(200);
    expect((await verClinica(b.token)).body).toMatchObject({
      nombreComercial: expect.stringMatching(/^Patitas \d+$/),
      zonaHoraria: 'America/Bogota',
      version: 1,
    });
    // Las cuentas de sedes y el plan de cada clínica son suyos.
    expect((await detalleSuper(b.clinicaId)).body.sedes).toBe(2);
    expect((await detalleSuper(a.clinicaId)).body.sedes).toBe(1);
  });

  it('solo ADMIN_CLINICA entra: sin token 401; el superadministrador y los demás roles reciben 403', async () => {
    const a = await clinicaAdministrada();
    const recepcion = await sembrarUsuario(a.clinicaId, [a.sedeId]);
    const sesion = await login(m0.usuarios.actual(recepcion.id).email, CONTRASENA).expect(200);
    const rutas: Array<[string, string]> = [
      ['get', '/admin/clinica'],
      ['put', '/admin/clinica'],
      ['get', '/admin/sedes'],
      ['post', '/admin/sedes'],
      ['put', `/admin/sedes/${a.sedeId}`],
      ['patch', `/admin/sedes/${a.sedeId}/estado`],
    ];
    for (const [metodo, ruta] of rutas) {
      const llamar = () =>
        (request(m0.url) as unknown as Record<string, (r: string) => request.Test>)[metodo](ruta);
      expect((await llamar()).status).toBe(401);
      for (const token of [tokenSuper, sesion.body.tokenAcceso]) {
        const r = await como(token, llamar()).send({});
        expect(r.status).toBe(403);
        expect(r.body.codigoError).toBe('PROHIBIDO');
      }
    }
  });
});

describe('Criterios de éxito', () => {
  it('SC-001: el 100% de las sedes creadas aparece en la lista de sedes', async () => {
    const a = await clinicaAdministrada('PRO');
    const creadas: string[] = [];
    for (let i = 1; i <= 9; i += 1) creadas.push((await sedeNueva(a.token, `Sede ${i}`)).sedeId);
    const lista = (await listar(a.token).expect(200)).body.items as Array<{ sedeId: string }>;
    expect(lista).toHaveLength(10);
    expect(creadas.filter((id) => !lista.some((s) => s.sedeId === id))).toEqual([]);
    // La décima cuarta ya no cabe: el plan Pro permite 10 sedes activas.
    const r = await crear(a.token, { nombre: 'Sede 10' }).expect(409);
    expect(r.body.codigoError).toBe('LIMITE_PLAN_ALCANZADO');
  });

  it('SC-002: el 0% de las operaciones deja una clínica sin sedes activas', async () => {
    const a = await clinicaAdministrada('PRO');
    const ids = [a.sedeId];
    for (let i = 1; i <= 3; i += 1) ids.push((await sedeNueva(a.token, `Sede ${i}`)).sedeId);
    let rechazadas = 0;
    // Se intenta desactivar todas, dos veces: nunca debe quedar la clínica sin una activa.
    for (let vuelta = 0; vuelta < 2; vuelta += 1) {
      for (const id of ids) {
        const actual = (await listar(a.token)).body.items.find(
          (s: { sedeId: string }) => s.sedeId === id,
        );
        const r = await estado(a.token, id, { activa: false, version: actual.version });
        if (r.status === 409) rechazadas += 1;
        const activas = (await listar(a.token)).body.items.filter(
          (s: { activa: boolean }) => s.activa,
        );
        expect(activas.length).toBeGreaterThanOrEqual(1);
      }
    }
    expect(rechazadas).toBeGreaterThanOrEqual(1);
    expect((await detalleSuper(a.clinicaId)).body.sedes).toBeGreaterThanOrEqual(1);
  });
});

describe('Calidad y documentación', () => {
  it('Una sede nunca se borra: no existe ninguna ruta para borrarla', async () => {
    const a = await clinicaAdministrada();
    for (const ruta of ['/admin/sedes', `/admin/sedes/${a.sedeId}`]) {
      const r = await como(a.token, request(m0.url).delete(ruta));
      expect(r.status).toBe(404);
      expect(r.body.codigoError).toBe('RUTA_NO_ENCONTRADA');
    }
    expect(m0.clinicas.sedes.has(a.sedeId)).toBe(true);
  });

  it('T025: /docs documenta los seis endpoints con su rol y sus errores', async () => {
    const doc = (await request(m0.url).get('/docs-json').expect(200)).body;
    const operaciones: Array<[string, string]> = [
      ['/admin/clinica', 'get'],
      ['/admin/clinica', 'put'],
      ['/admin/sedes', 'get'],
      ['/admin/sedes', 'post'],
      ['/admin/sedes/{sedeId}', 'put'],
      ['/admin/sedes/{sedeId}/estado', 'patch'],
    ];
    for (const [ruta, metodo] of operaciones) {
      const operacion = doc.paths[ruta]?.[metodo];
      expect(operacion).toBeDefined();
      expect(operacion.description).toContain('ADMIN_CLINICA');
      expect(Object.keys(operacion.responses)).toEqual(expect.arrayContaining(['401', '403']));
      expect(operacion.security).toBeDefined();
    }
    expect(doc.paths['/admin/sedes'].post.responses['409'].description).toContain(
      'LIMITE_PLAN_ALCANZADO',
    );
    expect(doc.paths['/admin/sedes/{sedeId}/estado'].patch.responses['409'].description).toContain(
      'USUARIO_SIN_SEDES',
    );
    expect(doc.paths['/admin/clinica'].put.responses['409'].description).toContain(
      'VERSION_EN_CONFLICTO',
    );
  });
});

/** Los datos de un usuario de memoria, para volver a crearlo con un cambio. */
function datosDe(u: ReturnType<AppIdentidad['usuarios']['actual']>) {
  return {
    id: u.id,
    clinica: u.clinica,
    email: u.email,
    nombre: u.nombre,
    contrasenaHash: u.contrasenaHash,
    roles: u.roles,
    tarjetaProfesional: u.tarjetaProfesional,
    activo: u.activo,
    debeCambiarContrasena: u.debeCambiarContrasena,
    intentosFallidos: u.intentosFallidos,
    bloqueadoHasta: u.bloqueadoHasta,
    sedes: u.sedes,
  };
}
