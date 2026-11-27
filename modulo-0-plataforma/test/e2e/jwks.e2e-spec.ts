// Feature BASE
// Validación con PLATAFORMA_JWKS_URL: un servidor JWKS local (como el de M0) con dos claves,
// búsqueda por `kid` y caché.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { crearAppE2e, entornoDePrueba } from '../support/app-e2e';
import { claimsBase, firmarToken, generarParRsa, jwkDe } from '../support/tokens';

const claveVigente = generarParRsa('vigente');
const claveNueva = generarParRsa('nueva');
const claveAjena = generarParRsa('vigente'); // mismo kid que la vigente, otra clave

let jwks: Server;
let peticionesAlJwks = 0;
let claves = [jwkDe(claveVigente)];
let app: NestExpressApplication;

beforeAll(async () => {
  jwks = createServer((req, res) => {
    if (req.url === '/.well-known/jwks.json') {
      peticionesAlJwks += 1;
      res
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ keys: claves }));
    } else res.writeHead(404).end();
  });
  await new Promise<void>((r) => jwks.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(jwks.address() as AddressInfo).port}/.well-known/jwks.json`;
  ({ app } = await crearAppE2e(
    entornoDePrueba({ plataformaJwksUrl: url, plataformaPublicKeyPem: undefined }),
  ));
});

afterAll(async () => {
  await app.close();
  jwks.closeAllConnections();
  await new Promise((r) => jwks.close(r));
});

const pedir = (token: string) =>
  request(app.getHttpServer()).get('/prueba/privado').set('Authorization', `Bearer ${token}`);

describe('JWKS de M0', () => {
  it('valida un token firmado con la clave publicada, elegida por kid', async () => {
    await pedir(firmarToken(claveVigente)).expect(200);
  });

  it('cachea el JWKS: no lo vuelve a pedir en cada petición', async () => {
    const antes = peticionesAlJwks;
    for (let i = 0; i < 5; i += 1) await pedir(firmarToken(claveVigente)).expect(200);
    expect(peticionesAlJwks).toBe(antes);
  });

  it('un kid que el JWKS no tiene → 401 (y después de la rotación de claves, sí)', async () => {
    await pedir(firmarToken(claveNueva)).expect(401);
    claves = [jwkDe(claveVigente), jwkDe(claveNueva)];
    await pedir(firmarToken(claveNueva, claimsBase())).expect(200);
  });

  it('el kid correcto con una firma de otra clave → 401', async () => {
    await pedir(firmarToken(claveAjena)).expect(401);
  });

  it('un token sin kid no se puede asociar a una clave del JWKS → 401', async () => {
    const sinKid = firmarToken(claveVigente, claimsBase(), { kid: null });
    await pedir(sinKid).expect(401);
  });

  it('si el JWKS no responde → 401 (no 5xx)', async () => {
    const otra = await crearAppE2e(
      entornoDePrueba({
        plataformaJwksUrl: 'http://127.0.0.1:1/jwks.json',
        plataformaPublicKeyPem: undefined,
      }),
    );
    try {
      const r = await request(otra.app.getHttpServer())
        .get('/prueba/privado')
        .set('Authorization', `Bearer ${firmarToken(claveVigente)}`)
        .expect(401);
      expect(r.body.codigoError).toBe('NO_AUTENTICADO');
    } finally {
      await otra.app.close();
    }
  });
});
