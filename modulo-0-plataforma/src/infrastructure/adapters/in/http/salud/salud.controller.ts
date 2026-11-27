// Feature BASE
// `/health` (público): estado de la base de datos y de RabbitMQ con `@nestjs/terminus`. Como el
// servicio nunca responde 5xx, cuando una dependencia cae contesta 424 con el detalle de terminus.
import {
  Controller,
  Get,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckError,
  HealthCheckResult,
  HealthCheckService,
  HealthIndicator,
  HealthIndicatorResult,
} from '@nestjs/terminus';
import { ApiTags } from '@nestjs/swagger';
import { Res } from '@nestjs/common';
import type { Response } from 'express';
import { Publico } from '../../../../auth/decoradores';

export interface SondaSalud {
  nombre: string;
  /** Resuelve con un texto de estado (`ok`, `desactivada`) o lanza si la dependencia no responde. */
  comprobar(): Promise<string>;
}
export const SONDAS_SALUD = Symbol('SONDAS_SALUD');

@Injectable()
export class SondaIndicador extends HealthIndicator {
  private readonly logger = new Logger(SondaIndicador.name);

  async verificar(sonda: SondaSalud): Promise<HealthIndicatorResult> {
    try {
      const estado = await sonda.comprobar();
      return this.getStatus(sonda.nombre, true, { estado });
    } catch (error) {
      // El detalle va al log; /health es público y no debe filtrar rutas ni cadenas de conexión.
      this.logger.warn(
        `${sonda.nombre} no responde: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new HealthCheckError(
        `${sonda.nombre} no responde`,
        this.getStatus(sonda.nombre, false, { mensaje: 'No responde' }),
      );
    }
  }
}

@ApiTags('salud')
@Controller('health')
export class SaludController {
  constructor(
    private readonly salud: HealthCheckService,
    private readonly indicador: SondaIndicador,
    @Inject(SONDAS_SALUD) private readonly sondas: SondaSalud[],
  ) {}

  @Publico()
  @Get()
  @HealthCheck()
  async comprobar(@Res({ passthrough: true }) res: Response): Promise<HealthCheckResult> {
    try {
      return await this.salud.check(
        this.sondas.map((sonda) => () => this.indicador.verificar(sonda)),
      );
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        res.status(424);
        return error.getResponse() as HealthCheckResult;
      }
      throw error;
    }
  }
}
