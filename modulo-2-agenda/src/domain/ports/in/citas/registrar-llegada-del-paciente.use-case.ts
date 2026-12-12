// Feature M2-008
export const REGISTRAR_LLEGADA_DEL_PACIENTE = Symbol('REGISTRAR_LLEGADA_DEL_PACIENTE');

export interface SolicitudLlegada {
  version: number;
}

export interface RegistrarLlegadaDelPacienteUseCase {
  llegada(
    citaId: string,
    solicitud: SolicitudLlegada,
  ): Promise<{ estado: 'EN_SALA'; llegadaEn: string; version: number }>;
  inasistencia(
    citaId: string,
    solicitud: SolicitudLlegada,
  ): Promise<{ estado: 'NO_ASISTIO'; version: number }>;
}
