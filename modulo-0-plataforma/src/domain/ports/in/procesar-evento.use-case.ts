// Feature BASE
import type { ContextoTransaccion } from '../out/transaccion.port';
import type { SobreEvento } from '../../model/shared/sobre-evento';
import type { EstadoEventoProcesado } from '../out/evento-procesado.port';

export interface OpcionesProcesamiento {
  cola: string;
  /** Valor de `x-retry-count` del mensaje (0 la primera vez). */
  reintentos: number;
  /** Tipo de evento que esta cola espera; otro tipo se rechaza. */
  tipoEsperado?: string;
}

export type ResultadoProcesamiento =
  | { accion: 'ACK'; estado: 'PROCESADO'; duplicado: boolean; sobre: SobreEvento }
  | { accion: 'REINTENTAR'; intento: number; motivo: string }
  | {
      accion: 'DLQ';
      estado: Exclude<EstadoEventoProcesado, 'PROCESADO'>;
      codigoError: string;
      motivo: string;
    };

export type EfectoDeEvento = (sobre: SobreEvento, tx: ContextoTransaccion) => Promise<void>;

export interface ProcesarEventoUseCase {
  procesar(
    contenido: string | Uint8Array,
    opciones: OpcionesProcesamiento,
    efecto: EfectoDeEvento,
  ): Promise<ResultadoProcesamiento>;
}

export const PROCESAR_EVENTO_USE_CASE = Symbol('PROCESAR_EVENTO_USE_CASE');
