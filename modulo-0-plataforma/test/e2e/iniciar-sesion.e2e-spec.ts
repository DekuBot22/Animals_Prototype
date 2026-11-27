// Feature M0-001
// Iniciar sesión, de punta a punta: la app de M0 con el módulo REAL de identidad (controllers, casos
// de uso, bcrypt costo 10, firma RS256 con jose) y acceso a datos en memoria. Los "otros módulos"
// validan con el JWKS que publica esta misma app de M0, igual que la estrategia JWT de la base
// (jwks-rsa + `kid` + verificación RS256). Hay una sola app de M0 en el archivo: la estrategia de
// passport es global y una segunda app de M0 reemplazaría a la primera.
import { JwtService } from '@nestjs/jwt';
import { decodeJwt, decodeProtectedHeader } from 'jose';
import request from 'supertest';
import { HasheadorBcrypt } from '../../src/infrastructure/adapters/out/security/hasheador-bcrypt';
import { kidDelToken, crearClienteJwks } from '../../src/infrastructure/auth/proveedor-clave-jwt';
import {
  APP_M1,
  crearAppIdentidad,
  URL_LOGIN_M0,
  type AppIdentidad,
} from '../support/app-identidad';
import {
  CLINICA_B_SUSPENDIDA,
  CONTRASENA_DE_PRUEBA,
  crearUsuarioDePrueba,
} from '../support/identidad-memoria';
import { claimsBase, firmarToken, generarParRsa, SEDE_1, SEDE_2 } from '../support/tokens';

const hasheador = new HasheadorBcrypt();
let m0: AppIdentidad;
let hashDePrueba: string;
let contador = 0;

/** Un usuario nuevo en memoria con la contraseña de prueba (cada prueba usa el suyo). */
function sembrar(cambios: Parameters<typeof crearUsuarioDePrueba>[0] = {}) {
  contador += 1;
  return m0.usuarios.agregar(
    crearUsuarioDePrueba({
      email: `usuario${contador}@patitas.co`,
      contrasenaHash: hashDePrueba,
      ...cambios,
    }),
  );
}

const iniciarSesion = (email: string, contrasena: string = CONTRASENA_DE_PRUEBA) =>
  request(m0.url).post('/auth/login').send({ email, contrasena });

const cookieDe = (r: request.Response): string =>
  (r.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('vet_sso='))!;
const parCookie = (r: request.Response): string => cookieDe(r).split(';')[0];

const yo = (token: string) =>
  request(m0.url).get('/auth/yo').set('Authorization', `Bearer ${token}`);

/** Otro módulo (M1..M4): valida los tokens de M0 con su JWKS, sin llamar a M0 en cada petición. */
function crearOtroModulo(urlM0: string) {
  const cliente = crearClienteJwks(`${urlM0}/.well-known/jwks.json`);
  const jwt = new JwtService();
  return {
    async validar(token: string): Promise<Record<string, unknown>> {
      const clave = await cliente.getSigningKey(kidDelToken(token));
      return jwt.verify(token, { publicKey: clave.getPublicKey(), algorithms: ['RS256'] });
    },
  };
}
type OtroModulo = ReturnType<typeof crearOtroModulo>;

const anterior = generarParRsa('vet-test-1');
let m0Cerrada = false;

beforeAll(async () => {
  hashDePrueba = await hasheador.hashear(CONTRASENA_DE_PRUEBA);
  m0 = await crearAppIdentidad({ claveAnterior: anterior });
});

afterAll(async () => {
  if (!m0Cerrada) await m0.app.close();
});

describe('US1 · El usuario inicia sesión y obtiene su sesión única', () => {
  it('Inicio de sesión exitoso: sesión de 60 minutos con sus roles, sus sedes y la zona horaria de su clínica', async () => {
    const usuario = sembrar({ roles: ['ADMIN_CLINICA', 'CAJERO'] });
    const r = await iniciarSesion(usuario.email).expect(200);

    expect(r.body).toMatchObject({
      tipo: 'Bearer',
      usuario: {
        usuarioId: usuario.id,
        nombre: 'Ana Pérez',
        clinicaId: usuario.clinicaId,
        roles: ['ADMIN_CLINICA', 'CAJERO'],
        sedes: [SEDE_1, SEDE_2],
        debeCambiarContrasena: false,
      },
    });
    expect(r.body.expiraEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-05:00$/);

    const claims = decodeJwt(r.body.tokenAcceso);
    expect(claims).toMatchObject({
      sub: usuario.id,
      clinicaId: usuario.clinicaId,
      nombre: 'Ana Pérez',
      roles: ['ADMIN_CLINICA', 'CAJERO'],
      sedes: [SEDE_1, SEDE_2],
      zonaHoraria: 'America/Bogota',
    });
    expect(claims.exp! - claims.iat!).toBe(3600);
    expect(claims).not.toHaveProperty('tarjetaProfesional');
    expect(claims).not.toHaveProperty('debeCambiarContrasena');
    expect(decodeProtectedHeader(r.body.tokenAcceso)).toMatchObject({
      alg: 'RS256',
      kid: 'vet-test-2',
    });
    // La respuesta nunca trae la contraseña ni su hash.
    expect(JSON.stringify(r.body)).not.toContain(CONTRASENA_DE_PRUEBA);
    expect(JSON.stringify(r.body)).not.toContain('$2b$');
  });

  it('un veterinario recibe su tarjeta profesional en la sesión', async () => {
    const vet = sembrar({ roles: ['VETERINARIO'], tarjetaProfesional: 'TP-12345' });
    const r = await iniciarSesion(vet.email).expect(200);
    expect(decodeJwt(r.body.tokenAcceso)).toMatchObject({ tarjetaProfesional: 'TP-12345' });
  });

  it('la cookie de sesión de navegador es httpOnly, Secure, SameSite=Lax y dura 8 horas (NFR-001)', async () => {
    const r = await iniciarSesion(sembrar().email).expect(200);
    const cookie = cookieDe(r);
    expect(cookie).toMatch(/^vet_sso=[0-9a-f-]{36};/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    const vence = new Date(/Expires=([^;]+)/.exec(cookie)![1]).getTime();
    expect(vence - Date.now()).toBeGreaterThan(7.9 * 3_600_000);
    expect(vence - Date.now()).toBeLessThanOrEqual(8 * 3_600_000);
    // El token no viaja en la cookie.
    expect(cookie).not.toContain(r.body.tokenAcceso);
  });

  it('Usuario inactivo: se rechaza con el aviso «El usuario está desactivado»', async () => {
    const usuario = sembrar({ activo: false });
    const r = await iniciarSesion(usuario.email).expect(401);
    expect(r.body).toMatchObject({
      codigoError: 'USUARIO_INACTIVO',
      mensaje: 'El usuario está desactivado.',
    });
    expect(r.headers['set-cookie']).toBeUndefined();
  });

  it('Credenciales incorrectas: se rechaza sin decir cuál dato falló y suma un intento fallido', async () => {
    const usuario = sembrar();
    const contrasenaMala = await iniciarSesion(usuario.email, 'OtraClave999').expect(401);
    const correoInexistente = await iniciarSesion('nadie@patitas.co').expect(401);

    for (const r of [contrasenaMala, correoInexistente]) {
      expect(r.body).toMatchObject({
        codigoError: 'CREDENCIALES_INVALIDAS',
        mensaje: 'Correo o contraseña incorrectos (no se dice cuál de los dos).',
      });
    }
    // Misma respuesta salvo lo propio de cada petición (SC-002).
    const sinVolatiles = ({ fecha: _f, correlacionId: _c, ...resto }: Record<string, unknown>) =>
      resto;
    expect(sinVolatiles(contrasenaMala.body)).toEqual(sinVolatiles(correoInexistente.body));
    expect(m0.usuarios.actual(usuario.id).intentosFallidos).toBe(1);
  });

  it('Bloqueo temporal: con 4 intentos fallidos, el quinto bloquea 15 minutos y cualquier intento en ese tiempo responde bloqueado', async () => {
    const usuario = sembrar({ intentosFallidos: 4 });

    const quinto = await iniciarSesion(usuario.email, 'OtraClave999').expect(401);
    expect(quinto.body).toMatchObject({
      codigoError: 'USUARIO_BLOQUEADO',
      mensaje: 'Demasiados intentos fallidos; espere 15 minutos.',
    });
    expect(m0.usuarios.actual(usuario.id).bloqueadoHasta).not.toBeNull();

    // Ni siquiera con la contraseña correcta, durante los 15 minutos.
    for (const minutos of [0, 7, 7.9]) {
      m0.reloj.avanzarMinutos(minutos);
      const r = await iniciarSesion(usuario.email).expect(401);
      expect(r.body.codigoError).toBe('USUARIO_BLOQUEADO');
    }
    // Pasados los 15 minutos vuelve a entrar y el conteo empieza de cero.
    m0.reloj.avanzarMinutos(7.2);
    await iniciarSesion(usuario.email).expect(200);
    expect(m0.usuarios.actual(usuario.id)).toMatchObject({
      intentosFallidos: 0,
      bloqueadoHasta: null,
    });
  });

  it('cinco intentos seguidos desde cero también bloquean; un acierto en medio reinicia el conteo', async () => {
    const usuario = sembrar();
    for (let i = 0; i < 3; i += 1) {
      await iniciarSesion(usuario.email, 'OtraClave999').expect(401);
    }
    await iniciarSesion(usuario.email).expect(200); // reinicia
    for (let i = 0; i < 4; i += 1) {
      const r = await iniciarSesion(usuario.email, 'OtraClave999').expect(401);
      expect(r.body.codigoError).toBe('CREDENCIALES_INVALIDAS');
    }
    const quinto = await iniciarSesion(usuario.email, 'OtraClave999').expect(401);
    expect(quinto.body.codigoError).toBe('USUARIO_BLOQUEADO');
  });

  it('Clínica suspendida: se rechaza con el aviso «La suscripción de la clínica está suspendida»', async () => {
    const usuario = sembrar({
      clinica: { id: CLINICA_B_SUSPENDIDA, estado: 'SUSPENDIDA', zonaHoraria: 'America/Bogota' },
    });
    const r = await iniciarSesion(usuario.email).expect(403);
    expect(r.body).toMatchObject({
      codigoError: 'CLINICA_SUSPENDIDA',
      mensaje: 'La suscripción de la clínica está suspendida.',
    });
  });

  it('Primer ingreso: recibe la sesión con cambio de contraseña obligatorio', async () => {
    const usuario = sembrar({ debeCambiarContrasena: true });
    const r = await iniciarSesion(usuario.email).expect(200);
    expect(r.body.usuario.debeCambiarContrasena).toBe(true);
    expect(decodeJwt(r.body.tokenAcceso)).toMatchObject({ debeCambiarContrasena: true });
    expect((await yo(r.body.tokenAcceso).expect(200)).body.debeCambiarContrasena).toBe(true);
  });

  it('GET /auth/yo devuelve los datos del usuario del token', async () => {
    const usuario = sembrar({ roles: ['RECEPCIONISTA'], sedes: [SEDE_1] });
    const { body } = await iniciarSesion(usuario.email).expect(200);
    const r = await yo(body.tokenAcceso).expect(200);
    expect(r.body).toEqual({
      usuarioId: usuario.id,
      nombre: 'Ana Pérez',
      email: usuario.email,
      clinicaId: usuario.clinicaId,
      roles: ['RECEPCIONISTA'],
      sedes: [SEDE_1],
      zonaHoraria: 'America/Bogota',
      debeCambiarContrasena: false,
    });
  });

  it.each([
    ['sin cuerpo', {}],
    ['sin contraseña', { email: 'a@b.co' }],
    ['con un campo de más', { email: 'a@b.co', contrasena: 'x', rol: 'SUPERADMIN' }],
    ['con la contraseña vacía', { email: 'a@b.co', contrasena: '' }],
  ])('DATOS_INVALIDOS: %s', async (_nombre, cuerpo) => {
    const r = await request(m0.url).post('/auth/login').send(cuerpo).expect(400);
    expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(r.body.detalles?.length).toBeGreaterThan(0);
  });

  it('GET /auth/yo sin token → 401 NO_AUTENTICADO', async () => {
    const r = await request(m0.url).get('/auth/yo').expect(401);
    expect(r.body).toMatchObject({
      codigoError: 'NO_AUTENTICADO',
      mensaje: 'Su sesión no es válida o venció; inicie sesión de nuevo.',
    });
  });
});

describe('US2 · Los módulos validan la sesión sin llamar a M0', () => {
  let otro: OtroModulo;
  beforeAll(() => {
    otro = crearOtroModulo(m0.url);
  });

  it('Clave pública disponible: GET /.well-known/jwks.json entrega la clave vigente con su kid', async () => {
    const r = await request(m0.url).get('/.well-known/jwks.json').expect(200);
    expect(r.body.keys[0]).toMatchObject({
      kty: 'RSA',
      kid: 'vet-test-2',
      use: 'sig',
      alg: 'RS256',
    });
    expect(typeof r.body.keys[0].n).toBe('string');
    expect(typeof r.body.keys[0].e).toBe('string');
    // Solo la parte pública: ningún componente de la clave privada.
    for (const clave of r.body.keys) {
      for (const privado of ['d', 'p', 'q', 'dp', 'dq', 'qi']) {
        expect(clave).not.toHaveProperty(privado);
      }
    }
  });

  it('un token emitido por M0 se valida en otro módulo con el JWKS publicado (SC-001)', async () => {
    const usuario = sembrar({ roles: ['VETERINARIO'], tarjetaProfesional: 'TP-9' });
    const { body } = await iniciarSesion(usuario.email).expect(200);
    await expect(otro.validar(body.tokenAcceso)).resolves.toMatchObject({
      sub: usuario.id,
      clinicaId: usuario.clinicaId,
      roles: ['VETERINARIO'],
      sedes: [SEDE_1, SEDE_2],
      zonaHoraria: 'America/Bogota',
      tarjetaProfesional: 'TP-9',
    });
  });

  it('Sesión vencida: se rechaza con 401 NO_AUTENTICADO en M0 y en cualquier otro módulo', async () => {
    const usuario = sembrar();
    const vencido = firmarToken(m0.claveVigente, claimsBase({ sub: usuario.id }), {
      expiraEn: -60,
    });
    const r = await yo(vencido).expect(401);
    expect(r.body.codigoError).toBe('NO_AUTENTICADO');
    await expect(otro.validar(vencido)).rejects.toThrow(/jwt expired/);
  });

  it('un token firmado con otra clave (aunque tenga el mismo kid) se rechaza', async () => {
    const usuario = sembrar();
    const ajeno = firmarToken(generarParRsa('vet-test-2'), claimsBase({ sub: usuario.id }));
    await yo(ajeno).expect(401);
    await expect(otro.validar(ajeno)).rejects.toThrow(/invalid signature/);
  });

  it('Cambio de clave: el JWKS publica la vigente y la anterior', async () => {
    const r = await request(m0.url).get('/.well-known/jwks.json').expect(200);
    expect(r.body.keys.map((k: { kid: string }) => k.kid)).toEqual(['vet-test-2', 'vet-test-1']);
  });

  it('Cambio de clave: una sesión firmada con la clave anterior se sigue aceptando hasta que vence', async () => {
    const usuario = sembrar();
    const firmadoConLaAnterior = firmarToken(anterior, claimsBase({ sub: usuario.id }));
    await yo(firmadoConLaAnterior).expect(200);
    await expect(otro.validar(firmadoConLaAnterior)).resolves.toMatchObject({ sub: usuario.id });

    const vencido = firmarToken(anterior, claimsBase({ sub: usuario.id }), { expiraEn: -60 });
    await yo(vencido).expect(401);
    await expect(otro.validar(vencido)).rejects.toThrow(/jwt expired/);
  });

  it('los tokens nuevos se firman con la clave vigente, no con la anterior', async () => {
    const { body } = await iniciarSesion(sembrar().email).expect(200);
    expect(decodeProtectedHeader(body.tokenAcceso).kid).toBe('vet-test-2');
  });
});

describe('US3 · Inicio de sesión único entre las apps', () => {
  it('Paso a otra app: con sesión de navegador M0 devuelve un código de un solo uso y la app lo cambia por su sesión', async () => {
    const usuario = sembrar({ roles: ['VETERINARIO'], tarjetaProfesional: 'TP-1' });
    const login = await iniciarSesion(usuario.email).expect(200);

    const volverA = `${APP_M1}/sala?x=1`;
    const autorizar = await request(m0.url)
      .get('/auth/autorizar')
      .query({ volverA })
      .set('Cookie', parCookie(login))
      .expect(302);
    const destino = new URL(autorizar.headers.location);
    expect(destino.origin + destino.pathname).toBe(`${APP_M1}/sala`);
    expect(destino.searchParams.get('x')).toBe('1');
    const codigo = destino.searchParams.get('codigo')!;
    expect(codigo.length).toBeGreaterThanOrEqual(40);

    const canje = await request(m0.url).post('/auth/token').send({ codigo }).expect(200);
    expect(canje.body).toMatchObject({
      tipo: 'Bearer',
      usuario: { usuarioId: usuario.id, roles: ['VETERINARIO'], sedes: [SEDE_1, SEDE_2] },
    });
    expect(decodeJwt(canje.body.tokenAcceso)).toMatchObject({
      sub: usuario.id,
      tarjetaProfesional: 'TP-1',
    });
    await yo(canje.body.tokenAcceso).expect(200);
    // La cookie de M0 no se re-emite al canjear: el canje no crea una sesión de navegador.
    expect(canje.headers['set-cookie']).toBeUndefined();
  });

  it('sin sesión de navegador manda al login de M0 con volverA', async () => {
    const volverA = `${APP_M1}/`;
    const r = await request(m0.url).get('/auth/autorizar').query({ volverA }).expect(302);
    const destino = new URL(r.headers.location);
    expect(destino.origin + destino.pathname).toBe(URL_LOGIN_M0);
    expect(destino.searchParams.get('volverA')).toBe(volverA);
  });

  it('una cookie desconocida o con basura se trata como sin sesión', async () => {
    for (const cookie of [
      'vet_sso=no-es-un-uuid',
      `vet_sso=${'a'.repeat(36)}`,
      'vet_sso=%E0%A4%A',
    ]) {
      const r = await request(m0.url)
        .get('/auth/autorizar')
        .query({ volverA: `${APP_M1}/` })
        .set('Cookie', cookie)
        .expect(302);
      expect(r.headers.location).toContain(URL_LOGIN_M0);
    }
  });

  it('URL de retorno no permitida: se rechaza con «La URL de retorno no está en la lista de apps permitidas»', async () => {
    const usuario = sembrar();
    const login = await iniciarSesion(usuario.email).expect(200);
    for (const volverA of [
      'https://sitio-malo.example/',
      'http://localhost:9999/',
      'http://localhost:5171.sitio-malo.example/',
      'http://localhost:5171@sitio-malo.example/',
      'javascript:alert(1)',
      '/ruta-relativa',
    ]) {
      // Con o sin sesión de navegador nunca se redirige a un sitio que no está en la lista.
      for (const cookie of [parCookie(login), 'vet_sso=ninguna']) {
        const r = await request(m0.url)
          .get('/auth/autorizar')
          .query({ volverA })
          .set('Cookie', cookie)
          .expect(400);
        expect(r.body).toMatchObject({
          codigoError: 'VOLVER_A_NO_PERMITIDO',
          mensaje: 'La URL de retorno no está en la lista de apps permitidas.',
        });
        expect(r.headers.location).toBeUndefined();
      }
    }
  });

  it('autorizar sin volverA → 400 DATOS_INVALIDOS', async () => {
    const r = await request(m0.url).get('/auth/autorizar').expect(400);
    expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
  });

  async function codigoNuevo(): Promise<string> {
    const login = await iniciarSesion(sembrar().email).expect(200);
    const r = await request(m0.url)
      .get('/auth/autorizar')
      .query({ volverA: `${APP_M1}/` })
      .set('Cookie', parCookie(login))
      .expect(302);
    return new URL(r.headers.location).searchParams.get('codigo')!;
  }

  it('Código reutilizado: se rechaza con «El código no existe, venció o ya se usó»', async () => {
    const codigo = await codigoNuevo();
    await request(m0.url).post('/auth/token').send({ codigo }).expect(200);
    const otraVez = await request(m0.url).post('/auth/token').send({ codigo }).expect(400);
    expect(otraVez.body).toMatchObject({
      codigoError: 'CODIGO_AUTORIZACION_INVALIDO',
      mensaje: 'El código no existe, venció o ya se usó.',
    });
  });

  it('un código vencido (60 s) o inventado se rechaza igual', async () => {
    const codigo = await codigoNuevo();
    m0.reloj.avanzarSegundos(61);
    const vencido = await request(m0.url).post('/auth/token').send({ codigo }).expect(400);
    expect(vencido.body.codigoError).toBe('CODIGO_AUTORIZACION_INVALIDO');
    const inventado = await request(m0.url)
      .post('/auth/token')
      .send({ codigo: 'inventado' })
      .expect(400);
    expect(inventado.body.codigoError).toBe('CODIGO_AUTORIZACION_INVALIDO');
  });

  it('dos canjes simultáneos del mismo código: solo uno gana', async () => {
    const codigo = await codigoNuevo();
    const respuestas = await Promise.all([
      request(m0.url).post('/auth/token').send({ codigo }),
      request(m0.url).post('/auth/token').send({ codigo }),
    ]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('un usuario desactivado después de autorizar no obtiene sesión al canjear', async () => {
    const usuario = sembrar();
    const login = await iniciarSesion(usuario.email).expect(200);
    const autorizar = await request(m0.url)
      .get('/auth/autorizar')
      .query({ volverA: `${APP_M1}/` })
      .set('Cookie', parCookie(login))
      .expect(302);
    const codigo = new URL(autorizar.headers.location).searchParams.get('codigo')!;
    m0.usuarios.agregar(crearUsuarioDePrueba({ ...datosDe(usuario), activo: false }));
    const r = await request(m0.url).post('/auth/token').send({ codigo }).expect(401);
    expect(r.body.codigoError).toBe('USUARIO_INACTIVO');
  });
});

/** Copia los datos editables de un usuario de prueba (para volver a guardarlo con un cambio). */
function datosDe(u: ReturnType<typeof sembrar>) {
  return {
    id: u.id,
    clinica: u.clinica,
    email: u.email,
    nombre: u.nombre,
    contrasenaHash: u.contrasenaHash,
    roles: u.roles,
    sedes: u.sedes,
    activo: u.activo,
  };
}

describe('US4 · El usuario cambia su contraseña', () => {
  const nueva = 'NuevaClave2026';
  const cambiar = (token: string, cuerpo: object) =>
    request(m0.url)
      .post('/auth/cambiar-contrasena')
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);

  it('Cambio exitoso: la nueva queda vigente, la anterior ya no sirve y no se vuelve a pedir cambiarla', async () => {
    const usuario = sembrar({ debeCambiarContrasena: true });
    const { body } = await iniciarSesion(usuario.email).expect(200);

    await cambiar(body.tokenAcceso, {
      contrasenaActual: CONTRASENA_DE_PRUEBA,
      contrasenaNueva: nueva,
    }).expect(204);

    expect((await yo(body.tokenAcceso).expect(200)).body.debeCambiarContrasena).toBe(false);
    const vieja = await iniciarSesion(usuario.email, CONTRASENA_DE_PRUEBA).expect(401);
    expect(vieja.body.codigoError).toBe('CREDENCIALES_INVALIDAS');
    const nuevaSesion = await iniciarSesion(usuario.email, nueva).expect(200);
    expect(nuevaSesion.body.usuario.debeCambiarContrasena).toBe(false);
    // Solo existe el hash: la contraseña en claro no queda en ninguna parte (FR-008).
    expect(m0.usuarios.actual(usuario.id).contrasenaHash).toMatch(/^\$2[aby]\$10\$/);
    expect(JSON.stringify([...m0.usuarios.usuarios.values()])).not.toContain(nueva);
  });

  it.each([
    ['de menos de 10 caracteres', 'Corta123'],
    ['sin ningún número', 'SoloLetrasAquiMucho'],
    ['sin ninguna letra', '1234567890123'],
  ])('Contraseña débil: una nueva %s se rechaza', async (_nombre, debil) => {
    const usuario = sembrar();
    const { body } = await iniciarSesion(usuario.email).expect(200);
    const r = await cambiar(body.tokenAcceso, {
      contrasenaActual: CONTRASENA_DE_PRUEBA,
      contrasenaNueva: debil,
    }).expect(400);
    expect(r.body).toMatchObject({
      codigoError: 'CONTRASENA_DEBIL',
      mensaje: 'La contraseña debe tener al menos 10 caracteres, una letra y un número.',
    });
    // La contraseña sigue siendo la anterior.
    await iniciarSesion(usuario.email).expect(200);
  });

  it('con la contraseña actual equivocada → 400 CONTRASENA_ACTUAL_INCORRECTA', async () => {
    const usuario = sembrar();
    const { body } = await iniciarSesion(usuario.email).expect(200);
    const r = await cambiar(body.tokenAcceso, {
      contrasenaActual: 'NoEsEsta12345',
      contrasenaNueva: nueva,
    }).expect(400);
    expect(r.body).toMatchObject({
      codigoError: 'CONTRASENA_ACTUAL_INCORRECTA',
      mensaje: 'La contraseña actual no coincide.',
    });
  });

  it('sin token → 401, y sin los dos campos → 400 DATOS_INVALIDOS', async () => {
    await request(m0.url)
      .post('/auth/cambiar-contrasena')
      .send({ contrasenaActual: 'a', contrasenaNueva: 'b' })
      .expect(401);
    const { body } = await iniciarSesion(sembrar().email).expect(200);
    const r = await cambiar(body.tokenAcceso, {}).expect(400);
    expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
  });
});

describe('Casos límite', () => {
  it('el correo se compara sin distinguir mayúsculas y sin espacios al inicio o al final', async () => {
    const usuario = sembrar();
    const raro = `  ${usuario.email.toUpperCase()}\t `;
    const r = await iniciarSesion(raro).expect(200);
    expect(r.body.usuario.usuarioId).toBe(usuario.id);
  });

  it('un usuario desactivado con sesión vigente conserva el acceso hasta que vence; el siguiente inicio de sesión se rechaza', async () => {
    const usuario = sembrar();
    const { body } = await iniciarSesion(usuario.email).expect(200);
    m0.usuarios.agregar(crearUsuarioDePrueba({ ...datosDe(usuario), activo: false }));

    await yo(body.tokenAcceso).expect(200);
    const r = await iniciarSesion(usuario.email).expect(401);
    expect(r.body.codigoError).toBe('USUARIO_INACTIVO');
  });

  it('un superadministrador no tiene clínica ni sedes: su sesión lo dice y /auth/yo responde', async () => {
    const admin = sembrar({ clinica: null, roles: ['SUPERADMIN'], sedes: [] });
    const r = await iniciarSesion(admin.email).expect(200);
    expect(r.body.usuario).toMatchObject({ clinicaId: null, roles: ['SUPERADMIN'], sedes: [] });
    const claims = decodeJwt(r.body.tokenAcceso);
    expect(claims).not.toHaveProperty('clinicaId');
    expect(claims).toMatchObject({
      roles: ['SUPERADMIN'],
      sedes: [],
      zonaHoraria: 'America/Bogota',
    });
    const datos = await yo(r.body.tokenAcceso).expect(200);
    expect(datos.body).toMatchObject({ clinicaId: null, roles: ['SUPERADMIN'], sedes: [] });
  });

  it('cerrar sesión revoca la sesión de navegador; los tokens ya entregados vencen solos', async () => {
    const usuario = sembrar();
    const login = await iniciarSesion(usuario.email).expect(200);
    const cookie = parCookie(login);
    const autorizar = () =>
      request(m0.url)
        .get('/auth/autorizar')
        .query({ volverA: `${APP_M1}/` })
        .set('Cookie', cookie);
    expect((await autorizar().expect(302)).headers.location).toContain('codigo=');

    const cierre = await request(m0.url)
      .post('/auth/cerrar-sesion')
      .set('Authorization', `Bearer ${login.body.tokenAcceso}`)
      .set('Cookie', cookie)
      .expect(204);
    expect(cookieDe(cierre)).toMatch(/^vet_sso=;/);
    expect(cookieDe(cierre)).toMatch(/Expires=Thu, 01 Jan 1970/);

    expect((await autorizar().expect(302)).headers.location).toContain(URL_LOGIN_M0);
    await yo(login.body.tokenAcceso).expect(200);
  });

  it('cerrar sesión con la cookie de otro usuario no la revoca', async () => {
    const ana = sembrar();
    const beto = sembrar();
    const loginAna = await iniciarSesion(ana.email).expect(200);
    const loginBeto = await iniciarSesion(beto.email).expect(200);
    await request(m0.url)
      .post('/auth/cerrar-sesion')
      .set('Authorization', `Bearer ${loginBeto.body.tokenAcceso}`)
      .set('Cookie', parCookie(loginAna))
      .expect(204);
    const r = await request(m0.url)
      .get('/auth/autorizar')
      .query({ volverA: `${APP_M1}/` })
      .set('Cookie', parCookie(loginAna))
      .expect(302);
    expect(r.headers.location).toContain('codigo=');
  });

  it('cerrar sesión sin token → 401', async () => {
    await request(m0.url).post('/auth/cerrar-sesion').expect(401);
  });
});

describe('Calidad no funcional', () => {
  it('NFR-002: el inicio de sesión responde en menos de 500 ms (p95), con bcrypt de costo 10', async () => {
    const usuario = sembrar();
    const tiempos: number[] = [];
    for (let i = 0; i < 20; i += 1) {
      const inicio = process.hrtime.bigint();
      await iniciarSesion(usuario.email).expect(200);
      tiempos.push(Number(process.hrtime.bigint() - inicio) / 1e6);
    }
    tiempos.sort((a, b) => a - b);
    expect(tiempos[Math.ceil(tiempos.length * 0.95) - 1]).toBeLessThan(500);
  });

  it('T046: Swagger documenta los siete endpoints de M0-001', async () => {
    const r = await request(m0.url).get('/docs-json').expect(200);
    expect(Object.keys(r.body.paths)).toEqual(
      expect.arrayContaining([
        '/auth/login',
        '/auth/yo',
        '/.well-known/jwks.json',
        '/auth/autorizar',
        '/auth/token',
        '/auth/cerrar-sesion',
        '/auth/cambiar-contrasena',
      ]),
    );
    const login = r.body.paths['/auth/login'].post;
    expect(Object.keys(login.responses)).toEqual(
      expect.arrayContaining(['200', '400', '401', '403']),
    );
    expect(r.body.paths['/auth/yo'].get.security).toBeDefined();
  });

  // Último de la suite: cierra la app de M0.
  it('NFR-003: si M0 se cae, las sesiones vigentes siguen funcionando en los demás módulos', async () => {
    const otro = crearOtroModulo(m0.url);
    const { body } = await iniciarSesion(sembrar().email).expect(200);
    await expect(otro.validar(body.tokenAcceso)).resolves.toHaveProperty('sub'); // descarga la clave

    await m0.app.close(); // M0 se cae
    m0Cerrada = true;
    await expect(otro.validar(body.tokenAcceso)).resolves.toHaveProperty('sub');
  });
});
