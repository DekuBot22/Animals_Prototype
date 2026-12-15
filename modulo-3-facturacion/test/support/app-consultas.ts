// Feature M3-007
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { claimsBase, firmarToken, generarParRsa } from './tokens';

interface Reemplazo {
  puerto: symbol;
  doble: object;
}

/** Arranca la app con un puerto de salida reemplazado por un doble. */
export async function appConsultas(puerto: symbol, doble: object) {
  return arrancar({ puerto, doble });
}

/**
 * Arranca la app sin reemplazar ningún puerto: Farmacia y Pacientes se consultan por HTTP real
 * contra los servidores locales que indican las dos URL (M3-007 y M3-009).
 */
export async function appConPilaCompleta(urls: { farmacia: string; pacientes: string }) {
  return arrancar(undefined, {
    FARMACIA_BASE_URL: urls.farmacia,
    PACIENTES_BASE_URL: urls.pacientes,
  });
}

async function arrancar(reemplazo?: Reemplazo, variables: Record<string, string> = {}) {
  const anterior = process.env;
  const par = generarParRsa();
  process.env = {
    ...anterior,
    DATABASE_URL: 'postgresql://u:p@localhost:5432/x',
    RABBITMQ_URL: '',
    PLATAFORMA_PUBLIC_KEY_PEM: par.publicaPem,
    PLATAFORMA_JWKS_URL: '',
    FARMACIA_BASE_URL: 'http://localhost:9',
    PACIENTES_BASE_URL: 'http://localhost:9',
    ...variables,
  };
  try {
    const { AppModule } = await import('../../src/app.module');
    const constructor = Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({});
    if (reemplazo) constructor.overrideProvider(reemplazo.puerto).useValue(reemplazo.doble);
    const modulo = await constructor.compile();
    const app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    configurarSwagger(app, MODULO.titulo, '0.1.0');
    await app.listen(0, '127.0.0.1');
    return {
      app,
      token: (rol = 'CAJERO') => 'Bearer ' + firmarToken(par, claimsBase({ roles: [rol] })),
    };
  } finally {
    process.env = anterior;
  }
}
