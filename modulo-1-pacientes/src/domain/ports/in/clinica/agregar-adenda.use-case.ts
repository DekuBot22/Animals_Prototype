// Feature M1-014
// Puerto de entrada de «Agregar adenda» (extensión de M1-013): agrega una aclaración a una atención
// finalizada. No hay operación para editar ni borrar una adenda (FR-003).
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

/** El cuerpo de `POST /api/atenciones/{atencionId}/adendas`, sin validar. */
export interface ComandoAgregarAdenda {
  texto?: unknown;
}

export interface AdendaAgregada {
  adendaId: string;
  /** Hora de la base de datos, con el offset de la zona de la clínica. */
  creadaEn: string;
}

export interface AgregarAdendaUseCase {
  /** `ATENCION_NO_ENCONTRADA`, `ADENDA_SOLO_FINALIZADA` o `DATOS_INVALIDOS` (en ese orden). */
  agregar(
    actor: UsuarioAutenticado,
    atencionId: string,
    comando: ComandoAgregarAdenda,
  ): Promise<AdendaAgregada>;
}

export const AGREGAR_ADENDA_USE_CASE = Symbol('AGREGAR_ADENDA_USE_CASE');
