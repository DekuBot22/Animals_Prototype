// Feature M2-010
import { Logger } from '@nestjs/common';
import {
  ProcesarEventoService,
  type OpcionesProcesarEvento,
} from '../../../../application/services/procesar-evento.service';
import type {
  EfectoDeEvento,
  OpcionesProcesamiento,
  ProcesarEventoUseCase,
  ResultadoProcesamiento,
} from '../../../../domain/ports/in/procesar-evento.use-case';
import type { EventoProcesadoPort } from '../../../../domain/ports/out/evento-procesado.port';
import type { TransaccionPort } from '../../../../domain/ports/out/transaccion.port';

export const PROCESAR_ATENCION_FINALIZADA = Symbol('PROCESAR_ATENCION_FINALIZADA');
const CODIGOS_PARA_REVISION_MANUAL = new Set(['CITA_NO_ENCONTRADA', 'TRANSICION_NO_PERMITIDA']);

export class ProcesadorConRevisionManual implements ProcesarEventoUseCase {
  private readonly logger = new Logger(ProcesadorConRevisionManual.name);
  private readonly interno: ProcesarEventoService;

  constructor(
    transaccion: TransaccionPort,
    eventos: EventoProcesadoPort,
    esErrorPermanente?: OpcionesProcesarEvento['esErrorPermanente'],
  ) {
    this.interno = new ProcesarEventoService(
      transaccion,
      {
        reclamar: (...args) => eventos.reclamar(...args),
        // Traduce antes de persistir para que un reenvío nunca encuentre un RECHAZADO intermedio.
        registrarEstado: (registro) =>
          eventos.registrarEstado(
            pasaARevisionManual(registro) ? { ...registro, estado: 'REVISION_MANUAL' } : registro,
          ),
      },
      {
        esErrorPermanente,
        advertir: (mensaje, error) => this.logger.warn(mensaje, error),
      },
    );
  }

  async procesar(
    contenido: string | Uint8Array,
    opciones: OpcionesProcesamiento,
    efecto: EfectoDeEvento,
  ): Promise<ResultadoProcesamiento> {
    const resultado = await this.interno.procesar(contenido, opciones, efecto);
    return resultado.accion === 'DLQ' && pasaARevisionManual(resultado)
      ? { ...resultado, estado: 'REVISION_MANUAL' }
      : resultado;
  }
}

function pasaARevisionManual({ estado, codigoError }: { estado: string; codigoError?: string }) {
  return (
    estado === 'RECHAZADO' &&
    codigoError !== undefined &&
    CODIGOS_PARA_REVISION_MANUAL.has(codigoError)
  );
}
