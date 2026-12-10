// Feature M2-004
export interface ServicioAgendable {
  codigo: string;
  nombre: string;
  duracionMin: number;
}

export function servicioAgendableDesde({
  codigo,
  nombre,
  duracionMin,
}: ServicioAgendable): ServicioAgendable {
  if (!codigo.trim() || !nombre.trim() || !Number.isSafeInteger(duracionMin) || duracionMin < 1) {
    throw new Error('El servicio debe tener código, nombre y duración en minutos positivos.');
  }
  return { codigo, nombre, duracionMin };
}
