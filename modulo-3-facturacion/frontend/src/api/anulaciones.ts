// Feature M3-014
import { peticion } from './http';
import type { AdquirienteOtro, SolicitudAdquiriente } from './facturas';

export const MOTIVOS_ANULACION = {
  ERROR_EN_DATOS: 'Error en los datos',
  ERROR_EN_COBRO: 'Error en el cobro',
  DEVOLUCION_TOTAL: 'Devolución total',
  OTRO: 'Otro',
} as const;
export type MotivoAnulacion = keyof typeof MOTIVOS_ANULACION;

export interface SolicitudAnulacion {
  motivo: MotivoAnulacion;
  observacion: string;
  liberarCargos: boolean;
  version: number;
  /** Con `adquiriente` ausente se refactura al tutor. */
  refacturar?: { adquiriente?: SolicitudAdquiriente | AdquirienteOtro };
}

export interface AnulacionRealizada {
  notaCreditoId: string;
  numero: string;
  facturaReemplazo?: { facturaId: string; numero: string };
}

export function anularFactura(facturaId: string, sedeId: string, body: SolicitudAnulacion) {
  return peticion<AnulacionRealizada>(
    '/api/facturas/' + encodeURIComponent(facturaId) + '/anulacion',
    { method: 'POST', sedeId, body },
  );
}
