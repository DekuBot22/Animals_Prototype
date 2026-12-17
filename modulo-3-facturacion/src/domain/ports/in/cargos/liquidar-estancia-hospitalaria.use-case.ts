// Feature M3-005
import type { AltaParaCobro } from '../../../model/cargos/estancia-liquidada';
import type { ContextoTransaccion } from '../../out/transaccion.port';

export const LIQUIDAR_ESTANCIA_HOSPITALARIA = Symbol('LIQUIDAR_ESTANCIA_HOSPITALARIA');

export interface LiquidarEstanciaHospitalariaUseCase {
  liquidar(alta: AltaParaCobro, tx: ContextoTransaccion): Promise<void>;
}
