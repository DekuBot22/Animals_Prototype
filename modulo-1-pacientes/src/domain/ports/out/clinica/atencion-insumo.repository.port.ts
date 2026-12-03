// Feature M1-009
// Feature M1-010
// Acceso a datos de los insumos aplicados en una atención. Siempre por `clinicaId`. `agregar` es lo
// que usará M1-010 al registrar un insumo o una vacuna; esta feature solo los lee al finalizar.
import type { LineaInsumo } from '../../../model/clinica/linea-servicio-insumo';
import type { ContextoTransaccion } from '../transaccion.port';

export interface AtencionInsumoRepositoryPort {
  /** Las líneas de la atención en el orden en que se agregaron. */
  listarPorAtencion(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<LineaInsumo[]>;

  agregar(linea: LineaInsumo, tx?: ContextoTransaccion): Promise<void>;

  /**
   * M1-010: quita una línea de una atención en BORRADOR. `false` = la línea no es de esa atención y
   * esa clínica, o la atención ya no es un borrador (nada se borra).
   */
  eliminar(
    clinicaId: string,
    atencionId: string,
    lineaId: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean>;
}

export const ATENCION_INSUMO_REPOSITORY_PORT = Symbol('ATENCION_INSUMO_REPOSITORY_PORT');
