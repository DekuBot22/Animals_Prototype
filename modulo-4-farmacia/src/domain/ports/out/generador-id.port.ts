// Feature M4-001
/** Identificadores nuevos (uuid): un puerto para que dominio y casos de uso no dependan de `crypto`. */
export interface GeneradorIdPort {
  nuevoId(): string;
}

export const GENERADOR_ID_PORT = Symbol('GENERADOR_ID_PORT');
