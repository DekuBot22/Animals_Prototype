// Feature M1-004
// Feature M1-005
import { zonaUsable } from '../../lib/fechas';
import type { EdadApi, Sexo, Tamano, TipoDeAlerta } from '../../api/mascotas';

export const ETIQUETA_SEXO: Record<Sexo, string> = {
  MACHO: 'Macho',
  HEMBRA: 'Hembra',
  DESCONOCIDO: 'Desconocido',
};

export const ETIQUETA_TAMANO: Record<Tamano, string> = {
  PEQUENO: 'Pequeño',
  MEDIANO: 'Mediano',
  GRANDE: 'Grande',
  GIGANTE: 'Gigante',
  NO_APLICA: 'No aplica',
};

export const ETIQUETA_ALERTA: Record<TipoDeAlerta, string> = {
  ALERGIA: 'Alergia',
  CONDICION_CRONICA: 'Condición crónica',
  COMPORTAMIENTO: 'Comportamiento',
};

/** «3 años 6 meses», con «(aprox.)» si la fecha de nacimiento es estimada. */
export function formatearEdad(edad: EdadApi | null): string {
  if (!edad) return '—';
  const partes: string[] = [];
  if (edad.anios > 0) partes.push(`${edad.anios} ${edad.anios === 1 ? 'año' : 'años'}`);
  if (edad.meses > 0) partes.push(`${edad.meses} ${edad.meses === 1 ? 'mes' : 'meses'}`);
  const texto = partes.length > 0 ? partes.join(' ') : 'Menos de 1 mes';
  return edad.aproximada ? `${texto} (aprox.)` : texto;
}

/** `12.50` → «12,50 kg». */
export function formatearPeso(pesoKg: string | null): string {
  return pesoKg === null ? '—' : `${pesoKg.replace('.', ',')} kg`;
}

/** Hoy como `YYYY-MM-DD` en la zona de la clínica (no la del navegador). */
export function hoyEnLaClinica(zona: string | null | undefined, ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zonaUsable(zona),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * `2026-12-04` → «04 dic 2026». Es una fecha de calendario, no un instante: no pasa por la zona
 * horaria (si pasara, en Bogotá mostraría el día anterior).
 */
export function formatearFechaDeCalendario(ymd: string): string {
  const [anio, mes, dia] = ymd.split('-');
  return MESES[Number(mes) - 1] ? `${dia} ${MESES[Number(mes) - 1]} ${anio}` : '—';
}
