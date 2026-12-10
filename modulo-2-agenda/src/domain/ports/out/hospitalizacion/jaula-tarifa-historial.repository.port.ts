// Feature M2-002
import type {
  CambioTarifa,
  EntradaHistorialTarifa,
} from '../../../model/hospitalizacion/historial-tarifa';
import type { ContextoTransaccion } from '../transaccion.port';

export interface JaulaTarifaHistorialRepositoryPort {
  agregar(cambio: CambioTarifa, tx: ContextoTransaccion): Promise<void>;
  listarHistorial(clinicaId: string, jaulaId: string): Promise<EntradaHistorialTarifa[]>;
}

export const JAULA_TARIFA_HISTORIAL_REPOSITORY = Symbol('JAULA_TARIFA_HISTORIAL_REPOSITORY');
