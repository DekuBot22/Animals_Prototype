// Feature M2-006
import type { AgendaConsultada, CitaAgenda } from '../../api/agenda';
import type { VeterinarioCita } from '../../api/citas';
import { zonaUsable } from '../../lib/fechas';

const MINUTOS_DIA = 1440;
const MINUTOS_HORA = 60;
const DURACION_VISUAL = 33;

export function hoyEnZona(zona: string, ahora = new Date()): string {
  const formato = new Intl.DateTimeFormat('en-CA', {
    timeZone: zonaUsable(zona),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const partes = Object.fromEntries(
    formato.formatToParts(ahora).map(({ type, value }) => [type, value]),
  );
  return `${partes.year}-${partes.month}-${partes.day}`;
}

function sumarDias(fecha: string, dias: number): string {
  const dia = new Date(fecha + 'T00:00:00Z');
  dia.setUTCDate(dia.getUTCDate() + dias);
  return dia.toISOString().slice(0, 10);
}

function diaSemana(fecha: string): number {
  return new Date(fecha + 'T00:00:00Z').getUTCDay() || 7;
}

export function diasVisibles(fecha: string, vista: 'dia' | 'semana'): string[] {
  if (vista === 'dia') return [fecha];
  const lunes = sumarDias(fecha, 1 - diaSemana(fecha));
  return Array.from({ length: 7 }, (_, indice) => sumarDias(lunes, indice));
}

function minutos(hora: string): number {
  const [h, m] = hora.slice(0, 5).split(':').map(Number);
  return h * MINUTOS_HORA + m;
}

export function horaDeMarca(minuto: number): string {
  return `${String(Math.floor(minuto / MINUTOS_HORA)).padStart(2, '0')}:00`;
}

/** La API ya codifica las horas locales con el offset de la clínica. */
function minutoEnDia(iso: string, fecha: string): number {
  const dia = iso.slice(0, 10);
  if (dia < fecha) return 0;
  if (dia > fecha) return MINUTOS_DIA;
  return minutos(iso.slice(11, 16));
}

interface Segmento {
  inicio: number;
  fin: number;
}

export interface ColumnaAgenda {
  id: string;
  nombre: string;
  activo?: boolean;
}

export function columnasDe(
  agenda: AgendaConsultada,
  nombres: ReadonlyMap<string, VeterinarioCita>,
  seleccionado: string,
): ColumnaAgenda[] {
  const columnas = new Map<string, ColumnaAgenda>();
  for (const franja of agenda.franjas) {
    const id = franja.veterinarioId;
    columnas.set(id, { id, nombre: nombres.get(id)?.nombre ?? `Veterinario ${id.slice(0, 8)}` });
  }
  for (const { veterinario } of agenda.items) {
    if (veterinario) {
      const id = veterinario.veterinarioId;
      columnas.set(id, { id, nombre: veterinario.nombre, activo: veterinario.activo });
    }
  }
  for (const { veterinarioId: id, nombre, activo } of agenda.veterinarios ?? []) {
    columnas.set(id, { id, nombre, activo });
  }
  const veterinarioSeleccionado = nombres.get(seleccionado);
  if (veterinarioSeleccionado && !columnas.has(seleccionado)) {
    columnas.set(seleccionado, { id: seleccionado, nombre: veterinarioSeleccionado.nombre });
  }
  const orden = [...columnas.values()].sort(
    (a, b) => a.nombre.localeCompare(b.nombre, 'es') || a.id.localeCompare(b.id),
  );
  if (agenda.items.some((cita) => cita.veterinario === null))
    orden.push({ id: '', nombre: 'Sin veterinario' });
  return orden;
}

/** Los carriles evitan que urgencias y citas superpuestas tapen otros botones. */
function distribuirCitas(
  items: CitaAgenda[],
  fecha: string,
  inicioVisible: number,
  finVisible: number,
) {
  const finPorCarril: number[] = [];
  const posiciones = items.map((cita) => {
    const minuto = minutoEnDia(cita.inicio, fecha);
    const fin = Math.max(minutoEnDia(cita.fin, fecha), minuto + DURACION_VISUAL);
    const inicio = Math.max(inicioVisible, Math.min(minuto, finVisible - DURACION_VISUAL));
    let carril = finPorCarril.findIndex((limite) => limite <= inicio);
    if (carril === -1) carril = finPorCarril.length;
    finPorCarril[carril] = fin;
    return { cita, inicio, fin: Math.min(fin, finVisible), carril };
  });
  return { posiciones, carriles: Math.max(1, finPorCarril.length) };
}

export function prepararDia(agenda: AgendaConsultada, fecha: string, columnas: ColumnaAgenda[]) {
  const semana = diaSemana(fecha);
  const porColumna = new Map(
    columnas.map(({ id }) => [
      id,
      {
        franjas: [] as Segmento[],
        bloqueos: [] as (Segmento & { bloqueoId: string; motivo: string })[],
        items: [] as CitaAgenda[],
      },
    ]),
  );
  const limites: Segmento[] = [];
  for (const franja of agenda.franjas) {
    if (franja.diaSemana !== semana) continue;
    const segmento = { inicio: minutos(franja.horaInicio), fin: minutos(franja.horaFin) };
    porColumna.get(franja.veterinarioId)?.franjas.push(segmento);
    limites.push(segmento);
  }
  for (const bloqueo of agenda.bloqueos) {
    const inicio = minutoEnDia(bloqueo.inicio, fecha);
    const fin = minutoEnDia(bloqueo.fin, fecha);
    if (inicio >= fin) continue;
    const segmento = { inicio, fin, bloqueoId: bloqueo.bloqueoId, motivo: bloqueo.motivo };
    porColumna.get(bloqueo.veterinarioId)?.bloqueos.push(segmento);
    limites.push(segmento);
  }
  for (const cita of agenda.items) {
    if (!cita.inicio.startsWith(fecha)) continue;
    porColumna.get(cita.veterinario?.veterinarioId ?? '')?.items.push(cita);
    const inicio = minutoEnDia(cita.inicio, fecha);
    limites.push({ inicio, fin: Math.max(inicio + DURACION_VISUAL, minutoEnDia(cita.fin, fecha)) });
  }
  const desde =
    Math.floor(Math.min(8 * MINUTOS_HORA, ...limites.map(({ inicio }) => inicio)) / MINUTOS_HORA) *
    MINUTOS_HORA;
  const hasta = Math.min(
    MINUTOS_DIA,
    Math.ceil(Math.max(18 * MINUTOS_HORA, ...limites.map(({ fin }) => fin)) / MINUTOS_HORA) *
      MINUTOS_HORA,
  );
  return {
    desde,
    hasta,
    horas: Array.from(
      { length: (hasta - desde) / MINUTOS_HORA },
      (_, i) => desde + i * MINUTOS_HORA,
    ),
    celdas: columnas.map(({ id }) => {
      const { franjas, bloqueos, items } = porColumna.get(id)!;
      return { id, franjas, bloqueos, ...distribuirCitas(items, fecha, desde, hasta) };
    }),
  };
}
