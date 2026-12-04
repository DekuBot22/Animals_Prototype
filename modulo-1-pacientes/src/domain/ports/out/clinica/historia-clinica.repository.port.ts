// Feature M1-013
// Acceso a datos de solo lectura de la historia clínica: lee `atencion`, `vacuna_aplicada`, `receta`
// y `consentimiento` de una mascota. Todo se filtra por `clinicaId` y por la mascota (la historia
// sigue al animal, BR-001). Solo devuelve registros definitivos: atenciones FINALIZADAS, recetas
// EMITIDAS y consentimientos de atenciones finalizadas (FR-004). Cada fuente ordena por fecha
// descendente y, a igual fecha, por identificador descendente, y entrega solo sus primeros `limite`
// registros junto con el total que cumple el filtro. No tiene operaciones de escritura.
import type { Atencion } from '../../../model/clinica/atencion';
import type { ResumenDeConsentimiento } from '../../../model/clinica/consentimiento-informado';
import type { PuntoDePeso } from '../../../model/clinica/historia-clinica';
import type { Receta } from '../../../model/clinica/receta';
import type { VacunaAplicada } from '../../../model/clinica/vacuna-aplicada';

export interface ConsultaDeFuente {
  clinicaId: string;
  mascotaId: string;
  /** Instante inicial (incluido); nulo = sin límite. */
  desde: Date | null;
  /** Instante final (excluido); nulo = sin límite. */
  hasta: Date | null;
  /** Cuántos registros entregar (los más recientes). */
  limite: number;
}

export interface FuenteDeHistoria<T> {
  /** Cuántos registros cumplen el filtro, sin contar el límite. */
  total: number;
  filas: T[];
}

export interface RecetaEmitidaConItems {
  receta: Receta;
  cantidadDeItems: number;
}

export interface HistoriaClinicaRepositoryPort {
  /** Atenciones FINALIZADAS, por `finalizada_en`. */
  atenciones(consulta: ConsultaDeFuente): Promise<FuenteDeHistoria<Atencion>>;

  /** Vacunas aplicadas, por `aplicada_en`. */
  vacunas(consulta: ConsultaDeFuente): Promise<FuenteDeHistoria<VacunaAplicada>>;

  /** Recetas EMITIDAS, por `emitida_en`. */
  recetas(consulta: ConsultaDeFuente): Promise<FuenteDeHistoria<RecetaEmitidaConItems>>;

  /** Consentimientos firmados de atenciones FINALIZADAS, por `firmado_en` y sin la imagen de la firma. */
  consentimientos(consulta: ConsultaDeFuente): Promise<FuenteDeHistoria<ResumenDeConsentimiento>>;

  /** El peso de cada atención finalizada que lo registró, de la más antigua a la más reciente. */
  curvaDePeso(clinicaId: string, mascotaId: string): Promise<PuntoDePeso[]>;
}

export const HISTORIA_CLINICA_REPOSITORY_PORT = Symbol('HISTORIA_CLINICA_REPOSITORY_PORT');
