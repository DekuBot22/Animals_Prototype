// Feature M2-015
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { HospitalizacionCerradaError } from '../../errors/hospitalizacion-cerrada.error';
import { PATRON_UUID } from '../shared/sobre-evento';
import type { EstadoHospitalizacion } from './tablero';

export const MOTIVOS_ALTA = ['MEJORIA', 'REMISION', 'VOLUNTARIA', 'FALLECIMIENTO'] as const;
export type MotivoAlta = (typeof MOTIVOS_ALTA)[number];

export interface Alta {
  motivoAlta: MotivoAlta;
  indicacionesAlta: string | null;
  version: number;
}

export function validarAlta(solicitud: Record<string, unknown>): Alta {
  const detalles: DetalleError[] = [];
  for (const campo of Object.keys(solicitud)) {
    if (!['motivoAlta', 'indicaciones', 'version'].includes(campo)) {
      detalles.push({ campo, problema: 'Este campo no está permitido.' });
    }
  }
  const { motivoAlta, indicaciones, version } = solicitud;
  const motivo = MOTIVOS_ALTA.find((valor) => valor === motivoAlta);
  if (motivo === undefined) {
    detalles.push({ campo: 'motivoAlta', problema: 'Seleccione un motivo de alta válido.' });
  }
  const texto = typeof indicaciones === 'string' ? indicaciones.trim() : '';
  if (
    indicaciones !== undefined &&
    (typeof indicaciones !== 'string' || [...texto].length > 2000 || texto.includes('\u0000'))
  ) {
    detalles.push({ campo: 'indicaciones', problema: 'Escriba hasta 2000 caracteres válidos.' });
  }
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) {
    detalles.push({ campo: 'version', problema: 'Indique una versión entera mayor que cero.' });
  }
  if (detalles.length) throw new DatosInvalidosError(detalles);
  return { motivoAlta: motivo!, indicacionesAlta: texto || null, version: version as number };
}

export function identificarEstancia(id: string): string {
  if (!PATRON_UUID.test(id)) {
    throw new DatosInvalidosError([
      { campo: 'hospitalizacionId', problema: 'Indique un identificador válido.' },
    ]);
  }
  return id.toLowerCase();
}

export function exigirEstanciaActiva(estado: EstadoHospitalizacion): void {
  if (estado === 'CERRADA') throw new HospitalizacionCerradaError();
}
