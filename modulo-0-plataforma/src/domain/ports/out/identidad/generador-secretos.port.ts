// Feature M0-001
export interface GeneradorSecretosPort {
  /** Identificador nuevo (uuid v4). */
  nuevoId(): string;
  /** Código aleatorio de un solo uso (256 bits, en texto seguro para URL). */
  nuevoCodigo(): string;
  /** SHA-256 en hexadecimal: lo único que se guarda del código. */
  hashear(codigo: string): string;
}

export const GENERADOR_SECRETOS_PORT = Symbol('GENERADOR_SECRETOS_PORT');
