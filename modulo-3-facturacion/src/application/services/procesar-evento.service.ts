// Feature BASE
// Inbox: decide qué hacer con un mensaje recibido. Registra `evento_procesado` en la MISMA
// transacción que el efecto (idempotencia) y clasifica el resultado:
//   PROCESADO        efecto aplicado (o duplicado ya procesado): ack.
//   RECHAZADO        sobre malformado/inválido o error de negocio no recuperable: DLQ.
//   REVISION_MANUAL  error permanente de datos o falla transitoria con reintentos agotados: DLQ.
// Los demás errores se reintentan hasta 5 veces, incluidos los ErrorDominio 424/5xx.
import { ErrorDominio } from '../../domain/errors/error-dominio';
import type {
  EfectoDeEvento,
  OpcionesProcesamiento,
  ProcesarEventoUseCase,
  ResultadoProcesamiento,
} from '../../domain/ports/in/procesar-evento.use-case';
import type { EventoProcesadoPort } from '../../domain/ports/out/evento-procesado.port';
import type { TransaccionPort } from '../../domain/ports/out/transaccion.port';
import { PATRON_UUID, validarSobre } from '../../domain/model/shared/sobre-evento';

export const MAXIMO_REINTENTOS = 5;

export interface OpcionesProcesarEvento {
  maximoReintentos: number;
  esErrorPermanente?: (error: unknown) => boolean;
  /** Aviso cuando no se pudo dejar constancia en `evento_procesado` (se sigue hacia la DLQ). */
  advertir?: (mensaje: string, error?: unknown) => void;
}

export class ProcesarEventoService implements ProcesarEventoUseCase {
  private readonly maximoReintentos: number;
  private readonly esErrorPermanente: OpcionesProcesarEvento['esErrorPermanente'];
  private readonly advertir: (mensaje: string, error?: unknown) => void;

  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly eventosProcesados: EventoProcesadoPort,
    opciones: Partial<OpcionesProcesarEvento> = {},
  ) {
    this.maximoReintentos = opciones.maximoReintentos ?? MAXIMO_REINTENTOS;
    this.esErrorPermanente = opciones.esErrorPermanente;
    this.advertir = opciones.advertir ?? (() => undefined);
  }

  async procesar(
    contenido: string | Uint8Array,
    opciones: OpcionesProcesamiento,
    efecto: EfectoDeEvento,
  ): Promise<ResultadoProcesamiento> {
    let objeto: unknown;
    try {
      objeto = JSON.parse(
        typeof contenido === 'string' ? contenido : Buffer.from(contenido).toString('utf8'),
      );
    } catch {
      return this.rechazo(undefined, opciones, 'SOBRE_MALFORMADO', 'El mensaje no es JSON válido');
    }

    const validacion = validarSobre(objeto);
    if (!validacion.valido) {
      const motivo = validacion.problemas.map((p) => `${p.campo}: ${p.problema}`).join('; ');
      return this.rechazo(objeto, opciones, 'SOBRE_INVALIDO', motivo);
    }
    const sobre = validacion.sobre;
    if (opciones.tipoEsperado && sobre.tipoEvento !== opciones.tipoEsperado) {
      return this.rechazo(
        sobre,
        opciones,
        'TIPO_EVENTO_NO_ESPERADO',
        `La cola ${opciones.cola} espera ${opciones.tipoEsperado} y llegó ${sobre.tipoEvento}`,
      );
    }

    try {
      const aplicado = await this.transaccion.ejecutar(async (tx) => {
        const reclamado = await this.eventosProcesados.reclamar(sobre, opciones.cola, tx);
        if (!reclamado) return false;
        await efecto(sobre, tx);
        return true;
      });
      return { accion: 'ACK', estado: 'PROCESADO', duplicado: !aplicado, sobre };
    } catch (error) {
      if (esErrorDeNegocio(error)) {
        return this.rechazo(sobre, opciones, error.codigo, error.message);
      }
      const permanente = this.esErrorPermanente?.(error);
      const motivo = permanente
        ? 'El efecto viola una restricción de la base de datos'
        : error instanceof Error
          ? error.message
          : String(error);
      if (!permanente && opciones.reintentos < this.maximoReintentos) {
        return { accion: 'REINTENTAR', intento: opciones.reintentos + 1, motivo };
      }
      const codigoError = permanente ? 'ERROR_PERMANENTE_DE_DATOS' : 'REINTENTOS_AGOTADOS';
      await this.dejarConstancia(sobre, opciones.cola, 'REVISION_MANUAL', codigoError, motivo);
      return { accion: 'DLQ', estado: 'REVISION_MANUAL', codigoError, motivo };
    }
  }

  private async rechazo(
    sobre: unknown,
    opciones: OpcionesProcesamiento,
    codigoError: string,
    motivo: string,
  ): Promise<ResultadoProcesamiento> {
    const identidad = identidadDe(sobre);
    if (identidad) {
      await this.dejarConstancia(identidad, opciones.cola, 'RECHAZADO', codigoError, motivo);
    }
    return { accion: 'DLQ', estado: 'RECHAZADO', codigoError, motivo };
  }

  private async dejarConstancia(
    evento: { eventoId: string; tipoEvento: string },
    cola: string,
    estado: 'RECHAZADO' | 'REVISION_MANUAL',
    codigoError: string,
    motivo: string,
  ): Promise<void> {
    try {
      await this.eventosProcesados.registrarEstado({
        eventoId: evento.eventoId,
        tipoEvento: evento.tipoEvento,
        cola,
        estado,
        codigoError,
        motivo: motivo.slice(0, 1000),
      });
    } catch (error) {
      this.advertir(`No se pudo registrar ${estado} de ${evento.eventoId}`, error);
    }
  }
}

function esErrorDeNegocio(error: unknown): error is ErrorDominio {
  return error instanceof ErrorDominio && error.http < 500 && error.http !== 424;
}

function identidadDe(sobre: unknown): { eventoId: string; tipoEvento: string } | undefined {
  if (typeof sobre !== 'object' || sobre === null) return undefined;
  const { eventoId, tipoEvento } = sobre as Record<string, unknown>;
  if (typeof eventoId !== 'string' || !PATRON_UUID.test(eventoId)) return undefined;
  return { eventoId, tipoEvento: typeof tipoEvento === 'string' ? tipoEvento : 'DESCONOCIDO' };
}
