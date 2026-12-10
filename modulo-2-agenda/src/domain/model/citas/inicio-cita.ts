// Feature M2-007
import { DatosInvalidosError } from '../../errors/error-dominio';
import { desplazamientoMinutos, parsearFechaHoraConOffset } from '../shared/fechas';
import { calcularEnZona } from './calcular-en-zona';

export function validarInicioCita(texto: string, zona: string): Date {
  const inicio = parsearFechaHoraConOffset(texto);
  if (
    !inicio ||
    calcularEnZona(
      'inicio',
      () => (inicio.getTime() / 60_000 + desplazamientoMinutos(inicio, zona)) % 15,
    ) !== 0
  ) {
    throw new DatosInvalidosError([
      {
        campo: 'inicio',
        problema: 'Indique un inicio con zona horaria en un múltiplo de 15 minutos.',
      },
    ]);
  }
  return inicio;
}
