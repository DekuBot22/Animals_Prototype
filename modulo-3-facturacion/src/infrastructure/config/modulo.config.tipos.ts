// Feature BASE
// Forma de `modulo.config.ts` (lo único que cambia entre los cinco servicios).
import type { CodigoNoDisponible } from '../../domain/errors/errores-globales';

export interface EventoPublicadoConfig {
  tipoEvento: string;
  routingKey: string;
}

export interface ColaConsumidaConfig {
  tipoEvento: string;
  feature: string;
  /** `<servicio>.<evento-en-kebab>` */
  cola: string;
  routingKey: string;
}

export interface ClienteRestConfig {
  /** Módulo destino (M0, M1, M4...). */
  modulo: string;
  /** Prefijo de las variables de entorno: `<PREFIJO>_BASE_URL` y `<PREFIJO>_TIMEOUT_MS`. */
  prefijoEnv: string;
  baseUrlLocal: string;
  codigoNoDisponible: CodigoNoDisponible;
}

export type TablaBase = 'outbox_evento' | 'evento_procesado' | 'contador_consecutivo';

export interface ConfiguracionModulo {
  codigo: string;
  servicio: string;
  /** Valor de `moduloOrigen` en los sobres y de `X-Modulo-Cliente` en las llamadas salientes. */
  codigoOrigen: string;
  titulo: string;
  puerto: number;
  puertoFrontend: number;
  baseDeDatos: string;
  /** Tablas de la base técnica que usa este servicio (el resto las crean las features). */
  tablasBase: readonly string[];
  eventosPublicados: readonly EventoPublicadoConfig[];
  colasConsumidas: readonly ColaConsumidaConfig[];
  clientesRest: readonly ClienteRestConfig[];
  contextos: readonly string[];
}
