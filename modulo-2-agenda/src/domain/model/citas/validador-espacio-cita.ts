// Feature M2-005
import { FueraDeHorarioError, HorarioOcupadoError } from '../../errors/citas.error';
import { VeterinarioNoEncontradoError } from '../../errors/horarios.error';
import { horarioSinBloqueos, type AgendaGuardada } from '../horarios/agenda-veterinario';
import { rangosSeCruzan, type Rango } from '../horarios/bloqueo';
import { esCitaActiva, type CitaEnAgenda } from '../horarios/cita-en-agenda';

export function agendaEnSede(
  agenda: AgendaGuardada | null,
  sedeId: string,
): agenda is AgendaGuardada {
  return (
    !!agenda?.activoEnM0 &&
    agenda.sedes.includes(sedeId) &&
    agenda.franjas.some((franja) => franja.sedeId === sedeId)
  );
}

export function ocupaEspacio(cita: CitaEnAgenda): boolean {
  return cita.tipo === 'PROGRAMADA' && esCitaActiva(cita);
}

export class ValidadorEspacioCita {
  static validar(
    agenda: AgendaGuardada | null,
    sedeId: string,
    rango: Rango,
    zona: string,
    bloqueos: readonly Rango[],
    citas: readonly CitaEnAgenda[],
  ): AgendaGuardada {
    if (!agendaEnSede(agenda, sedeId)) throw new VeterinarioNoEncontradoError();
    if (!horarioSinBloqueos(agenda, sedeId, rango, zona, bloqueos)) throw new FueraDeHorarioError();
    if (citas.some((cita) => ocupaEspacio(cita) && rangosSeCruzan(cita, rango))) {
      throw new HorarioOcupadoError();
    }
    return agenda;
  }
}
