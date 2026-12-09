// Feature BASE
// Consumidor base (inbox). Cada feature de tipo evento extiende esta clase, declara el
// `tipoEvento` que consume (debe estar en `colasConsumidas` de modulo.config.ts) e implementa
// `efecto(sobre, tx)`. Aquí vive la mecánica de RabbitMQ: ack manual, reintento a `.retry.30s`
// con `x-retry-count` (máx. 5) y envío a `.dlq`. La decisión (idempotencia, PROCESADO /
// RECHAZADO / REVISION_MANUAL) la toma ProcesarEventoService.
import { Logger, OnModuleInit } from '@nestjs/common';
import type { ConfirmChannel, ConsumeMessage, Options } from 'amqplib';
import type { DatosContexto } from '../../../../domain/model/shared/contexto';
import type { SobreEvento } from '../../../../domain/model/shared/sobre-evento';
import type { ProcesarEventoUseCase } from '../../../../domain/ports/in/procesar-evento.use-case';
import type { ContextoTransaccion } from '../../../../domain/ports/out/transaccion.port';
import type { ColaConsumidaConfig, ConfiguracionModulo } from '../../../config/modulo.config.tipos';
import { MODULO } from '../../../config/modulo.config';
import { ContextoPeticionService } from '../http/contexto/contexto-peticion.service';
import { ConexionRabbit } from '../../out/messaging/conexion-rabbit';
import { publicarConfirmado } from '../../out/messaging/publicador-rabbit';
import { CABECERA_REINTENTOS, exchangeDirecto, nombresDeCola } from '../../out/messaging/topologia';

export abstract class ConsumidorBase implements OnModuleInit {
  protected readonly logger = new Logger(this.constructor.name);
  /** Tipo de evento que consume; debe existir en `colasConsumidas`. */
  protected abstract readonly tipoEvento: string;

  constructor(
    protected readonly conexion: ConexionRabbit,
    protected readonly procesador: ProcesarEventoUseCase,
    protected readonly contexto: ContextoPeticionService,
    protected readonly modulo: ConfiguracionModulo = MODULO,
  ) {}

  /** Efecto del evento, dentro de la transacción donde se registra `evento_procesado`. */
  protected abstract efecto(sobre: SobreEvento, tx: ContextoTransaccion): Promise<void>;

  get configuracionCola(): ColaConsumidaConfig {
    const cola = this.modulo.colasConsumidas.find((c) => c.tipoEvento === this.tipoEvento);
    if (!cola) {
      throw new Error(`${this.tipoEvento} no está en colasConsumidas de modulo.config.ts`);
    }
    return cola;
  }

  async onModuleInit(): Promise<void> {
    const cola = this.configuracionCola; // falla al arrancar si la config no coincide
    if (this.conexion.estaDesactivada()) return;
    await this.conexion.alConectar(async (canal) => {
      await canal.prefetch(10);
      await canal.consume(cola.cola, (mensaje) => void this.manejarMensaje(canal, mensaje));
      this.logger.log(`Consumiendo ${cola.cola}`);
    });
  }

  async manejarMensaje(canal: ConfirmChannel, mensaje: ConsumeMessage | null): Promise<void> {
    if (mensaje === null) return; // cancelación de la suscripción por el broker
    const cola = this.configuracionCola.cola;
    const nombres = nombresDeCola(cola);
    const directo = exchangeDirecto(this.modulo);
    const cabeceras = mensaje.properties.headers ?? {};
    const previos = Number(cabeceras[CABECERA_REINTENTOS]);
    const reintentos = Number.isInteger(previos) && previos > 0 ? previos : 0;

    try {
      const resultado = await this.procesador.procesar(
        mensaje.content,
        { cola, reintentos, tipoEsperado: this.tipoEvento },
        (sobre, tx) => this.contexto.iniciar(contextoDeSobre(sobre), () => this.efecto(sobre, tx)),
      );

      if (resultado.accion === 'ACK') {
        canal.ack(mensaje);
        return;
      }
      if (resultado.accion === 'REINTENTAR') {
        this.logger.warn(`Reintento ${resultado.intento} de ${cola}: ${resultado.motivo}`);
        await publicarConfirmado(canal, directo, nombres.reintento, mensaje.content, {
          ...opcionesDe(mensaje),
          headers: { ...cabeceras, [CABECERA_REINTENTOS]: resultado.intento },
        });
        canal.ack(mensaje);
        return;
      }
      this.logger.error(
        `${cola} → DLQ (${resultado.estado}/${resultado.codigoError}): ${resultado.motivo}`,
      );
      await publicarConfirmado(canal, directo, nombres.dlq, mensaje.content, {
        ...opcionesDe(mensaje),
        headers: {
          ...cabeceras,
          'x-estado': resultado.estado,
          'x-codigo-error': resultado.codigoError,
          'x-motivo': resultado.motivo.slice(0, 500),
        },
      });
      canal.ack(mensaje);
    } catch (error) {
      // Si el canal se cerró, RabbitMQ vuelve a entregar el mensaje pendiente.
      try {
        canal.nack(mensaje, false, true);
      } catch (errorNack) {
        this.logger.warn(
          `No se pudo devolver el mensaje de ${cola}: ${String(errorNack)} (fallo original: ${String(error)})`,
        );
        return;
      }
      this.logger.error(`No se pudo gestionar el mensaje de ${cola}: ${String(error)}`);
    }
  }
}

/** Propiedades que se conservan al reenviar el mensaje a la cola de reintento o a la DLQ. */
function opcionesDe(mensaje: ConsumeMessage): Options.Publish {
  const p = mensaje.properties;
  return {
    persistent: true,
    contentType: p.contentType,
    messageId: p.messageId,
    correlationId: p.correlationId,
    type: p.type,
    appId: p.appId,
  };
}

function contextoDeSobre(sobre: SobreEvento): DatosContexto {
  return {
    clinicaId: sobre.clinicaId,
    roles: [],
    sedes: [],
    zonaHoraria: sobre.zonaHoraria,
    correlacionId: sobre.correlacionId,
  };
}
