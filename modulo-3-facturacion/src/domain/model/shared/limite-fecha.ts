// Feature M3-008
import { fechaLocal, inicioDelDiaLocal } from './fechas';

/** Límite inferior inclusivo o superior exclusivo de un filtro de días locales. */
export function limiteFecha(fecha: string, campo: 'desde' | 'hasta', zona: string): Date | null {
  if (fecha === '9999-12-31') return null;
  try {
    const inicio = inicioDelDiaLocal(fecha, zona);
    if (campo === 'desde') return inicio;
    const siguiente = inicioDelDiaLocal(fecha, 'UTC');
    siguiente.setUTCDate(siguiente.getUTCDate() + 1);
    return inicioDelDiaLocal(fechaLocal(siguiente, 'UTC'), zona);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}
