// Feature M1-012
// Puerto de entrada de «Firmar consentimiento informado» (extensión de M1-009): registrar el
// consentimiento firmado en una atención en borrador y consultarlo para imprimirlo. Que la atención no
// se pueda finalizar sin él lo decide la regla que M1-012 registra en la finalización de M1-009.
import type {
  Firmante,
  TipoDeConsentimiento,
} from '../../../model/clinica/consentimiento-informado';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

/** El cuerpo de `POST /api/atenciones/{atencionId}/consentimientos`, sin validar. */
export interface ComandoFirmarConsentimiento {
  tipo?: unknown;
  servicioLineaId?: unknown;
  texto?: unknown;
  firmante?: unknown;
  /** PNG en base64, hasta 200 KB. */
  firmaPng?: unknown;
}

export interface ConsentimientoFirmado {
  consentimientoId: string;
  /** Con el offset de la zona de la clínica. */
  firmadoEn: string;
}

/** Un consentimiento en el detalle de la atención (sin la imagen de la firma). */
export interface ConsentimientoVista {
  consentimientoId: string;
  tipo: TipoDeConsentimiento;
  servicioLineaId: string | null;
  firmante: Firmante;
  firmadoEn: string;
}

/** Lo que lleva la hoja de consentimiento para imprimir (FR-004). */
export interface ConsentimientoParaImprimir extends ConsentimientoVista {
  atencionId: string;
  texto: string;
  /** PNG en base64, tal como se firmó. */
  firmaPng: string;
  mascota: { mascotaId: string; nombre: string; numeroHistoria: string };
  tutor: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };
  veterinario: { usuarioId: string; nombre: string };
}

export interface FirmarConsentimientoInformadoUseCase {
  firmar(
    actor: UsuarioAutenticado,
    atencionId: string,
    comando: ComandoFirmarConsentimiento,
  ): Promise<ConsentimientoFirmado>;
  obtenerParaImprimir(
    actor: UsuarioAutenticado,
    consentimientoId: string,
  ): Promise<ConsentimientoParaImprimir>;
}

export const FIRMAR_CONSENTIMIENTO_INFORMADO_USE_CASE = Symbol(
  'FIRMAR_CONSENTIMIENTO_INFORMADO_USE_CASE',
);
