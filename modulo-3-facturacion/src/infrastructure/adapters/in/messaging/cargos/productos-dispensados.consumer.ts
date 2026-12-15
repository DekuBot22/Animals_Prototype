// Feature M3-006
import { Inject, Injectable } from '@nestjs/common';
import type { SobreEvento } from '../../../../../domain/model/shared/sobre-evento';
import {
  REGISTRAR_CARGOS_DE_DISPENSACION,
  type RegistrarCargosDeDispensacionUseCase,
} from '../../../../../domain/ports/in/cargos/registrar-cargos-de-dispensacion.use-case';
import {
  PROCESAR_EVENTO_USE_CASE,
  type ProcesarEventoUseCase,
} from '../../../../../domain/ports/in/procesar-evento.use-case';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../http/contexto/contexto-peticion.service';
import { ConexionRabbit } from '../../../out/messaging/conexion-rabbit';
import { ConsumidorBase } from '../consumidor-base';
import { leerDispensacion } from './leer-dispensacion';

@Injectable()
export class ProductosDispensadosConsumer extends ConsumidorBase {
  protected readonly tipoEvento = 'PRODUCTOS_DISPENSADOS';

  constructor(
    conexion: ConexionRabbit,
    @Inject(PROCESAR_EVENTO_USE_CASE) procesador: ProcesarEventoUseCase,
    contexto: ContextoPeticionService,
    @Inject(REGISTRAR_CARGOS_DE_DISPENSACION)
    private readonly casoDeUso: RegistrarCargosDeDispensacionUseCase,
  ) {
    super(conexion, procesador, contexto);
  }

  protected async efecto(sobre: SobreEvento, tx: ContextoTransaccion): Promise<void> {
    await this.casoDeUso.registrar(leerDispensacion(sobre), tx);
  }
}
