// Feature M4-002
// Traducción común de los fallos de Prisma de los adaptadores de `catalogo` de productos: el mensaje
// original trae los datos de la consulta y el filtro global lo escribiría en el log, así que todo
// fallo que no sea el esperado se reemplaza por uno con solo el código.
import { Prisma } from '@prisma/client';

export function esViolacionDeUnico(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export function errorSinDatos(error: unknown, que: string): Error {
  const motivo =
    error instanceof Prisma.PrismaClientKnownRequestError
      ? error.code
      : error instanceof Error
        ? error.name
        : 'desconocido';
  return new Error(`Falló el acceso a datos de ${que} (${motivo})`);
}
