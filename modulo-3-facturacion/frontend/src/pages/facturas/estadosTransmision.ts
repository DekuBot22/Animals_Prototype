// Feature M3-013
import type { PillVariant } from '../../components/ui/Pill';

export const ETIQUETA_ESTADO: Record<string, string> = {
  PENDIENTE: 'Pendiente',
  ACEPTADA: 'Aceptada',
  RECHAZADA: 'Rechazada',
  FALLIDA: 'Fallida',
};

// Estado DIAN de una factura: además de los de la transmisión, «No aplica» sin facturación electrónica.
export const ETIQUETA_ESTADO_DIAN: Record<string, string> = {
  NO_APLICA: 'No aplica',
  ...ETIQUETA_ESTADO,
};

export const VARIANTE_ESTADO: Record<string, PillVariant> = {
  PENDIENTE: 'info',
  ACEPTADA: 'success',
  RECHAZADA: 'warning',
  FALLIDA: 'warning',
};
