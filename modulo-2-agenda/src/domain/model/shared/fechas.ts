// Feature BASE
// Fechas con offset y zona horaria de la clínica. Toda regla que dependa de la hora o del día
// usa la hora local de la clínica, nunca la del servidor.
export const ZONA_HORARIA_POR_DEFECTO = 'America/Bogota';

const formateadores = new Map<string, Intl.DateTimeFormat>();

function formateadorDeZona(zona: string): Intl.DateTimeFormat {
  let formateador = formateadores.get(zona);
  if (!formateador) {
    formateador = new Intl.DateTimeFormat('en-US', { timeZone: zona, timeZoneName: 'longOffset' });
    formateadores.set(zona, formateador);
  }
  return formateador;
}

export function esZonaHorariaValida(zona: unknown): zona is string {
  if (typeof zona !== 'string' || zona.trim() === '') return false;
  try {
    formateadorDeZona(zona);
    return true;
  } catch {
    return false;
  }
}

/** Desplazamiento de la zona respecto de UTC en minutos para un instante (con horario de verano). */
export function desplazamientoMinutos(instante: Date, zona: string): number {
  const parte = formateadorDeZona(zona)
    .formatToParts(instante)
    .find((p) => p.type === 'timeZoneName')?.value;
  if (!parte || parte === 'GMT') return 0;
  const m = /^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(parte);
  if (!m) throw new RangeError(`Offset no reconocido para la zona ${zona}: ${parte}`);
  const minutos = Number(m[2]) * 60 + Number(m[3]) + Number(m[4] ?? 0) / 60;
  return m[1] === '-' ? -minutos : minutos;
}

export function formatearOffset(minutos: number): string {
  const redondeado = Math.round(minutos);
  const signo = redondeado < 0 ? '-' : '+';
  const abs = Math.abs(redondeado);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${signo}${hh}:${mm}`;
}

/**
 * `2026-12-01T15:30:00-05:00`: fecha-hora ISO 8601 con offset de la zona dada (sin milisegundos).
 * Con offsets históricos con segundos (antes de 1914 en muchas zonas), el texto ISO redondea
 * el offset al minuto. `fechaLocal` y `horaLocal` usan el valor exacto. En los segundos cercanos
 * a la medianoche local, `fechaConOffset(...).slice(0, 10)` puede diferir de `fechaLocal`.
 * Para obtener la fecha local, usa `fechaLocal`.
 */
export function fechaConOffset(instante: Date, zona: string = ZONA_HORARIA_POR_DEFECTO): string {
  if (Number.isNaN(instante.getTime())) throw new RangeError('Fecha inválida');
  // ISO admite minutos enteros. Aplicar el mismo redondeo a la hora y al sufijo.
  const desplazamiento = Math.round(desplazamientoMinutos(instante, zona));
  const local = new Date(instante.getTime() + desplazamiento * 60_000);
  return `${local.toISOString().slice(0, 19)}${formatearOffset(desplazamiento)}`;
}

// Los límites del calendario local sí necesitan los segundos de los offsets históricos.
function calendarioLocal(instante: Date, zona: string): string {
  return new Date(
    instante.getTime() + desplazamientoMinutos(instante, zona) * 60_000,
  ).toISOString();
}

/** `YYYY-MM-DD` del día local de la clínica. */
export function fechaLocal(instante: Date, zona: string = ZONA_HORARIA_POR_DEFECTO): string {
  return calendarioLocal(instante, zona).slice(0, 10);
}

/** `HH:mm` de la hora local de la clínica. */
export function horaLocal(instante: Date, zona: string = ZONA_HORARIA_POR_DEFECTO): string {
  return calendarioLocal(instante, zona).slice(11, 16);
}

const FECHA_YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Fecha de calendario `YYYY-MM-DD` real (rechaza 2026-02-30). */
export function esFechaYmd(valor: unknown): valor is string {
  if (typeof valor !== 'string') return false;
  const m = FECHA_YMD.exec(valor);
  if (!m) return false;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia
  );
}

const FECHA_HORA_OFFSET =
  /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;

/** Interpreta una fecha-hora ISO 8601 que lleve offset (o `Z`); devuelve `null` si no cumple. */
export function parsearFechaHoraConOffset(valor: unknown): Date | null {
  if (typeof valor !== 'string') return null;
  const m = FECHA_HORA_OFFSET.exec(valor);
  if (!m || !esFechaYmd(m[1])) return null;
  const [hh, mm, ss] = [Number(m[2]), Number(m[3]), Number(m[4])];
  if (hh > 23 || mm > 59 || ss > 59) return null;
  if (m[5] !== 'Z') {
    const [oh, om] = [Number(m[5].slice(1, 3)), Number(m[5].slice(4, 6))];
    if (oh > 23 || om > 59) return null;
  }
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

export function esFechaHoraConOffset(valor: unknown): valor is string {
  return parsearFechaHoraConOffset(valor) !== null;
}

/** Instante en que empieza `YYYY-MM-DD` (00:00 local) en la zona de la clínica. */
export function inicioDelDiaLocal(fecha: string, zona: string = ZONA_HORARIA_POR_DEFECTO): Date {
  if (!esFechaYmd(fecha)) throw new RangeError(`Fecha inválida: ${fecha}`);
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const utc = Date.UTC(anio, mes - 1, dia, 0, 0, 0);
  const primero = desplazamientoMinutos(new Date(utc), zona);
  const primerInstante = new Date(utc - primero * 60_000);
  const segundo = desplazamientoMinutos(primerInstante, zona);
  const desplazamientos = [Math.max(primero, segundo), Math.min(primero, segundo)];
  for (const desplazamiento of desplazamientos) {
    const instante = new Date(utc - desplazamiento * 60_000);
    if (fechaLocal(instante, zona) === fecha) return instante;
  }
  throw new RangeError(`La fecha ${fecha} no existe en la zona ${zona}`);
}
