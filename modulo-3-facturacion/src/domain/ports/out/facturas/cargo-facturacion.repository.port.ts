// Feature M3-010
import type { CargoDeCuenta, TutorDeCuenta } from '../../../model/facturas/cuenta';
import type { ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';

export const CARGO_FACTURACION_REPOSITORY = Symbol('CARGO_FACTURACION_REPOSITORY');

/**
 * Lo que la facturación hace con los cargos que registró M3-004 y M3-006. Es un puerto aparte de
 * `CargoRepositoryPort` para no cambiar el de los consumidores de eventos.
 */
export interface CargoFacturacionRepositoryPort {
  /** Bloquea con `FOR UPDATE` los cargos de la clínica en una sola sentencia, ordenados por id. */
  bloquearPorIds(
    clinicaId: string,
    cargoIds: readonly string[],
    tx: ContextoTransaccion,
  ): Promise<CargoDeCuenta[]>;
  /** Pasa a `FACTURADO` los cargos `PENDIENTE` y devuelve cuántos cambió. */
  marcarFacturados(
    clinicaId: string,
    cargoIds: readonly string[],
    facturaId: string,
    tx: ContextoTransaccion,
  ): Promise<number>;
  bloquearUno(
    clinicaId: string,
    cargoId: string,
    tx: ContextoTransaccion,
  ): Promise<CargoDeCuenta | null>;
  /** Pasa a `DESCARTADO` un cargo `PENDIENTE`; devuelve falso si ya no lo estaba. */
  descartar(
    clinicaId: string,
    cargoId: string,
    motivo: string,
    usuarioId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean>;
  /** Tutores con cargos pendientes en la sede, por nombre y luego por tutorId. */
  tutoresConPendientes(
    clinicaId: string,
    sedeId: string,
    q: string | undefined,
    paginacion: ParametrosPaginacion,
  ): Promise<{ items: TutorDeCuenta[]; total: number }>;
  pendientesDeTutores(
    clinicaId: string,
    sedeId: string,
    tutorIds: readonly string[],
  ): Promise<CargoDeCuenta[]>;
  /** Nombre y documento del tutor según su cargo más reciente en la clínica. */
  datosDelTutor(clinicaId: string, tutorId: string): Promise<TutorDeCuenta | null>;
}
