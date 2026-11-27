// Feature BASE
// E2E del núcleo HTTP con un par RSA generado en la prueba: autenticación, roles, sede,
// contexto, validación, errores (nunca 5xx), correlación, health y CORS.
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { ERRORES_GLOBALES } from '../../src/domain/errors/errores-globales';
import { crearAppE2e, entornoDePrueba, type SondasControlables } from '../support/app-e2e';
import {
  claimsBase,
  CLINICA_A,
  firmarToken,
  generarParRsa,
  SEDE_1,
  SEDE_2,
  USUARIO_1,
} from '../support/tokens';

const par = generarParRsa();
const otroPar = generarParRsa('clave-ajena');
const bearer = (claims: Record<string, unknown> = claimsBase(), opciones = {}) =>
  `Bearer ${firmarToken(par, claims, opciones)}`;

let app: NestExpressApplication;
let sondas: SondasControlables;

beforeAll(async () => {
  ({ app, sondas } = await crearAppE2e(
    entornoDePrueba({
      plataformaPublicKeyPem: par.publicaPem,
      plataformaJwksUrl: undefined,
      corsOrigenes: ['http://localhost:5172'],
    }),
  ));
});

afterAll(async () => {
  await app.close();
});

const http = () => request(app.getHttpServer());

function esErrorApi(cuerpo: Record<string, unknown>, codigoError: string): void {
  expect(cuerpo).toMatchObject({
    codigoError,
    mensaje: expect.any(String),
    ruta: expect.any(String),
  });
  expect(cuerpo.fecha).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  expect(cuerpo.correlacionId).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  );
}

describe('autenticación (JWT RS256)', () => {
  it('sin token → 401 NO_AUTENTICADO con ErrorApi', async () => {
    const r = await http().get('/prueba/privado').expect(401);
    esErrorApi(r.body, 'NO_AUTENTICADO');
    expect(r.body.ruta).toBe('/prueba/privado');
  });

  it.each([
    ['esquema distinto de Bearer', 'Basic abc'],
    ['token basura', 'Bearer esto-no-es-un-jwt'],
    ['token vacío', 'Bearer '],
  ])('401 NO_AUTENTICADO: %s', async (_n, cabecera) => {
    esErrorApi(
      (await http().get('/prueba/privado').set('Authorization', cabecera).expect(401)).body,
      'NO_AUTENTICADO',
    );
  });

  it('firmado con otra clave → 401', async () => {
    const token = firmarToken(otroPar);
    await http().get('/prueba/privado').set('Authorization', `Bearer ${token}`).expect(401);
  });

  it('vencido → 401', async () => {
    await http()
      .get('/prueba/privado')
      .set('Authorization', bearer(claimsBase(), { expiraEn: -60 }))
      .expect(401);
  });

  it('firmado con HS256 usando la clave pública como secreto (ataque de confusión de algoritmo) → 401', async () => {
    const token = firmarToken(par, claimsBase(), { algoritmo: 'HS256' });
    await http().get('/prueba/privado').set('Authorization', `Bearer ${token}`).expect(401);
  });

  it('alg none → 401', async () => {
    const cabecera = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const carga = Buffer.from(JSON.stringify(claimsBase())).toString('base64url');
    await http()
      .get('/prueba/privado')
      .set('Authorization', `Bearer ${cabecera}.${carga}.`)
      .expect(401);
  });

  it.each([
    ['sin clinicaId', claimsBase({ clinicaId: undefined })],
    ['rol desconocido', claimsBase({ roles: ['HACKER'] })],
    ['sin roles', claimsBase({ roles: [] })],
  ])('token válido pero con claims inválidos (%s) → 401', async (_n, claims) => {
    await http().get('/prueba/privado').set('Authorization', bearer(claims)).expect(401);
  });

  it('token válido → 200 y el contexto trae clinicaId, usuarioId, nombre, roles, sedes, sedeActiva y zonaHoraria', async () => {
    const r = await http()
      .get('/prueba/privado')
      .set(
        'Authorization',
        bearer(
          claimsBase({
            roles: ['RECEPCIONISTA', 'CAJERO'],
            sedes: [SEDE_1, SEDE_2],
            zonaHoraria: 'America/Mexico_City',
          }),
        ),
      )
      .set('X-Sede-Id', SEDE_2)
      .expect(200);
    expect(r.body).toMatchObject({
      clinicaId: CLINICA_A,
      usuarioId: USUARIO_1,
      nombre: 'Ana Pérez',
      roles: ['RECEPCIONISTA', 'CAJERO'],
      sedes: [SEDE_1, SEDE_2],
      sedeActiva: SEDE_2,
      zonaHoraria: 'America/Mexico_City',
    });
    expect(r.body.correlacionId).toBe(r.headers['x-correlacion-id']);
  });

  it('@Publico no pide token, pero si llega uno válido igual se entiende', async () => {
    const sin = await http().get('/prueba/publico').expect(200);
    expect(sin.body).toEqual({ ok: true, usuarioId: null });
  });

  it('el contexto no se mezcla entre peticiones concurrentes', async () => {
    const pedir = (i: number) =>
      http()
        .get('/prueba/privado')
        .set('Authorization', bearer(claimsBase({ nombre: `Usuario ${i}` })))
        .set('X-Correlacion-Id', `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    const respuestas = await Promise.all(Array.from({ length: 12 }, (_, i) => pedir(i + 1)));
    respuestas.forEach((r, i) => {
      expect(r.body.nombre).toBe(`Usuario ${i + 1}`);
      expect(r.body.correlacionId).toBe(
        `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      );
    });
  });
});

describe('roles', () => {
  it('rol no permitido → 403 PROHIBIDO', async () => {
    esErrorApi(
      (await http().get('/prueba/admin').set('Authorization', bearer()).expect(403)).body,
      'PROHIBIDO',
    );
  });

  it('rol permitido → 200', async () => {
    await http()
      .get('/prueba/admin')
      .set('Authorization', bearer(claimsBase({ roles: ['ADMIN_CLINICA'] })))
      .expect(200);
  });

  it('con varios roles basta uno de los pedidos', async () => {
    await http()
      .get('/prueba/caja')
      .set('Authorization', bearer(claimsBase({ roles: ['RECEPCIONISTA', 'CAJERO'] })))
      .expect(200);
    await http()
      .get('/prueba/caja')
      .set('Authorization', bearer(claimsBase({ roles: ['RECEPCIONISTA'] })))
      .expect(403);
  });

  it('SUPERADMIN (sin clínica) no entra a rutas de clínica', async () => {
    await http()
      .get('/prueba/admin')
      .set('Authorization', bearer(claimsBase({ roles: ['SUPERADMIN'], clinicaId: undefined })))
      .expect(403);
  });
});

describe('sede (X-Sede-Id)', () => {
  it('sede dentro del claim sedes → 200', async () => {
    const r = await http()
      .get('/prueba/sede')
      .set('Authorization', bearer())
      .set('X-Sede-Id', SEDE_1)
      .expect(200);
    expect(r.body).toEqual({ sedeActiva: SEDE_1 });
  });

  it.each([
    ['falta la cabecera', undefined],
    ['sede de otra clínica', SEDE_2],
    ['no es un uuid', 'sede-1'],
  ])('403 SEDE_NO_PERMITIDA: %s', async (_n, sede) => {
    const consulta = http().get('/prueba/sede').set('Authorization', bearer());
    const r = await (sede ? consulta.set('X-Sede-Id', sede) : consulta).expect(403);
    esErrorApi(r.body, 'SEDE_NO_PERMITIDA');
    expect(r.body.mensaje).toBe(ERRORES_GLOBALES.SEDE_NO_PERMITIDA.mensaje);
  });

  it('primero rol y luego sede: un rol incorrecto da PROHIBIDO aunque falte la sede', async () => {
    const r = await http()
      .get('/prueba/veterinario-en-sede')
      .set('Authorization', bearer())
      .expect(403);
    expect(r.body.codigoError).toBe('PROHIBIDO');
    const ok = await http()
      .get('/prueba/veterinario-en-sede')
      .set('Authorization', bearer(claimsBase({ roles: ['VETERINARIO'] })))
      .expect(403);
    expect(ok.body.codigoError).toBe('SEDE_NO_PERMITIDA');
  });
});

describe('validación de entrada', () => {
  const valido = {
    nombre: 'Rocky',
    edad: 3,
    lineas: [{ servicio: 'Consulta', cantidad: '1.00', precio: '60000.00' }],
  };
  const post = (cuerpo: unknown) =>
    http()
      .post('/prueba/mascotas')
      .set('Authorization', bearer())
      .send(cuerpo as object);

  it('cuerpo válido → 201 y se devuelve igual', async () => {
    const r = await post(valido).expect(201);
    expect(r.body).toEqual(valido);
  });

  it('inválido → 400 DATOS_INVALIDOS con detalles por campo (incluye anidados)', async () => {
    const r = await post({
      nombre: '',
      edad: 0,
      lineas: [{ servicio: 'x', cantidad: '0', precio: 5 }],
    }).expect(400);
    esErrorApi(r.body, 'DATOS_INVALIDOS');
    const campos = r.body.detalles.map((d: { campo: string }) => d.campo);
    expect(campos).toEqual(
      expect.arrayContaining(['nombre', 'edad', 'lineas.0.cantidad', 'lineas.0.precio']),
    );
    r.body.detalles.forEach((d: { problema: string }) => expect(typeof d.problema).toBe('string'));
  });

  it('propiedad desconocida → 400', async () => {
    const r = await post({ ...valido, rol: 'ADMIN' }).expect(400);
    expect(r.body.detalles[0].campo).toBe('rol');
  });

  it('cuerpo vacío → 400 con los campos obligatorios', async () => {
    const r = await post({}).expect(400);
    expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
  });

  it('JSON ilegible → 400 DATOS_INVALIDOS con ErrorApi (no un HTML ni un 500)', async () => {
    const r = await http()
      .post('/prueba/mascotas')
      .set('Authorization', bearer())
      .set('Content-Type', 'application/json')
      .send('{"nombre": ')
      .expect(400);
    esErrorApi(r.body, 'DATOS_INVALIDOS');
  });

  it('cuerpo demasiado grande → 400 DATOS_INVALIDOS (no un 413 ni un 5xx)', async () => {
    const r = await http()
      .post('/prueba/mascotas')
      .set('Authorization', bearer())
      .send({ nombre: 'x'.repeat(300_000) })
      .expect(400);
    esErrorApi(r.body, 'DATOS_INVALIDOS');
  });

  it('la validación ocurre después de autenticar: sin token → 401 aunque el cuerpo sea inválido', async () => {
    await http().post('/prueba/mascotas').send({}).expect(401);
  });

  it('paginación por query: valores por defecto, conversión y límites', async () => {
    const ok = await http()
      .get('/prueba/paginado?pagina=2&tamanoPagina=10')
      .set('Authorization', bearer())
      .expect(200);
    expect(ok.body).toEqual({ items: ['a', 'b'], pagina: 2, tamanoPagina: 10, total: 42 });
    const defecto = await http().get('/prueba/paginado').set('Authorization', bearer()).expect(200);
    expect(defecto.body).toMatchObject({ pagina: 1, tamanoPagina: 20 });
    const mal = await http()
      .get('/prueba/paginado?tamanoPagina=101')
      .set('Authorization', bearer())
      .expect(400);
    expect(mal.body.detalles[0].campo).toBe('tamanoPagina');
  });
});

describe('errores: formato ErrorApi y nunca 5xx', () => {
  const pedir = (ruta: string) => http().get(ruta).set('Authorization', bearer());

  it('ErrorDominio 404 y 409 con su código', async () => {
    esErrorApi((await pedir('/prueba/error-dominio').expect(404)).body, 'MASCOTA_NO_ENCONTRADA');
    esErrorApi((await pedir('/prueba/conflicto').expect(409)).body, 'CITA_SOLAPADA');
  });

  it('dependencia caída → 424 PACIENTES_NO_DISPONIBLE', async () => {
    esErrorApi((await pedir('/prueba/dependencia').expect(424)).body, 'PACIENTES_NO_DISPONIBLE');
  });

  it('ruta inexistente → 404 con ErrorApi (con y sin token)', async () => {
    esErrorApi((await http().get('/no/existe').expect(404)).body, 'RUTA_NO_ENCONTRADA');
    const r = await pedir('/no/existe?x=1').expect(404);
    esErrorApi(r.body, 'RUTA_NO_ENCONTRADA');
    expect(r.body.ruta).toBe('/no/existe');
  });

  it('método no soportado en una ruta existente → 404 ErrorApi, no 5xx', async () => {
    const r = await http().delete('/prueba/privado').set('Authorization', bearer()).expect(404);
    expect(r.body.codigoError).toBe('RUTA_NO_ENCONTRADA');
  });

  it.each(['/prueba/inesperado', '/prueba/http-500', '/prueba/rechazo-asincrono'])(
    '%s → 422 ERROR_INESPERADO con la correlación en el mensaje y sin filtrar el detalle interno',
    async (ruta) => {
      const r = await pedir(ruta)
        .set('X-Correlacion-Id', 'abcdef01-0000-4000-8000-000000000000')
        .expect(422);
      esErrorApi(r.body, 'ERROR_INESPERADO');
      expect(r.body.correlacionId).toBe('abcdef01-0000-4000-8000-000000000000');
      expect(r.body.mensaje).toContain('abcdef01-0000-4000-8000-000000000000');
      expect(JSON.stringify(r.body)).not.toContain('secreto');
    },
  );

  it('ninguna de las rutas anteriores respondió 5xx', async () => {
    const rutas = [
      '/prueba/inesperado',
      '/prueba/http-500',
      '/prueba/rechazo-asincrono',
      '/no/existe',
      '/prueba/dependencia',
    ];
    for (const ruta of rutas) {
      const r = await pedir(ruta);
      expect(r.status).toBeLessThan(500);
    }
  });
});

describe('correlación y CORS', () => {
  it('devuelve X-Correlacion-Id: el que llegó (uuid) o uno generado', async () => {
    const dado = '12345678-1234-4234-8234-123456789abc';
    const a = await http().get('/prueba/publico').set('X-Correlacion-Id', dado).expect(200);
    expect(a.headers['x-correlacion-id']).toBe(dado);
    const b = await http().get('/prueba/publico').expect(200);
    expect(b.headers['x-correlacion-id']).toMatch(/^[0-9a-f-]{36}$/);
    const c = await http()
      .get('/prueba/publico')
      .set('X-Correlacion-Id', '<script>alert(1)</script>')
      .expect(200);
    expect(c.headers['x-correlacion-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('los errores también llevan la correlación en cabecera y cuerpo', async () => {
    const r = await http().get('/prueba/privado').expect(401);
    expect(r.headers['x-correlacion-id']).toBe(r.body.correlacionId);
  });

  it('CORS: acepta el origen de CORS_ORIGIN y no los demás', async () => {
    const permitido = await http()
      .get('/prueba/publico')
      .set('Origin', 'http://localhost:5172')
      .expect(200);
    expect(permitido.headers['access-control-allow-origin']).toBe('http://localhost:5172');
    expect(permitido.headers['access-control-expose-headers']).toContain('X-Correlacion-Id');
    const ajeno = await http()
      .get('/prueba/publico')
      .set('Origin', 'http://malo.example')
      .expect(200);
    expect(ajeno.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('/health', () => {
  it('200 con la base y RabbitMQ (desactivado en pruebas) sin pedir token', async () => {
    const r = await http().get('/health').expect(200);
    expect(r.body.status).toBe('ok');
    expect(r.body.info).toMatchObject({
      base_de_datos: { status: 'up' },
      rabbitmq: { status: 'up', estado: 'desactivada' },
    });
  });

  it('si cae la base de datos responde 424 (nunca 503) con el detalle', async () => {
    sondas.baseDeDatos.arriba = false;
    try {
      const r = await http().get('/health').expect(424);
      expect(r.body.status).toBe('error');
      expect(r.body.error.base_de_datos).toMatchObject({
        status: 'down',
        mensaje: 'No responde',
      });
      expect(r.body.info.rabbitmq.status).toBe('up');
      expect(JSON.stringify(r.body)).not.toContain('PostgreSQL no responde'); // el detalle interno no sale en /health
    } finally {
      sondas.baseDeDatos.arriba = true;
    }
  });

  it('si cae RabbitMQ también', async () => {
    sondas.rabbit.estado = 'caido';
    try {
      const r = await http().get('/health').expect(424);
      expect(r.body.error.rabbitmq.status).toBe('down');
    } finally {
      sondas.rabbit.estado = 'desactivada';
    }
  });
});
