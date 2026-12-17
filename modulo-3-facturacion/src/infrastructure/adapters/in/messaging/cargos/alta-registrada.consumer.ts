// Feature M3-005
import { Inject, Injectable } from '@nestjs/common';
import type { SobreEvento } from '../../../../../domain/model/shared/sobre-evento';
import {
  LIQUIDAR_ESTANCIA_HOSPITALARIA,
  type LiquidarEstanciaHospitalariaUseCase,
} from '../../../../../domain/ports/in/cargos/liquidar-estancia-hospitalaria.use-case';
import {
  PROCESAR_EVENTO_USE_CASE,
  type ProcesarEventoUseCase,
} from '../../../../../domain/ports/in/procesar-evento.use-case';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../http/contexto/contexto-peticion.service';
import { ConexionRabbit } from '../../../out/messaging/conexion-rabbit';
import { ConsumidorBase } from '../consumidor-base';
import { leerAlta } from './leer-alta';

@Injectable()
export class AltaRegistradaConsumer extends ConsumidorBase {
  protected readonly tipoEvento = 'ALTA_REGISTRADA';
  constructor(
    conexion: ConexionRabbit,
    @Inject(PROCESAR_EVENTO_USE_CASE) procesador: ProcesarEventoUseCase,
    contexto: ContextoPeticionService,
    @Inject(LIQUIDAR_ESTANCIA_HOSPITALARIA)
    private readonly casoDeUso: LiquidarEstanciaHospitalariaUseCase,
  ) {
    super(conexion, procesador, contexto);
  }

  protected async efecto(sobre: SobreEvento, tx: ContextoTransaccion): Promise<void> {
    await this.casoDeUso.liquidar(leerAlta(sobre), tx);
  }
}
