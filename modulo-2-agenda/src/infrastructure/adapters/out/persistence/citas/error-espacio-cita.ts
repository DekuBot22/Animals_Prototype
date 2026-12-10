// Feature M2-007
import { Prisma } from '@prisma/client';
import {
  HorarioOcupadoError,
  MascotaConCitaEnEseHorarioError,
} from '../../../../../domain/errors/citas.error';

export function traducirErrorEspacioCita(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2010' &&
    error.meta?.code === '23P01'
  ) {
    const mensaje = String(error.meta.message);
    if (mensaje.includes('"cita_veterinario_sin_cruce"')) throw new HorarioOcupadoError();
    if (mensaje.includes('"cita_mascota_sin_cruce"')) throw new MascotaConCitaEnEseHorarioError();
  }
  throw error;
}
