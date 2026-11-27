// Feature M0-001
// FR-008: las contraseñas solo existen como hash; nunca se guardan ni se registran en claro.
export interface HasheadorContrasenaPort {
  hashear(contrasena: string): Promise<string>;
  /** Comparación en tiempo constante. */
  comparar(contrasena: string, hash: string): Promise<boolean>;
  /**
   * Gasta el mismo tiempo que `comparar` cuando el correo no existe, para que la duración de la
   * respuesta no revele si el correo está registrado.
   */
  compararConHashFalso(contrasena: string): Promise<void>;
}

export const HASHEADOR_CONTRASENA_PORT = Symbol('HASHEADOR_CONTRASENA_PORT');
