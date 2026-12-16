// Feature M3-010
import type { EstanciasLiquidadasPort } from '../../../../domain/ports/out/facturas/estancias-liquidadas.port';

/**
 * Hasta que M3-005 registre su adaptador sobre `estancia`, ninguna hospitalización está
 * liquidada: sus cargos no se facturan.
 */
export class EstanciasLiquidadasNeutra implements EstanciasLiquidadasPort {
  async liquidada(): Promise<boolean> {
    return false;
  }
}
