// Feature BASE
// Feature M1-012
// Configuración HTTP que comparten `main.ts` y las pruebas e2e: CORS desde `CORS_ORIGIN`, hooks de
// cierre ordenado y Swagger.
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/**
 * Límite del cuerpo JSON: 1 MB (Express trae 100 KB). Lo necesita, por ejemplo, la firma del
 * consentimiento de M1-012 (un PNG de 200 KB pesa unos 273 KB en base64). Un cuerpo mayor responde
 * 400 DATOS_INVALIDOS, nunca 413 ni 5xx.
 */
export const LIMITE_CUERPO_JSON = '1mb';

export function configurarAplicacion(app: INestApplication, corsOrigenes: string[] = []): void {
  (app as NestExpressApplication).useBodyParser('json', { limit: LIMITE_CUERPO_JSON });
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
