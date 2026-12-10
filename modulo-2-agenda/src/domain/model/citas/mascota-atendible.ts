// Feature M2-003
import { MascotaFallecidaError } from '../../errors/mascota-fallecida.error';
import type { EstadoMascota } from './ficha-paciente';

/** Regla para agendar u hospitalizar una mascota con el estado consultado en M1. */
export function MascotaAtendible(mascota: { estado: EstadoMascota }): void {
  if (mascota.estado === 'FALLECIDA') throw new MascotaFallecidaError();
}
