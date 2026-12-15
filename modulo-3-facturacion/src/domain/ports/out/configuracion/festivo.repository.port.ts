// Feature M3-003
import type { DatosFestivo, Festivo } from '../../../model/configuracion/festivo';
import type { ContextoTransaccion } from '../transaccion.port';
import type { CambioFiscal } from './configuracion-fiscal.repository.port';

export const FESTIVO_REPOSITORY = Symbol('FESTIVO_REPOSITORY');
export interface FestivoRepositoryPort {
  listar(clinicaId: string, anio: number): Promise<Festivo[]>;
  cargar(cambio: CambioFiscal, fechas: DatosFestivo[], tx: ContextoTransaccion): Promise<number>;
  agregar(
    cambio: CambioFiscal,
    datos: DatosFestivo,
    tx: ContextoTransaccion,
  ): Promise<Festivo | null>;
  quitar(clinicaId: string, id: string): Promise<boolean>;
}
