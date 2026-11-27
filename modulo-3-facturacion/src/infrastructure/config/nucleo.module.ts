// Feature BASE
// Núcleo HTTP: contexto de petición, filtro global de errores y pipe de validación.
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { ContextoPeticionMiddleware } from '../adapters/in/http/contexto/contexto-peticion.middleware';
import { ContextoPeticionService } from '../adapters/in/http/contexto/contexto-peticion.service';
import { FiltroExcepciones } from '../adapters/in/http/errores/filtro-excepciones';
import { crearPipeValidacion } from '../adapters/in/http/validacion/pipe-validacion';
import { CONTEXTO_PETICION_PORT } from '../../domain/ports/out/contexto-peticion.port';

@Module({
  providers: [
    ContextoPeticionService,
    { provide: CONTEXTO_PETICION_PORT, useExisting: ContextoPeticionService },
    { provide: APP_FILTER, useClass: FiltroExcepciones },
    { provide: APP_PIPE, useFactory: crearPipeValidacion },
  ],
  exports: [ContextoPeticionService, CONTEXTO_PETICION_PORT],
})
export class NucleoModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(ContextoPeticionMiddleware).forRoutes('*');
  }
}
