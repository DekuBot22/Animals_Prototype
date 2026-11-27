// Feature BASE
import type { SobreEvento } from '../../model/shared/sobre-evento';

export interface PublicadorEventosPort {
  /** Resuelve cuando el broker confirmó el mensaje; rechaza si no hay conexión o no confirmó. */
  publicar(routingKey: string, sobre: SobreEvento): Promise<void>;
}

export const PUBLICADOR_EVENTOS_PORT = Symbol('PUBLICADOR_EVENTOS_PORT');
