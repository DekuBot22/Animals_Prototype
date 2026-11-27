// Feature BASE
// Variables de entorno: carga `.env`, valida al arrancar (falla con un mensaje claro) y expone el
// `Entorno` tipado.
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ENTORNO, parsearEntorno } from './entorno';
import { MODULO } from './modulo.config';
import { CONFIGURACION_MODULO } from '../adapters/out/messaging/outbox.repository';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (env: Record<string, unknown>) => {
        parsearEntorno(env as Record<string, string | undefined>);
        return env;
      },
    }),
  ],
  providers: [
    { provide: ENTORNO, useFactory: () => parsearEntorno(process.env) },
    { provide: CONFIGURACION_MODULO, useValue: MODULO },
  ],
  exports: [ENTORNO, CONFIGURACION_MODULO],
})
export class ConfiguracionModule {}
