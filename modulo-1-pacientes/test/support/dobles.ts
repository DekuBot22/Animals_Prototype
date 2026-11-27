// Feature BASE
// Dobles en memoria de los puertos (las pruebas de aquí no pueden tocar Prisma ni RabbitMQ).
import type { SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import type {
  EstadoEventoProcesado,
  EventoProcesadoPort,
  RegistroEventoProcesado,
} from '../../src/domain/ports/out/evento-procesado.port';
import type { OutboxPort, RegistroOutbox } from '../../src/domain/ports/out/outbox.port';
import type { PublicadorEventosPort } from '../../src/domain/ports/out/publicador-eventos.port';
import type {
  ContextoTransaccion,
  OpcionesTransaccion,
  TransaccionPort,
} from '../../src/domain/ports/out/transaccion.port';

/**
 * Transacción en memoria con rollback real: cada `ejecutar` trabaja sobre una copia de los
 * almacenes registrados y solo la confirma si el trabajo termina sin error.
 */
export class TransaccionMemoria implements TransaccionPort {
  readonly opcionesUsadas: Array<OpcionesTransaccion | undefined> = [];
  private readonly almacenes: Array<{ guardar(): () => void }> = [];

  registrar(almacen: { guardar(): () => void }): void {
    this.almacenes.push(almacen);
  }

  async ejecutar<T>(
    trabajo: (tx: ContextoTransaccion) => Promise<T>,
    opciones?: OpcionesTransaccion,
  ): Promise<T> {
    this.opcionesUsadas.push(opciones);
    const restauradores = this.almacenes.map((a) => a.guardar());
    try {
      return await trabajo({ __tipo: 'ContextoTransaccion' });
    } catch (error) {
      restauradores.forEach((restaurar) => restaurar());
      throw error;
    }
  }
}

export class OutboxMemoria implements OutboxPort {
  filas: Array<RegistroOutbox & { publicadoEn?: Date; ultimoError?: string }> = [];

  guardar(): () => void {
    const copia = this.filas.map((f) => ({ ...f }));
    return () => {
      this.filas = copia;
    };
  }

  async agregar(sobre: SobreEvento): Promise<void> {
    this.filas.push({
      id: `id-${this.filas.length + 1}`,
      eventoId: sobre.eventoId,
      tipoEvento: sobre.tipoEvento,
      routingKey: `test.${sobre.tipoEvento.toLowerCase()}`,
      sobre,
      intentos: 0,
    });
  }

  async tomarPendientes(limite: number): Promise<RegistroOutbox[]> {
    return this.filas.filter((f) => !f.publicadoEn).slice(0, limite);
  }

  async marcarPublicado(id: string): Promise<void> {
    const fila = this.filas.find((f) => f.id === id)!;
    fila.publicadoEn = new Date();
    fila.intentos += 1;
    fila.ultimoError = undefined;
  }

  async registrarFallo(id: string, error: string): Promise<void> {
    const fila = this.filas.find((f) => f.id === id)!;
    fila.intentos += 1;
    fila.ultimoError = error;
  }
}

export class EventosProcesadosMemoria implements EventoProcesadoPort {
  filas = new Map<string, RegistroEventoProcesado>();
  falla = false;

  guardar(): () => void {
    const copia = new Map(this.filas);
    return () => {
      this.filas = copia;
    };
  }

  async reclamar(evento: { eventoId: string; tipoEvento: string }, cola: string): Promise<boolean> {
    const previo = this.filas.get(evento.eventoId);
    if (previo && previo.estado !== 'REVISION_MANUAL') return false;
    this.filas.set(evento.eventoId, { ...evento, cola, estado: 'PROCESADO' });
    return true;
  }

  async registrarEstado(registro: RegistroEventoProcesado): Promise<void> {
    if (this.falla) throw new Error('base de datos caída');
    if (this.filas.get(registro.eventoId)?.estado === 'PROCESADO') return;
    this.filas.set(registro.eventoId, registro);
  }

  estadoDe(eventoId: string): EstadoEventoProcesado | undefined {
    return this.filas.get(eventoId)?.estado;
  }
}

export class PublicadorFalso implements PublicadorEventosPort {
  publicados: Array<{ routingKey: string; sobre: SobreEvento }> = [];
  /** Cuántas publicaciones fallan antes de empezar a funcionar. */
  fallosPendientes = 0;

  async publicar(routingKey: string, sobre: SobreEvento): Promise<void> {
    if (this.fallosPendientes > 0) {
      this.fallosPendientes -= 1;
      throw new Error('RabbitMQ no confirmó');
    }
    this.publicados.push({ routingKey, sobre });
  }
}
