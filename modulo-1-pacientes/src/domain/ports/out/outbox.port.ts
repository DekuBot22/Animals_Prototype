// Feature BASE
import type { SobreEvento } from '../../model/shared/sobre-evento';
import type { ContextoTransaccion } from './transaccion.port';

export interface RegistroOutbox {
  id: string;
  eventoId: string;
  tipoEvento: string;
  routingKey: string;
  sobre: SobreEvento;
  intentos: number;
}

export interface OutboxPort {
  /** Escribe el evento en `outbox_evento` dentro de la transacción del cambio de negocio. */
  agregar(sobre: SobreEvento, tx: ContextoTransaccion): Promise<void>;
  /** Pendientes (`publicado_en` nulo) bloqueados con `FOR UPDATE SKIP LOCKED`. */
  tomarPendientes(limite: number, tx: ContextoTransaccion): Promise<RegistroOutbox[]>;
  marcarPublicado(id: string, tx: ContextoTransaccion): Promise<void>;
  registrarFallo(id: string, error: string, tx: ContextoTransaccion): Promise<void>;
}

export const OUTBOX_PORT = Symbol('OUTBOX_PORT');
