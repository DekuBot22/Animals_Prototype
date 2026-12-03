// Feature M1-009
// Feature M1-010
// Acceso a datos de los servicios aplicados en una atención. Siempre por `clinicaId`. `agregar` es lo
// que usará M1-010 al registrar un servicio; esta feature solo lee las líneas y congela su precio.
import type { LineaServicio } from '../../../model/clinica/linea-servicio-insumo';
import type { ContextoTransaccion } from '../transaccion.port';

export interface AtencionServicioRepositoryPort {
  /** Las líneas de la atención en el orden en que se agregaron. */
  listarPorAtencion(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<LineaServicio[]>;

  agregar(linea: LineaServicio, tx?: ContextoTransaccion): Promise<void>;

  /**
   * M1-010 (FR-001): quita una línea de una atención en BORRADOR. `false` = la línea no es de esa
   * atención y esa clínica, o la atención ya no es un borrador (nada se borra).
   */
  eliminar(
    clinicaId: string,
    atencionId: string,
    lineaId: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean>;

  /**
   * BR-002: escribe el precio congelado de cada línea (`lineaId` → texto decimal) de una atención en
   * BORRADOR. Una línea que no es de esa atención y esa clínica no se toca.
   */
  congelarPrecios(
    clinicaId: string,
    atencionId: string,
    precios: ReadonlyMap<string, string>,
    tx?: ContextoTransaccion,
  ): Promise<void>;
}

export const ATENCION_SERVICIO_REPOSITORY_PORT = Symbol('ATENCION_SERVICIO_REPOSITORY_PORT');
