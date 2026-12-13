// Feature M2-014
import {
  DatosInvalidosError,
  VersionEnConflictoError,
  type DetalleError,
} from '../../errors/error-dominio';
import { HospitalizacionCerradaError } from '../../errors/hospitalizacion-cerrada.error';
import { MismaJaulaError } from '../../errors/misma-jaula.error';
import { PATRON_UUID } from '../shared/sobre-evento';
import type { EstadoHospitalizacion } from './tablero';

export interface Traslado {
  jaulaId: string;
  motivo: string;
  infeccioso?: boolean;
  version: number;
}

export function validarTraslado(solicitud: Record<string, unknown>): Traslado {
  const detalles: DetalleError[] = [];
  for (const campo of Object.keys(solicitud)) {
    if (!['jaulaId', 'motivo', 'infeccioso', 'version'].includes(campo)) {
      detalles.push({ campo, problema: 'Este campo no está permitido.' });
    }
  }
  const { jaulaId, motivo, infeccioso, version } = solicitud;
  if (typeof jaulaId !== 'string' || !PATRON_UUID.test(jaulaId)) {
    detalles.push({ campo: 'jaulaId', problema: 'Indique un identificador válido.' });
  }
  const motivoLimpio = typeof motivo === 'string' ? motivo.trim() : '';
  if (!motivoLimpio || [...motivoLimpio].length > 500 || motivoLimpio.includes('\u0000')) {
    detalles.push({
      campo: 'motivo',
      problema: 'Escriba un motivo de 1 a 500 caracteres válidos.',
    });
  }
  if (infeccioso !== undefined && typeof infeccioso !== 'boolean') {
    detalles.push({ campo: 'infeccioso', problema: 'Indique si el caso es infeccioso.' });
  }
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) {
    detalles.push({ campo: 'version', problema: 'Indique una versión entera mayor que cero.' });
  }
  if (detalles.length) throw new DatosInvalidosError(detalles);
  return {
    jaulaId: (jaulaId as string).toLowerCase(),
    motivo: motivoLimpio,
    infeccioso: infeccioso as boolean | undefined,
    version: version as number,
  };
}

export function exigirEstanciaTrasladable(
  estancia: { estado: EstadoHospitalizacion; version: number },
  version: number,
): void {
  if (estancia.estado === 'CERRADA') throw new HospitalizacionCerradaError();
  if (estancia.version !== version) throw new VersionEnConflictoError();
}

export function exigirOtraJaula(jaulaActual: string, jaulaDestino: string): void {
  if (jaulaActual === jaulaDestino) throw new MismaJaulaError();
}

export function infecciosoDelTraslado(actual: boolean, solicitado?: boolean): boolean {
  if (actual && solicitado === false) {
    throw new DatosInvalidosError([
      { campo: 'infeccioso', problema: 'Un caso infeccioso no vuelve a no infeccioso.' },
    ]);
  }
  return actual || solicitado === true;
}

export function exigirAvanceDelTramo(desde: Date, ahora: Date): void {
  if (ahora <= desde) throw new VersionEnConflictoError();
}
