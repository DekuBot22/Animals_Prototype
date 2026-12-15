// Feature M3-001
import type {
  CategoriaConfigurable,
  TarifaImpuesto,
} from '../../../model/configuracion/tarifa-impuesto';
import type { ContextoTransaccion } from '../transaccion.port';
import type { CambioFiscal } from './configuracion-fiscal.repository.port';

export interface TarifaImpuestoRepositoryPort {
  sembrar(cambio: CambioFiscal, hoy: string, tx: ContextoTransaccion): Promise<void>;
  vigentesYProgramadas(
    clinicaId: string,
    hoy: string,
    tx: ContextoTransaccion,
  ): Promise<TarifaImpuesto[]>;
  vigente(
    clinicaId: string,
    categoria: CategoriaConfigurable,
    fecha: string,
    tx: ContextoTransaccion,
  ): Promise<TarifaImpuesto | null>;
  guardar(cambio: CambioFiscal, tarifa: TarifaImpuesto, tx: ContextoTransaccion): Promise<void>;
}

export const TARIFA_IMPUESTO_REPOSITORY = Symbol('TARIFA_IMPUESTO_REPOSITORY');
