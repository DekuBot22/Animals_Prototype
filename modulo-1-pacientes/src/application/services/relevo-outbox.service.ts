// Feature BASE
// Relevo del outbox: toma los eventos pendientes con bloqueo (`FOR UPDATE SKIP LOCKED`), los
// publica con confirmación del broker y los marca. Si publicar falla, registra `intentos` y
// `ultimo_error` y corta el ciclo para no desordenar los eventos siguientes; el próximo ciclo
// reintenta. Entrega al menos una vez.
import type {
  RelevoOutboxUseCase,
  ResultadoCicloOutbox,
} from '../../domain/ports/in/relevo-outbox.use-case';
import type { OutboxPort } from '../../domain/ports/out/outbox.port';
import type { PublicadorEventosPort } from '../../domain/ports/out/publicador-eventos.port';
import type { TransaccionPort } from '../../domain/ports/out/transaccion.port';

export interface OpcionesRelevoOutbox {
  tamanoLote: number;
  timeoutTransaccionMs: number;
}

export const OPCIONES_RELEVO_POR_DEFECTO: OpcionesRelevoOutbox = {
  tamanoLote: 50,
  timeoutTransaccionMs: 30_000,
};

export class RelevoOutboxService implements RelevoOutboxUseCase {
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly outbox: OutboxPort,
    private readonly publicador: PublicadorEventosPort,
    private readonly opciones: OpcionesRelevoOutbox = OPCIONES_RELEVO_POR_DEFECTO,
  ) {}

  async ejecutarCiclo(): Promise<ResultadoCicloOutbox> {
    return this.transaccion.ejecutar(
      async (tx) => {
        const pendientes = await this.outbox.tomarPendientes(this.opciones.tamanoLote, tx);
        let publicados = 0;
        let fallidos = 0;
        for (const registro of pendientes) {
          try {
            await this.publicador.publicar(registro.routingKey, registro.sobre);
          } catch (error) {
            fallidos += 1;
            await this.outbox.registrarFallo(registro.id, mensajeDe(error), tx);
            break;
          }
          await this.outbox.marcarPublicado(registro.id, tx);
          publicados += 1;
        }
        return { publicados, fallidos };
      },
      { timeoutMs: this.opciones.timeoutTransaccionMs },
    );
  }
}

function mensajeDe(error: unknown): string {
  const texto = error instanceof Error ? error.message : String(error);
  return texto.slice(0, 1000);
}
