// Feature M1-005
// Datos del evento `MASCOTA_INACTIVADA` (docs/contratos-integracion.md, sección del evento). El
// contrato manda sobre los campos: `mascotaId`, `nombre`, `motivo` (solo `FALLECIMIENTO` en la
// versión 1), `fecha` (del fallecimiento, `YYYY-MM-DD`) y `registradaEn` (ISO 8601 con el offset de
// la zona de la clínica; es el mismo instante del `ocurridoEn` del sobre).
import { fechaConOffset } from '../shared/fechas';
import type { Mascota } from './mascota';

export const TIPO_EVENTO_MASCOTA_INACTIVADA = 'MASCOTA_INACTIVADA';

export interface MascotaInactivadaDatos {
  mascotaId: string;
  nombre: string;
  motivo: 'FALLECIMIENTO';
  fecha: string;
  registradaEn: string;
}

/** La mascota debe venir ya `FALLECIDA` y con su fallecimiento registrado. */
export function datosDeMascotaInactivada(
  mascota: Mascota,
  zonaHoraria: string,
): MascotaInactivadaDatos {
  const fallecimiento = mascota.fallecimiento;
  if (!fallecimiento || !fallecimiento.registradoEn) {
    throw new Error('No se puede publicar MASCOTA_INACTIVADA de una mascota sin fallecimiento');
  }
  return {
    mascotaId: mascota.id,
    nombre: mascota.nombre,
    motivo: 'FALLECIMIENTO',
    fecha: fallecimiento.fecha,
    registradaEn: fechaConOffset(fallecimiento.registradoEn, zonaHoraria),
  };
}
