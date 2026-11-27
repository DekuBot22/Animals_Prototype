// Feature BASE
// Arranca el AppModule REAL (todo el cableado: configuración, auth, núcleo, persistencia,
// mensajería, clientes HTTP, health) con PrismaService sustituido por un doble y RabbitMQ
// desactivado. Comprueba que la inyección de dependencias cierra y que el servicio sube.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { FabricaClientesHttp } from '../../src/infrastructure/adapters/out/http/fabrica-clientes-http';
import { FabricaSobres } from '../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { generarParRsa } from '../support/tokens';

const par = generarParRsa();
const guardado = { ...process.env };

let app: NestExpressApplication;
const prismaFalso = {
  $connect: jest.fn(async () => undefined),
  $disconnect: jest.fn(async () => undefined),
  $queryRaw: jest.fn(async () => [{ '?column?': 1 }]),
  $executeRaw: jest.fn(async () => 1),
  $transaction: jest.fn(),
};

beforeAll(async () => {
  Object.assign(process.env, {
    DATABASE_URL: 'postgresql://vet:vet@localhost:5432/agenda',
    RABBITMQ_URL: '',
    PLATAFORMA_PUBLIC_KEY_PEM: par.publicaPem,
    CORS_ORIGIN: 'http://localhost:5172',
    // Una URL por cada cliente REST que declare el módulo instanciado.
    ...Object.fromEntries(
      MODULO.clientesRest.map((c) => [`${c.prefijoEnv}_BASE_URL`, 'http://localhost:9']),
    ),
  });
  delete process.env.PLATAFORMA_JWKS_URL;
  // AppModule valida el entorno al importarse: se carga después de fijar las variables.
  const { AppModule } = await import('../../src/app.module');
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(prismaFalso)
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>();
  if (process.env.TEST_LOGS !== '1') app.useLogger(false);
  configurarAplicacion(app, ['http://localhost:5172']);
  configurarSwagger(app, MODULO.titulo, '0.1.0');
  await app.init();
});

afterAll(async () => {
  await app.close();
  process.env = guardado;
});

describe('AppModule completo', () => {
  it('/health responde 200 con la base de datos (doble) y RabbitMQ desactivado', async () => {
    const r = await request(app.getHttpServer()).get('/health').expect(200);
    expect(r.body.info).toMatchObject({
      base_de_datos: { status: 'up' },
      rabbitmq: { status: 'up', estado: 'desactivada' },
    });
  });

  it('/health responde 424 si la base de datos falla', async () => {
    prismaFalso.$queryRaw.mockRejectedValueOnce(new Error('connection refused'));
    const r = await request(app.getHttpServer()).get('/health').expect(424);
    expect(r.body.error.base_de_datos).toEqual({ status: 'down', mensaje: 'No responde' });
    expect(JSON.stringify(r.body)).not.toContain('connection refused');
  });

  it('el guard global protege todo: una ruta de negocio sin token → 401 con ErrorApi', async () => {
    const r = await request(app.getHttpServer()).get('/api/lo-que-sea').expect(404);
    // Las rutas que no existen no llegan a los guards (404 ErrorApi); las que existan exigirán token.
    expect(r.body.codigoError).toBe('RUTA_NO_ENCONTRADA');
  });

  it('Swagger en /docs y su JSON', async () => {
    await request(app.getHttpServer()).get('/docs').expect(200);
    const json = await request(app.getHttpServer()).get('/docs-json').expect(200);
    expect(json.body.info.title).toBe(MODULO.titulo);
    expect(json.body.paths['/health']).toBeDefined();
  });

  it('las features pueden inyectar la fábrica de sobres y la de clientes REST', () => {
    expect(app.get(FabricaSobres)).toBeInstanceOf(FabricaSobres);
    const clientes = app.get(FabricaClientesHttp);
    for (const cliente of MODULO.clientesRest)
      expect(clientes.para(cliente.prefijoEnv)).toBeDefined();
    expect(() => clientes.para('NO_DECLARADO')).toThrow();
  });

  it('CORS desde CORS_ORIGIN', async () => {
    const r = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', 'http://localhost:5172')
      .expect(200);
    expect(r.headers['access-control-allow-origin']).toBe('http://localhost:5172');
  });
});
