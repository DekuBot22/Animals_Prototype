// Feature BASE
// Configuración HTTP que comparten `main.ts` y las pruebas e2e: CORS desde `CORS_ORIGIN`, hooks de
// cierre ordenado y Swagger.
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function configurarAplicacion(app: INestApplication, corsOrigenes: string[] = []): void {
  if (corsOrigenes.length > 0) {
    app.enableCors({
      origin: corsOrigenes,
      exposedHeaders: ['X-Correlacion-Id'],
      allowedHeaders: ['Authorization', 'Content-Type', 'X-Sede-Id', 'X-Correlacion-Id'],
    });
  }
  app.enableShutdownHooks();
}

export function configurarSwagger(app: INestApplication, titulo: string, version: string): void {
  const documento = new DocumentBuilder()
    .setTitle(titulo)
    .setVersion(version)
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, documento));
}
