// Feature M2-012
import { Prisma } from '@prisma/client';
import { JaulaOcupadaError } from '../../../../../domain/errors/jaulas.error';
import { MascotaYaHospitalizadaError } from '../../../../../domain/errors/mascota-ya-hospitalizada.error';

export function traducirDuplicadoHospitalizacion(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2010' &&
    error.meta?.code === '23505'
  ) {
    const mensaje = String(error.meta.message);
    if (
      mensaje.startsWith('Key (clinica_id, mascota_id)=') ||
      mensaje.includes('"hospitalizacion_mascota_activa_uq"')
    ) {
      throw new MascotaYaHospitalizadaError();
    }
    if (
      mensaje.startsWith('Key (clinica_id, jaula_id)=') ||
      mensaje.includes('"tramo_hospitalizacion_jaula_abierta_uq"')
    ) {
      throw new JaulaOcupadaError();
    }
  }
  throw error;
}
