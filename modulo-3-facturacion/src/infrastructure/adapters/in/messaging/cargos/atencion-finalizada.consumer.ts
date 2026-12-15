// Feature M3-004
import { Inject, Injectable } from '@nestjs/common';
import type { SobreEvento } from '../../../../../domain/model/shared/sobre-evento';
import {
  REGISTRAR_CARGOS_DE_LA_ATENCION,
  type RegistrarCargosDeLaAtencionUseCase,
} from '../../../../../domain/ports/in/cargos/registrar-cargos-de-la-atencion.use-case';
import {
  PROCESAR_EVENTO_USE_CASE,
  type ProcesarEventoUseCase,
} from '../../../../../domain/ports/in/procesar-evento.use-case';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../http/contexto/contexto-peticion.service';
import { ConexionRabbit } from '../../../out/messaging/conexion-rabbit';
import { ConsumidorBase } from '../consumidor-base';
import { leerAtencion } from './leer-atencion';

@Injectable()
export class AtencionFinalizadaConsumer extends ConsumidorBase {
  protected readonly tipoEvento = 'ATENCION_FINALIZADA';

  constructor(
    conexion: ConexionRabbit,
    @Inject(PROCESAR_EVENTO_USE_CASE) procesador: ProcesarEventoUseCase,
    contexto: ContextoPeticionService,
    @Inject(REGISTRAR_CARGOS_DE_LA_ATENCION)
    private readonly casoDeUso: RegistrarCargosDeLaAtencionUseCase,
  ) {
    super(conexion, procesador, contexto);
  }

  protected async efecto(sobre: SobreEvento, tx: ContextoTransaccion): Promise<void> {
    await this.casoDeUso.registrar(leerAtencion(sobre), tx);
  }
}
