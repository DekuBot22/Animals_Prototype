// Feature M3-013
import { Inject, Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  TRANSMITIR_FACTURA_ELECTRONICA,
  type TransmitirFacturaElectronicaUseCase,
} from '../../../../domain/ports/in/facturas/transmitir-factura-electronica.use-case';
import type { ConfiguracionTransmision } from '../../../config/entorno';
export const CONFIGURACION_FE = Symbol('CONFIGURACION_FE');
@Injectable()
export class TransmisionFeJob {
  constructor(
    @Inject(CONFIGURACION_FE) private readonly config: ConfiguracionTransmision,
    @Inject(TRANSMITIR_FACTURA_ELECTRONICA)
    private readonly servicio: TransmitirFacturaElectronicaUseCase,
  ) {}
  @Cron('* * * * *')
  async ejecutar() {
    if (this.config.activa) await this.servicio.procesar();
  }
}
