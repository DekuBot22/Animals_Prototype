// Feature BASE
// Feature M3-001
// Feature M3-002
// Feature M3-003
// Variables de entorno: carga `.env`, valida al arrancar (falla con un mensaje claro) y expone el
// `Entorno` tipado.
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ENTORNO, parsearEntorno } from './entorno';
import { MODULO } from './modulo.config';
import { CONFIGURACION_MODULO } from '../adapters/out/messaging/outbox.repository';
import { ConfigurarImpuestosYFacturacionService } from '../../application/services/configuracion/configurar-impuestos-y-facturacion.service';
import { NumeracionService } from '../../application/services/configuracion/numeracion.service';
import { TarifasImpuestoService } from '../../application/services/configuracion/tarifas-impuesto.service';
import { CONFIGURAR_IMPUESTOS_Y_FACTURACION } from '../../domain/ports/in/configuracion/configurar-impuestos-y-facturacion.use-case';
import {
  CONFIGURACION_FISCAL_REPOSITORY,
  type ConfiguracionFiscalRepositoryPort,
} from '../../domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import {
  RESOLUCION_NUMERACION_REPOSITORY,
  type ResolucionNumeracionRepositoryPort,
} from '../../domain/ports/out/configuracion/resolucion-numeracion.repository.port';
import {
  TARIFA_IMPUESTO_REPOSITORY,
  type TarifaImpuestoRepositoryPort,
} from '../../domain/ports/out/configuracion/tarifa-impuesto.repository.port';
import {
  CONTEXTO_PETICION_PORT,
  type ContextoPeticionPort,
} from '../../domain/ports/out/contexto-peticion.port';
import { RELOJ_PORT, type RelojPort } from '../../domain/ports/out/reloj.port';
import { TRANSACCION_PORT, type TransaccionPort } from '../../domain/ports/out/transaccion.port';
import { ConfigurarImpuestosYFacturacionController } from '../adapters/in/http/configuracion/configurar-impuestos-y-facturacion.controller';
import { PrismaConfiguracionFiscalRepository } from '../adapters/out/persistence/configuracion/prisma-configuracion-fiscal.repository';
import { PrismaResolucionNumeracionRepository } from '../adapters/out/persistence/configuracion/prisma-resolucion-numeracion.repository';
import { PrismaTarifaImpuestoRepository } from '../adapters/out/persistence/configuracion/prisma-tarifa-impuesto.repository';
import { NucleoModule } from './nucleo.module';
import { PersistenciaModule } from './persistencia.module';
import { ConfigurarRecargosService } from '../../application/services/configuracion/configurar-recargos.service';
import { RecargosService } from '../../application/services/configuracion/recargos.service';
import { CONFIGURAR_RECARGOS } from '../../domain/ports/in/configuracion/configurar-recargos.use-case';
import {
  REGLA_RECARGO_REPOSITORY,
  type ReglaRecargoRepositoryPort,
} from '../../domain/ports/out/configuracion/regla-recargo.repository.port';
import {
  CALENDARIO_FESTIVOS_PORT,
  type CalendarioFestivosPort,
} from '../../domain/ports/out/configuracion/calendario-festivos.port';
import { ConfigurarRecargosController } from '../adapters/in/http/configuracion/configurar-recargos.controller';
import { PrismaReglaRecargoRepository } from '../adapters/out/persistence/configuracion/prisma-regla-recargo.repository';
import { GestionarCalendarioDeFestivosService } from '../../application/services/configuracion/gestionar-calendario-de-festivos.service';
import { GESTIONAR_CALENDARIO_DE_FESTIVOS } from '../../domain/ports/in/configuracion/gestionar-calendario-de-festivos.use-case';
import {
  FESTIVO_REPOSITORY,
  type FestivoRepositoryPort,
} from '../../domain/ports/out/configuracion/festivo.repository.port';
import { GestionarCalendarioDeFestivosController } from '../adapters/in/http/configuracion/gestionar-calendario-de-festivos.controller';
import { PrismaFestivoRepository } from '../adapters/out/persistence/configuracion/prisma-festivo.repository';

const dependenciasFiscales = [
  CONTEXTO_PETICION_PORT,
  CONFIGURACION_FISCAL_REPOSITORY,
  TARIFA_IMPUESTO_REPOSITORY,
  RESOLUCION_NUMERACION_REPOSITORY,
  TRANSACCION_PORT,
  RELOJ_PORT,
];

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
    NucleoModule,
    PersistenciaModule,
  ],
  controllers: [
    ConfigurarImpuestosYFacturacionController,
    ConfigurarRecargosController,
    GestionarCalendarioDeFestivosController,
  ],
  providers: [
    { provide: REGLA_RECARGO_REPOSITORY, useClass: PrismaReglaRecargoRepository },
    { provide: FESTIVO_REPOSITORY, useClass: PrismaFestivoRepository },
    { provide: CALENDARIO_FESTIVOS_PORT, useExisting: FESTIVO_REPOSITORY },
    {
      provide: GESTIONAR_CALENDARIO_DE_FESTIVOS,
      inject: [CONTEXTO_PETICION_PORT, FESTIVO_REPOSITORY, TRANSACCION_PORT],
      useFactory: (
        contexto: ContextoPeticionPort,
        festivos: FestivoRepositoryPort,
        transaccion: TransaccionPort,
      ) => new GestionarCalendarioDeFestivosService(contexto, festivos, transaccion),
    },
    {
      provide: RecargosService,
      inject: [REGLA_RECARGO_REPOSITORY, CALENDARIO_FESTIVOS_PORT, TRANSACCION_PORT],
      useFactory: (
        reglas: ReglaRecargoRepositoryPort,
        calendario: CalendarioFestivosPort,
        transaccion: TransaccionPort,
      ) => new RecargosService(reglas, calendario, transaccion),
    },
    {
      provide: CONFIGURAR_RECARGOS,
      inject: [CONTEXTO_PETICION_PORT, REGLA_RECARGO_REPOSITORY, TRANSACCION_PORT, RecargosService],
      useFactory: (
        contexto: ContextoPeticionPort,
        reglas: ReglaRecargoRepositoryPort,
        transaccion: TransaccionPort,
        recargos: RecargosService,
      ) => new ConfigurarRecargosService(contexto, reglas, transaccion, recargos),
    },
    { provide: ENTORNO, useFactory: () => parsearEntorno(process.env) },
    { provide: CONFIGURACION_MODULO, useValue: MODULO },
    { provide: RELOJ_PORT, useValue: { ahora: () => new Date() } satisfies RelojPort },
    { provide: CONFIGURACION_FISCAL_REPOSITORY, useClass: PrismaConfiguracionFiscalRepository },
    { provide: TARIFA_IMPUESTO_REPOSITORY, useClass: PrismaTarifaImpuestoRepository },
    { provide: RESOLUCION_NUMERACION_REPOSITORY, useClass: PrismaResolucionNumeracionRepository },
    {
      provide: CONFIGURAR_IMPUESTOS_Y_FACTURACION,
      inject: dependenciasFiscales,
      useFactory: (
        contexto: ContextoPeticionPort,
        emisores: ConfiguracionFiscalRepositoryPort,
        tarifas: TarifaImpuestoRepositoryPort,
        numeraciones: ResolucionNumeracionRepositoryPort,
        transaccion: TransaccionPort,
        reloj: RelojPort,
      ) =>
        new ConfigurarImpuestosYFacturacionService(
          contexto,
          emisores,
          tarifas,
          numeraciones,
          transaccion,
          reloj,
        ),
    },
    {
      provide: TarifasImpuestoService,
      inject: dependenciasFiscales,
      useFactory: (
        contexto: ContextoPeticionPort,
        emisores: ConfiguracionFiscalRepositoryPort,
        tarifas: TarifaImpuestoRepositoryPort,
        numeraciones: ResolucionNumeracionRepositoryPort,
        transaccion: TransaccionPort,
        reloj: RelojPort,
      ) =>
        new TarifasImpuestoService(contexto, emisores, tarifas, numeraciones, transaccion, reloj),
    },
    {
      provide: NumeracionService,
      inject: [RESOLUCION_NUMERACION_REPOSITORY, CONTEXTO_PETICION_PORT],
      useFactory: (
        numeraciones: ResolucionNumeracionRepositoryPort,
        contexto: ContextoPeticionPort,
      ) => new NumeracionService(numeraciones, contexto),
    },
  ],
  exports: [
    ENTORNO,
    CONFIGURACION_MODULO,
    RELOJ_PORT,
    TarifasImpuestoService,
    NumeracionService,
    RecargosService,
  ],
})
export class ConfiguracionModule {}
