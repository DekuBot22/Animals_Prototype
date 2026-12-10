// Feature M2-006
import type { proyectarCita, proyectarDetalle } from '../../../model/citas/agenda';
import type { MotivoBloqueo } from '../../../model/horarios/bloqueo';
import type { DatosFranja } from '../../../model/horarios/franja';
import type { FiltrosAgenda } from '../../out/citas/cita.repository.port';

export const CONSULTAR_AGENDA = Symbol('CONSULTAR_AGENDA');

export interface ConsultaAgenda extends FiltrosAgenda {
  desde: string;
  hasta: string;
}

interface AgendaConsultada {
  items: ReturnType<typeof proyectarCita>[];
  veterinarios: { veterinarioId: string; nombre: string; activo: boolean }[];
  franjas: (Omit<DatosFranja, 'sedeId'> & { veterinarioId: string })[];
  bloqueos: {
    bloqueoId: string;
    veterinarioId: string;
    inicio: string;
    fin: string;
    motivo: MotivoBloqueo;
  }[];
}

export interface ConsultarAgendaUseCase {
  listar(consulta: ConsultaAgenda): Promise<AgendaConsultada>;
  detalle(citaId: string): Promise<ReturnType<typeof proyectarDetalle>>;
}
