// Feature M2-017
import type { MensajeRecordatorio } from '../../../model/recordatorios/mensaje-recordatorio';

export const CANAL_MENSAJERIA = Symbol('CANAL_MENSAJERIA');

export interface CanalMensajeria {
  enviar(mensaje: MensajeRecordatorio): Promise<void>;
}
