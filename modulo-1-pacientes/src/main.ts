// Feature BASE
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configurarAplicacion, configurarSwagger } from './infrastructure/config/aplicacion';
import { parsearEntorno } from './infrastructure/config/entorno';
import { MODULO } from './infrastructure/config/modulo.config';

async function arrancar(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const entorno = parsearEntorno(process.env);

  configurarAplicacion(app, entorno.corsOrigenes);
  configurarSwagger(app, `Veterinaria SaaS - ${MODULO.titulo}`, '0.1.0');

  await app.listen(entorno.puerto);
  console.log(
    `${MODULO.titulo} escuchando en http://localhost:${entorno.puerto} (Swagger en /docs)`,
  );
}

void arrancar();
