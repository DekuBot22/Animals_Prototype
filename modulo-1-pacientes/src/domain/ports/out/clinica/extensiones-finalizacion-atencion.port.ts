// Feature M1-009
// Feature M1-011
// Puntos de extensión de la finalización (regla 9 del plan de plataforma, BR-003): la atención base
// ejecuta las reglas y los efectos que le aportan las funciones que la extienden (M1-010 servicios e
// insumos, M1-011 receta, M1-012 consentimiento), sin conocerlas. Cada feature posterior registra la
// suya en `ExtensionesFinalizacionAtencionPort` desde su propio módulo, sin editar el código de esta.
// Sin extensiones registradas (adaptador neutro) la finalización solo aplica las reglas y efectos
// propios de M1-009.
import type { ContextoFinalizacionAtencion } from '../../../model/clinica/contexto-finalizacion-atencion';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';
import type { ContextoTransaccion } from '../transaccion.port';

/**
 * Una regla que debe cumplirse para finalizar (por ejemplo «La receta necesita al menos un
 * medicamento», M1-011). Si no se cumple, lanza su propio error de dominio: la finalización lo
 * propaga tal cual y no cambia nada. Se ejecuta ANTES de congelar los precios.
 */
export interface ReglaFinalizacionAtencion {
  verificar(contexto: ContextoFinalizacionAtencion, tx: ContextoTransaccion): Promise<void>;
}

/**
 * Algo que ocurre cuando la atención se finaliza (por ejemplo, publicar `VACUNA_APLICADA`, M1-010).
 * Se ejecuta DENTRO de la misma transacción, DESPUÉS de congelar los precios: si falla, la
 * finalización completa se revierte.
 */
export interface EfectoFinalizacionAtencion {
  aplicar(contexto: ContextoFinalizacionAtencion, tx: ContextoTransaccion): Promise<void>;
}

/**
 * M1-011: algo que una extensión agrega al detalle de la atención (`GET /api/atenciones/{id}`): la
 * receta (M1-011), los consentimientos (M1-012) y las adendas (M1-014) viven en sus propias features y
 * M1-009 no las conoce. `campo` es el nombre con que aparece en el detalle (`receta`); `cargar`
 * devuelve su valor, o `null` si la atención no tiene.
 */
export interface ComplementoDeDetalleDeAtencion {
  readonly campo: string;
  cargar(clinicaId: string, atencionId: string, actor: UsuarioAutenticado): Promise<unknown>;
}

export interface ExtensionesFinalizacionAtencionPort {
  /** Las reglas registradas, en el orden en que se registraron. */
  reglas(): readonly ReglaFinalizacionAtencion[];
  /** Los efectos registrados, en el orden en que se registraron. */
  efectos(): readonly EfectoFinalizacionAtencion[];
  /** M1-011: lo que las extensiones agregan al detalle de la atención. */
  complementosDeDetalle(): readonly ComplementoDeDetalleDeAtencion[];
}

/** Lo que usa cada feature posterior para enchufar su regla o su efecto. */
export interface RegistroDeExtensionesDeFinalizacion extends ExtensionesFinalizacionAtencionPort {
  registrarRegla(regla: ReglaFinalizacionAtencion): void;
  registrarEfecto(efecto: EfectoFinalizacionAtencion): void;
  registrarComplementoDeDetalle(complemento: ComplementoDeDetalleDeAtencion): void;
}

export const EXTENSIONES_FINALIZACION_ATENCION_PORT = Symbol(
  'EXTENSIONES_FINALIZACION_ATENCION_PORT',
);
