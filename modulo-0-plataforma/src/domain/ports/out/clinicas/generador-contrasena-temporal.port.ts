// Feature M0-002
export interface GeneradorContrasenaTemporalPort {
  /** Contraseña temporal aleatoria de 16 caracteres (T016). */
  nueva(): string;
}

export const GENERADOR_CONTRASENA_TEMPORAL_PORT = Symbol('GENERADOR_CONTRASENA_TEMPORAL_PORT');
