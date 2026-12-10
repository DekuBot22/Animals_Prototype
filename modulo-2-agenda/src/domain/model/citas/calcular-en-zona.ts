// Feature M2-006
import { DatosInvalidosError } from '../../errors/error-dominio';

export function calcularEnZona<T>(
  campo: 'desde' | 'hasta' | 'fecha' | 'inicio',
  calcular: () => T,
): T {
  try {
    return calcular();
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw new DatosInvalidosError([
      {
        campo,
        problema: 'Indique una fecha que se pueda calcular en la zona horaria de la clínica.',
      },
    ]);
  }
}
