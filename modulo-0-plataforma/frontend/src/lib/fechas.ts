// Feature M0-001
// Fechas y horas en la zona horaria de la clínica de la sesión (claim zonaHoraria), nunca en la
// del navegador. Formato: "01 dic 2026", "01 dic 2026 · 15:30".

export const ZONA_POR_DEFECTO = 'America/Bogota';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function zonaUsable(zona: string | null | undefined): string {
  if (!zona) return ZONA_POR_DEFECTO;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zona });
    return zona;
  } catch {
    return ZONA_POR_DEFECTO;
  }
}

interface Partes {
  dia: string;
  mes: string;
  anio: string;
  hora: string;
  minuto: string;
}

const formatos = new Map<string, Intl.DateTimeFormat>();

function formatoDe(zona: string): Intl.DateTimeFormat {
  let formato = formatos.get(zona);
  if (!formato) {
    formato = new Intl.DateTimeFormat('en-US', {
      timeZone: zona,
      year: 'numeric',
      month: 'numeric',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatos.set(zona, formato);
  }
  return formato;
}

function partes(iso: string | number | Date, zona: string | null | undefined): Partes | null {
  const fecha = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(fecha.getTime())) return null;
  const mapa = Object.fromEntries(
    formatoDe(zonaUsable(zona))
      .formatToParts(fecha)
      .map((parte) => [parte.type, parte.value]),
  );
  return {
    dia: mapa.day,
    mes: MESES[Number(mapa.month) - 1],
    anio: mapa.year,
    hora: mapa.hour,
    minuto: mapa.minute,
  };
}

const SIN_DATO = '—';

// "01 dic 2026"
export function formatearFecha(iso: string | number | Date, zona?: string | null): string {
  const p = partes(iso, zona);
  return p ? `${p.dia} ${p.mes} ${p.anio}` : SIN_DATO;
}

// "15:30"
export function formatearHora(iso: string | number | Date, zona?: string | null): string {
  const p = partes(iso, zona);
  return p ? `${p.hora}:${p.minuto}` : SIN_DATO;
}

// "01 dic 2026 · 15:30"
export function formatearFechaHora(iso: string | number | Date, zona?: string | null): string {
  const p = partes(iso, zona);
  return p ? `${p.dia} ${p.mes} ${p.anio} · ${p.hora}:${p.minuto}` : SIN_DATO;
}
