// Feature M3-010
import type { ContextoTransaccion } from '../transaccion.port';

export const EFECTOS_EMISION_DOCUMENTO = Symbol('EFECTOS_EMISION_DOCUMENTO');

export interface DocumentoEmitido {
  tipo: 'FACTURA' | 'NOTA_CREDITO';
  clinicaId: string;
  documentoId: string;
}

/**
 * FR-006: efecto adicional al emitir un documento, por ejemplo la transmisión electrónica
 * (M3-013). Se ejecuta dentro de la misma transacción de la emisión, así que si falla, no se
 * emite nada.
 */
export interface EfectoEmisionDocumento {
  ejecutar(documento: DocumentoEmitido, tx: ContextoTransaccion): Promise<void>;
}
