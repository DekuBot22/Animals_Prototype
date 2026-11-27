// Feature BASE
// Proceso con reloj: cada segundo corre un ciclo del relevo del outbox (`@nestjs/schedule`).
// Los ciclos no se solapan en una misma instancia; entre instancias, `SKIP LOCKED` lo resuelve.
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import {
  RELEVO_OUTBOX_USE_CASE,
  type RelevoOutboxUseCase,
} from '../../../../domain/ports/in/relevo-outbox.use-case';
import { MODULO } from '../../../config/modulo.config';
import type { ConfiguracionModulo } from '../../../config/modulo.config.tipos';
import { usaOutbox } from '../../../config/modulo.utilidades';
import { ConexionRabbit } from '../../out/messaging/conexion-rabbit';
import { CONFIGURACION_MODULO } from '../../out/messaging/outbox.repository';

export const INTERVALO_RELEVO_MS = 1_000;

@Injectable()
export class RelevoOutboxScheduler {
  private readonly logger = new Logger(RelevoOutboxScheduler.name);
  private enCurso = false;

  constructor(
    @Inject(RELEVO_OUTBOX_USE_CASE) private readonly relevo: RelevoOutboxUseCase,
    private readonly conexion: ConexionRabbit,
    @Optional() @Inject(CONFIGURACION_MODULO) private readonly modulo: ConfiguracionModulo = MODULO,
  ) {}

  @Interval(INTERVALO_RELEVO_MS)
  async ciclo(): Promise<void> {
    if (this.enCurso || !usaOutbox(this.modulo)) return;
    if (this.conexion.estaDesactivada() || !this.conexion.estaConectada()) return;
    this.enCurso = true;
    try {
      const { publicados, fallidos } = await this.relevo.ejecutarCiclo();
      if (publicados > 0) this.logger.debug(`Outbox: ${publicados} publicados`);
      if (fallidos > 0)
        this.logger.warn(`Outbox: ${fallidos} fallo(s); se reintenta en el próximo ciclo`);
    } catch (error) {
      this.logger.error(`Ciclo del outbox falló: ${String(error)}`);
    } finally {
      this.enCurso = false;
    }
  }
}
