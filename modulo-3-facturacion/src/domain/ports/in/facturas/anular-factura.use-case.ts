// Feature M3-014
export const ANULAR_FACTURA = Symbol('ANULAR_FACTURA');

export interface AnulacionRespuesta {
  notaCreditoId: string;
  numero: string;
  /** Solo si se refacturó en el mismo paso. */
  facturaReemplazo?: { facturaId: string; numero: string };
}

export interface AnularFacturaUseCase {
  /** `entrada` es el cuerpo crudo de la petición; el caso de uso lo valida. */
  anular(facturaId: string, entrada: unknown): Promise<AnulacionRespuesta>;
}
