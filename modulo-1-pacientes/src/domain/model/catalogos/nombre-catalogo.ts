// Feature M1-001
// Validación común de los nombres del catálogo (especie, raza, esquema y dosis): con los espacios
// de los extremos recortados, de 1 a 100 caracteres.
import { DatosInvalidosError } from '../../errors/error-dominio';

export const LARGO_MAXIMO_NOMBRE_CATALOGO = 100;

export function nombreDeCatalogoValido(valor: string | null | undefined, campo = 'nombre'): string {
  const limpio = valor?.trim() ?? '';
  if (limpio === '') {
    throw new DatosInvalidosError([{ campo, problema: 'El nombre es obligatorio' }]);
  }
  if (limpio.length > LARGO_MAXIMO_NOMBRE_CATALOGO) {
    throw new DatosInvalidosError([
      { campo, problema: `Máximo ${LARGO_MAXIMO_NOMBRE_CATALOGO} caracteres` },
    ]);
  }
  return limpio;
}
