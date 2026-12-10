// Feature M2-001
import { BloqueoInvalidoError } from '../../errors/horarios.error';

export const MOTIVOS_BLOQUEO = ['VACACIONES', 'PERMISO', 'CAPACITACION', 'OTRO'] as const;
export type MotivoBloqueo = (typeof MOTIVOS_BLOQUEO)[number];

export interface Rango {
  inicio: Date;
  fin: Date;
}

export interface DatosBloqueo extends Rango {
  veterinarioId: string;
  motivo: MotivoBloqueo;
  observacion?: string | null;
}

export interface BloqueoGuardado extends DatosBloqueo {
  bloqueoId: string;
  creadoPor: string;
  creadoEn: Date;
}

export function rangosSeCruzan(a: Rango, b: Rango): boolean {
  return a.inicio < b.fin && b.inicio < a.fin;
}

export class Bloqueo {
  constructor(readonly datos: DatosBloqueo) {
    if (!(datos.inicio < datos.fin)) throw new BloqueoInvalidoError();
  }
}
