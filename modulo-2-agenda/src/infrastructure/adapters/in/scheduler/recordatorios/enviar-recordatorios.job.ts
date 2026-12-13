// Feature M2-017
import { Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { EnviarRecordatoriosUseCase } from '../../../../../domain/ports/in/recordatorios/enviar-recordatorios.use-case';

export const CRON_RECORDATORIOS = 'enviar-recordatorios';

export class EnviarRecordatoriosJob {
  private readonly logger = new Logger(EnviarRecordatoriosJob.name);
  private enCurso = false;

  constructor(private readonly enviarRecordatorios: EnviarRecordatoriosUseCase) {}

  @Cron('*/15 * * * *', { name: CRON_RECORDATORIOS })
  async ejecutar(): Promise<void> {
    if (this.enCurso) return;
    this.enCurso = true;
    try {
      const { mensajesFallidos, primerError } = await this.enviarRecordatorios.ejecutar();
      if (mensajesFallidos > 0) {
        this.logger.error({
          mensaje: 'Fallaron mensajes durante el envío de recordatorios.',
          mensajesFallidos,
          primerError,
        });
      }
    } catch {
      this.logger.error('Falló el proceso de envío de recordatorios.');
    } finally {
      this.enCurso = false;
    }
  }
}
