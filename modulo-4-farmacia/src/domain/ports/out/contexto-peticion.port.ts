// Feature BASE
import type { DatosContexto } from '../../model/shared/contexto';

export interface ContextoPeticionPort {
  /** Contexto de la petición o del evento en curso; lanza si no hay ninguno. */
  obtener(): DatosContexto;
  obtenerOpcional(): DatosContexto | undefined;
  /** `clinicaId` obligatoria: los repositorios siempre filtran por ella. */
  clinicaId(): string;
}

export const CONTEXTO_PETICION_PORT = Symbol('CONTEXTO_PETICION_PORT');
