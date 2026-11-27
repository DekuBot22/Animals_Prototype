// Feature BASE
// Conexión con RabbitMQ (`amqplib`, solo en infrastructure/). Reconecta con espera creciente,
// vuelve a declarar la topología en cada conexión y avisa a los consumidores para que se
// suscriban de nuevo. Con `RABBITMQ_URL` vacía queda desactivada (pruebas sin broker).
import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { connect, type ConfirmChannel, type ChannelModel } from 'amqplib';
import { ENTORNO, type Entorno } from '../../../config/entorno';
import { MODULO } from '../../../config/modulo.config';
import type { ConfiguracionModulo } from '../../../config/modulo.config.tipos';
import { CONFIGURACION_MODULO } from './outbox.repository';
import { usaMensajeria } from '../../../config/modulo.utilidades';
import { declararTopologia } from './topologia';

/** Abre una conexión AMQP (se sustituye en pruebas). */
export type FabricaConexionAmqp = (url: string) => Promise<ChannelModel>;
export const FABRICA_AMQP = Symbol('FABRICA_AMQP');
export const fabricaAmqpReal: FabricaConexionAmqp = (url) => connect(url) as Promise<ChannelModel>;

export interface OpcionesConexionRabbit {
  esperaInicialMs: number;
  esperaMaximaMs: number;
}
export const OPCIONES_CONEXION_RABBIT = Symbol('OPCIONES_CONEXION_RABBIT');

export class BrokerNoDisponibleError extends Error {
  constructor(mensaje = 'RabbitMQ no está disponible') {
    super(mensaje);
    this.name = 'BrokerNoDisponibleError';
  }
}

export type AlConectar = (canal: ConfirmChannel) => Promise<void> | void;

@Injectable()
export class ConexionRabbit implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ConexionRabbit.name);
  private conexion?: ChannelModel;
  private canalPublicacion?: ConfirmChannel;
  private readonly suscriptores: AlConectar[] = [];
  private readonly canalesAbiertos = new Set<ConfirmChannel>();
  private temporizador?: NodeJS.Timeout;
  private cerrando = false;
  private espera: number;

  private readonly opciones: OpcionesConexionRabbit;

  constructor(
    @Inject(ENTORNO) private readonly entorno: Entorno,
    @Inject(FABRICA_AMQP) private readonly fabrica: FabricaConexionAmqp,
    @Optional() @Inject(OPCIONES_CONEXION_RABBIT) opciones?: OpcionesConexionRabbit,
    @Optional() @Inject(CONFIGURACION_MODULO) private readonly modulo: ConfiguracionModulo = MODULO,
  ) {
    this.opciones = opciones ?? { esperaInicialMs: 1_000, esperaMaximaMs: 30_000 };
    this.espera = this.opciones.esperaInicialMs;
  }

  /** Sin `RABBITMQ_URL`, o un servicio que ni publica ni consume (por ejemplo M0). */
  estaDesactivada(): boolean {
    return this.entorno.rabbitmqUrl === '' || !usaMensajeria(this.modulo);
  }

  estaConectada(): boolean {
    return this.conexion !== undefined && this.canalPublicacion !== undefined;
  }

  onModuleInit(): void {
    if (this.estaDesactivada()) {
      this.logger.warn('Mensajería desactivada (RABBITMQ_URL vacía o el servicio no usa eventos)');
      return;
    }
    void this.intentarConectar();
  }

  /** Registra qué hacer cada vez que hay conexión (y de inmediato si ya la hay). */
  async alConectar(accion: AlConectar): Promise<void> {
    this.suscriptores.push(accion);
    if (this.estaConectada() && this.conexion) {
      const canal = await this.crearCanal();
      await accion(canal);
    }
  }

  /** Canal con *publisher confirms* para publicar; falla si no hay conexión. */
  obtenerCanalPublicacion(): ConfirmChannel {
    if (!this.canalPublicacion) throw new BrokerNoDisponibleError();
    return this.canalPublicacion;
  }

  /** Canal propio (cada consumidor usa el suyo). */
  async crearCanal(): Promise<ConfirmChannel> {
    if (!this.conexion) throw new BrokerNoDisponibleError();
    const canal = await this.conexion.createConfirmChannel();
    this.canalesAbiertos.add(canal);
    canal.on('close', () => this.canalesAbiertos.delete(canal));
    canal.on('error', (error: Error) => this.logger.warn(`Error en canal AMQP: ${error.message}`));
    return canal;
  }

  async onModuleDestroy(): Promise<void> {
    this.cerrando = true;
    if (this.temporizador) clearTimeout(this.temporizador);
    await this.cerrarConexion();
  }

  private async intentarConectar(): Promise<void> {
    if (this.cerrando) return;
    try {
      const conexion = await this.fabrica(this.entorno.rabbitmqUrl);
      const canal = await conexion.createConfirmChannel();
      await declararTopologia(canal, this.modulo);

      conexion.on('error', (error: Error) =>
        this.logger.warn(`Error de conexión AMQP: ${error.message}`),
      );
      conexion.on('close', () => this.alPerderConexion(conexion));
      this.conexion = conexion;
      this.canalPublicacion = canal;
      this.espera = this.opciones.esperaInicialMs;
      this.logger.log('Conectado a RabbitMQ; topología declarada');

      for (const accion of this.suscriptores) {
        try {
          await accion(await this.crearCanal());
        } catch (error) {
          this.logger.error(`Falló la suscripción tras conectar: ${String(error)}`);
        }
      }
    } catch (error) {
      this.logger.warn(
        `No se pudo conectar a RabbitMQ (reintento en ${this.espera} ms): ${String(error)}`,
      );
      await this.cerrarConexion();
      this.programarReconexion();
    }
  }

  private alPerderConexion(conexion: ChannelModel): void {
    if (this.conexion !== conexion) return;
    this.conexion = undefined;
    this.canalPublicacion = undefined;
    this.canalesAbiertos.clear();
    if (this.cerrando) return;
    this.logger.warn('Conexión con RabbitMQ perdida; reconectando');
    this.programarReconexion();
  }

  private programarReconexion(): void {
    if (this.cerrando || this.temporizador) return;
    const espera = this.espera;
    this.espera = Math.min(this.espera * 2, this.opciones.esperaMaximaMs);
    this.temporizador = setTimeout(() => {
      this.temporizador = undefined;
      void this.intentarConectar();
    }, espera);
    this.temporizador.unref?.();
  }

  private async cerrarConexion(): Promise<void> {
    const conexion = this.conexion;
    this.conexion = undefined;
    this.canalPublicacion = undefined;
    this.canalesAbiertos.clear();
    try {
      await conexion?.close();
    } catch {
      // ya estaba cerrada
    }
  }
}
