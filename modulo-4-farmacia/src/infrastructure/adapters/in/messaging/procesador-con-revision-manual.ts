// Feature M4-007
// Feature M4-008
// Procesador compartido por los consumidores de farmacia: envuelve al procesador del inbox y reclasifica
// como `REVISION_MANUAL` (en vez de RECHAZADO) los errores de negocio cuyo código el consumidor declara
// reprocesables. Un RECHAZADO no se reprocesa; un REVISION_MANUAL sí, tras la revisión del administrador.
import { Logger } from '@nestjs/common';
import type {
  EfectoDeEvento,
  OpcionesProcesamiento,
  ProcesarEventoUseCase,
  ResultadoProcesamiento,
} from '../../../../domain/ports/in/procesar-evento.use-case';
import type { EventoProcesadoPort } from '../../../../domain/ports/out/evento-procesado.port';

/** Errores de referencia: el aviso es válido, pero lo que nombra no se puede resolver aquí. */
export const CODIGOS_PARA_REVISION_MANUAL: ReadonlySet<string> = new Set([
  'LOTE_NO_VALIDO',
  'LOTE_OBLIGATORIO',
  'PRODUCTO_NO_ENCONTRADO',
]);

/** Envuelve al procesador del inbox: RECHAZADO por referencia desconocida pasa a REVISION_MANUAL. */
export class ProcesadorConRevisionManual implements ProcesarEventoUseCase {
  private readonly logger = new Logger(ProcesadorConRevisionManual.name);

  constructor(
    private readonly interno: ProcesarEventoUseCase,
    private readonly eventos: EventoProcesadoPort,
    /** Códigos de error de negocio que van a revisión manual (M4-008 usa los suyos). */
    private readonly codigos: ReadonlySet<string> = CODIGOS_PARA_REVISION_MANUAL,
  ) {}

  async procesar(
    contenido: string | Uint8Array,
    opciones: OpcionesProcesamiento,
    efecto: EfectoDeEvento,
  ): Promise<ResultadoProcesamiento> {
    const resultado = await this.interno.procesar(contenido, opciones, efecto);
    if (
      resultado.accion !== 'DLQ' ||
      resultado.estado !== 'RECHAZADO' ||
      !this.codigos.has(resultado.codigoError)
    ) {
      return resultado;
    }
    const identidad = identidadDe(contenido);
    if (identidad) {
      try {
        await this.eventos.registrarEstado({
          ...identidad,
          cola: opciones.cola,
          estado: 'REVISION_MANUAL',
          codigoError: resultado.codigoError,
          motivo: resultado.motivo.slice(0, 1000),
        });
      } catch (error) {
        this.logger.warn(`No se pudo registrar REVISION_MANUAL de ${identidad.eventoId}: ${error}`);
      }
    }
    return { ...resultado, estado: 'REVISION_MANUAL' };
  }
}

function identidadDe(
  contenido: string | Uint8Array,
): { eventoId: string; tipoEvento: string } | null {
  try {
    const objeto = JSON.parse(
      typeof contenido === 'string' ? contenido : Buffer.from(contenido).toString('utf8'),
    ) as { eventoId?: unknown; tipoEvento?: unknown };
    return typeof objeto.eventoId === 'string' && typeof objeto.tipoEvento === 'string'
      ? { eventoId: objeto.eventoId, tipoEvento: objeto.tipoEvento }
      : null;
  } catch {
    return null;
  }
}
