// Feature M0-001
import type { CodigoAutorizacion } from '../../../model/identidad/codigo-autorizacion';

export interface CodigoAutorizacionRepositoryPort {
  crear(codigo: CodigoAutorizacion): Promise<void>;
  /**
   * Marca el código como usado y lo devuelve, en una sola operación atómica: dos canjes
   * simultáneos no pueden ganar los dos. `null` si no existe, venció o ya se usó.
   */
  consumir(codigoHash: string, ahora: Date): Promise<CodigoAutorizacion | null>;
}

export const CODIGO_AUTORIZACION_REPOSITORY_PORT = Symbol('CODIGO_AUTORIZACION_REPOSITORY_PORT');
