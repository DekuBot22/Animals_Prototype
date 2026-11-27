// Feature BASE
// Qué usa cada servicio, deducido de modulo.config.ts (este archivo es igual en los cinco).
import type { ConfiguracionModulo } from './modulo.config.tipos';

/** El servicio publica eventos (tiene outbox) o consume colas. */
export function usaMensajeria(modulo: ConfiguracionModulo): boolean {
  return modulo.eventosPublicados.length > 0 || modulo.colasConsumidas.length > 0;
}

export function usaOutbox(modulo: ConfiguracionModulo): boolean {
  return modulo.eventosPublicados.length > 0 && modulo.tablasBase.includes('outbox_evento');
}

export function usaInbox(modulo: ConfiguracionModulo): boolean {
  return modulo.colasConsumidas.length > 0 && modulo.tablasBase.includes('evento_procesado');
}
