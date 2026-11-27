// Feature BASE
// Datos de la petición en curso (o del evento que se consume): se leen con ContextoPeticionPort.
export interface DatosContexto {
  clinicaId: string | null;
  usuarioId?: string;
  nombre?: string;
  roles: string[];
  sedes: string[];
  /** Sede de `X-Sede-Id`, ya validada contra el claim `sedes`. */
  sedeActiva?: string;
  zonaHoraria: string;
  correlacionId: string;
  /** Valor completo de `Authorization`, para reenviarlo en las llamadas entre módulos. */
  authorization?: string;
}
