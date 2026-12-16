// Feature M3-008
import type {
  CargoVenta,
  VentaMostrador,
  VentaMostradorRegistradaDatos,
} from '../../../model/caja/venta-mostrador';
import type { SobreEvento } from '../../../model/shared/sobre-evento';
import type { ContextoTransaccion } from '../transaccion.port';

export interface VentaMostradorRepositoryPort {
  bloquearAbierta(
    clinicaId: string,
    cajeroId: string,
    sedeId: string,
    sesionCajaId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean>;
  insertarCargos(clinicaId: string, cargos: CargoVenta[], tx: ContextoTransaccion): Promise<void>;
  insertar(venta: VentaMostrador, tx: ContextoTransaccion): Promise<Date>;
}
export interface FabricaSobreVenta {
  crear(
    tipo: 'VENTA_MOSTRADOR_REGISTRADA',
    datos: VentaMostradorRegistradaDatos,
    opciones: { ocurridoEn: Date },
  ): SobreEvento<VentaMostradorRegistradaDatos>;
}
export const VENTA_MOSTRADOR_REPOSITORY = Symbol('VENTA_MOSTRADOR_REPOSITORY');
