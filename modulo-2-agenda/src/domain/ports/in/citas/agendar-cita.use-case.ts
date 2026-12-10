// Feature M2-005
// Feature M2-007
export const AGENDAR_CITA = Symbol('AGENDAR_CITA');

export interface ConsultaDisponibilidad {
  fecha: string;
  servicioId: string;
  veterinarioId?: string;
  citaId?: string;
}

export interface SolicitudCita {
  mascotaId: string;
  servicioId: string;
  veterinarioId: string;
  inicio: string;
  motivo?: string;
  notas?: string;
}

export interface SolicitudUrgencia {
  mascotaId: string;
  motivo: string;
  veterinarioId?: string;
}

export interface AgendarCitaUseCase {
  disponibilidad(consulta: ConsultaDisponibilidad): Promise<{
    duracionMin: number;
    espacios: { inicio: string; fin: string; veterinarioId: string; veterinarioNombre: string }[];
  }>;
  agendar(solicitud: SolicitudCita): Promise<{
    citaId: string;
    estado: 'PROGRAMADA';
    inicio: string;
    fin: string;
    version: number;
  }>;
  urgencia(solicitud: SolicitudUrgencia): Promise<{
    citaId: string;
    tipo: 'URGENCIA';
    estado: 'EN_SALA';
    version: number;
  }>;
}
