// Feature M0-001
import type { RespuestaSesion } from '../../../model/identidad/respuesta-sesion';

export interface CanjearCodigoUseCase {
  ejecutar(codigo: string): Promise<RespuestaSesion>;
}

export const CANJEAR_CODIGO_USE_CASE = Symbol('CANJEAR_CODIGO_USE_CASE');
