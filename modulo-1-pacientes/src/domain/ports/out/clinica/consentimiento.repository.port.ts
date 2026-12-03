// Feature M1-012
// Acceso a datos de los consentimientos firmados (tabla `consentimiento`). Siempre por `clinicaId`.
// FR-003: un consentimiento registrado no se modifica ni se borra, así que el puerto NO tiene
// operaciones de cambio ni de borrado: solo `crear` y leer. (Solo desaparece con el borrador de su
// atención, por la cascada de la base, cuando el veterinario lo descarta.)
import type {
  ConsentimientoInformado,
  ResumenDeConsentimiento,
} from '../../../model/clinica/consentimiento-informado';
import type { ContextoTransaccion } from '../transaccion.port';

export interface ConsentimientoRepositoryPort {
  crear(consentimiento: ConsentimientoInformado, tx: ContextoTransaccion): Promise<void>;

  /** Con la imagen de la firma (para imprimir). */
  buscar(
    clinicaId: string,
    consentimientoId: string,
    tx?: ContextoTransaccion,
  ): Promise<ConsentimientoInformado | null>;

  /** Los de una atención en el orden en que se firmaron, sin la imagen de la firma. */
  listarPorAtencion(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<ResumenDeConsentimiento[]>;

  /** Cuántos tiene la atención (lo que usa la regla de finalización). */
  contarPorAtencion(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<number>;
}

export const CONSENTIMIENTO_REPOSITORY_PORT = Symbol('CONSENTIMIENTO_REPOSITORY_PORT');
