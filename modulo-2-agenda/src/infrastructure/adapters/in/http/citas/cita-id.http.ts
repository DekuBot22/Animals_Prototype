// Feature M2-007
import { isUUID } from 'class-validator';
import { CitaNoEncontradaError } from '../../../../../domain/errors/cita-no-encontrada.error';

export function validarCitaId(citaId: string): string {
  if (!isUUID(citaId)) throw new CitaNoEncontradaError();
  return citaId.toLowerCase();
}
