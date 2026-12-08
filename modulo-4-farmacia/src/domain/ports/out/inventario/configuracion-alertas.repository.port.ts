// Feature M4-011
// Acceso a datos de `configuracion_alertas` (una fila por clínica). Siempre con `clinicaId`.
import type { ConfiguracionAlertas } from '../../../model/inventario/configuracion-alertas';

export interface ConfiguracionAlertasRepositoryPort {
  /** Nulo si la clínica no ha guardado su configuración (rige el valor por defecto). */
  buscar(clinicaId: string): Promise<ConfiguracionAlertas | null>;

  /** Crea la primera configuración (versión 1). `false` si otra petición se adelantó y ya existe. */
  crear(configuracion: ConfiguracionAlertas): Promise<boolean>;

  /**
   * Cambia los días solo si la fila sigue en `versionEsperada` y sube la versión en la misma sentencia.
   * `false` si otra persona la modificó.
   */
  actualizar(
    clinicaId: string,
    diasAvisoVencimiento: number,
    versionEsperada: number,
  ): Promise<boolean>;
}

export const CONFIGURACION_ALERTAS_REPOSITORY_PORT = Symbol(
  'CONFIGURACION_ALERTAS_REPOSITORY_PORT',
);
