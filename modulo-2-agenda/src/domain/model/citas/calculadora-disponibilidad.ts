// Feature M2-005
import { horarioSinBloqueos, type AgendaGuardada } from '../horarios/agenda-veterinario';
import { rangosSeCruzan, type Rango } from '../horarios/bloqueo';
import type { CitaEnAgenda } from '../horarios/cita-en-agenda';
import { desplazamientoMinutos, inicioDelDiaLocal } from '../shared/fechas';
import { rangoDeCita } from './cita';
import type { EspacioDisponible } from './espacio-disponible';
import { agendaEnSede, ocupaEspacio } from './validador-espacio-cita';

const MINUTO_MS = 60_000;
const PASO_MIN = 15;

export function rangoDelDia(fecha: string, zona: string): Rango {
  const siguiente = new Date(fecha + 'T00:00:00Z');
  siguiente.setUTCDate(siguiente.getUTCDate() + 1);
  return {
    inicio: inicioDelDiaLocal(fecha, zona),
    fin: inicioDelDiaLocal(siguiente.toISOString().slice(0, 10), zona),
  };
}

interface DisponibilidadVeterinario {
  agenda: AgendaGuardada;
  bloqueos: readonly Rango[];
  citas: readonly CitaEnAgenda[];
}

export class CalculadoraDisponibilidad {
  static calcular(
    agendas: readonly DisponibilidadVeterinario[],
    sedeId: string,
    dia: Rango,
    zona: string,
    duracionMin: number,
    ahora: Date,
  ): EspacioDisponible[] {
    const candidatos: Rango[] = [];
    // Contar desde la medianoche local conserva los segundos del desplazamiento histórico.
    const origen = dia.inicio.getTime();
    const transcurridos = Math.max(0, Math.ceil((ahora.getTime() - origen) / MINUTO_MS));
    for (
      let t = origen + transcurridos * MINUTO_MS;
      t + duracionMin * MINUTO_MS <= dia.fin.getTime();
      t += MINUTO_MS
    ) {
      const inicio = new Date(t);
      if ((t / MINUTO_MS + desplazamientoMinutos(inicio, zona)) % PASO_MIN === 0) {
        candidatos.push(rangoDeCita(inicio, duracionMin));
      }
    }

    const espacios: EspacioDisponible[] = [];
    for (const { agenda, bloqueos, citas } of agendas) {
      if (!agendaEnSede(agenda, sedeId)) continue;
      const ocupadas = citas.filter(ocupaEspacio);
      for (const rango of candidatos) {
        if (
          horarioSinBloqueos(agenda, sedeId, rango, zona, bloqueos) &&
          !ocupadas.some((cita) => rangosSeCruzan(cita, rango))
        ) {
          espacios.push({
            ...rango,
            veterinarioId: agenda.veterinarioId,
            veterinarioNombre: agenda.nombre,
          });
        }
      }
    }
    return espacios.sort(
      (a, b) =>
        a.inicio.getTime() - b.inicio.getTime() ||
        a.veterinarioNombre.localeCompare(b.veterinarioNombre, 'es') ||
        a.veterinarioId.localeCompare(b.veterinarioId),
    );
  }
}
