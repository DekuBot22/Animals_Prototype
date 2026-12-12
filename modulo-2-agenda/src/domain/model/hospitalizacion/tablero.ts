// Feature M2-013
import { AREAS_JAULA, type AreaJaula, type EstadoJaula } from './jaula';
import type { Hospitalizacion } from './hospitalizacion';
import {
  desplazamientoMinutos,
  fechaConOffset,
  fechaLocal,
  inicioDelDiaLocal,
} from '../shared/fechas';

const MS_POR_DIA = 86_400_000;
export const ESTADOS_HOSPITALIZACION = ['ACTIVA', 'CERRADA'] as const;
export type EstadoHospitalizacion = (typeof ESTADOS_HOSPITALIZACION)[number];

export type OcupacionDeJaula = Pick<
  Hospitalizacion,
  | 'mascotaId'
  | 'mascotaNombre'
  | 'especieNombre'
  | 'alertas'
  | 'tutorNombre'
  | 'veterinarioId'
  | 'veterinarioNombre'
  | 'ingresoEn'
  | 'infeccioso'
> & {
  hospitalizacionId: string;
  requiereAlta: boolean | null;
  motivoRequiereAlta: string | null;
};

export interface JaulaDelTablero {
  jaulaId: string;
  codigo: string;
  area: AreaJaula;
  estado: Exclude<EstadoJaula, 'ARCHIVADA'>;
  ocupante: OcupacionDeJaula | null;
}

export function inicioDelDiaLocalSiguiente(fecha: string, zona: string): Date {
  const siguiente = new Date(fecha + 'T00:00:00Z');
  siguiente.setUTCDate(siguiente.getUTCDate() + 1);
  if (siguiente.getUTCFullYear() <= 9999) {
    return inicioDelDiaLocal(siguiente.toISOString().slice(0, 10), zona);
  }

  // El sucesor de 9999-12-31 requiere un año de cinco cifras.
  const utc = siguiente.getTime();
  const primerAjuste = new Date(utc - desplazamientoMinutos(siguiente, zona) * 60_000);
  return new Date(utc - desplazamientoMinutos(primerAjuste, zona) * 60_000);
}

export function nochesTranscurridas(ingresoEn: Date, hasta: Date, zona: string): number {
  const ingresoLocal = fechaLocal(ingresoEn, zona);
  const finLocal = fechaLocal(hasta, zona);
  return Math.max(0, (Date.parse(finLocal) - Date.parse(ingresoLocal)) / MS_POR_DIA);
}

export function mascotaDe(
  datos: Pick<OcupacionDeJaula, 'mascotaId' | 'mascotaNombre' | 'especieNombre'>,
) {
  return {
    mascotaId: datos.mascotaId,
    nombre: datos.mascotaNombre,
    especieNombre: datos.especieNombre,
  };
}

export function proyectarOcupacion(ocupante: OcupacionDeJaula, hasta: Date, zona: string) {
  return {
    hospitalizacionId: ocupante.hospitalizacionId,
    mascota: mascotaDe(ocupante),
    alertas: ocupante.alertas,
    tutorNombre: ocupante.tutorNombre,
    ingresoEn: fechaConOffset(ocupante.ingresoEn, zona),
    noches: nochesTranscurridas(ocupante.ingresoEn, hasta, zona),
    infeccioso: ocupante.infeccioso,
    veterinario: { veterinarioId: ocupante.veterinarioId, nombre: ocupante.veterinarioNombre },
    requiereAlta: ocupante.requiereAlta ?? false,
    motivoRequiereAlta: ocupante.motivoRequiereAlta,
  };
}

export class Tablero {
  constructor(private readonly jaulas: readonly JaulaDelTablero[]) {}

  proyectar(ahora: Date, zona: string, urlEvolucion: (ocupante: OcupacionDeJaula) => string) {
    return {
      areas: AREAS_JAULA.flatMap((area) => {
        const jaulas = this.jaulas
          .filter((jaula) => jaula.area === area)
          .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }))
          .map(({ jaulaId, codigo, estado, ocupante }) => ({
            jaulaId,
            codigo,
            estado,
            ocupante: ocupante
              ? {
                  ...proyectarOcupacion(ocupante, ahora, zona),
                  urlEvolucion: urlEvolucion(ocupante),
                }
              : null,
          }));
        return jaulas.length ? [{ area, jaulas }] : [];
      }),
    };
  }
}
