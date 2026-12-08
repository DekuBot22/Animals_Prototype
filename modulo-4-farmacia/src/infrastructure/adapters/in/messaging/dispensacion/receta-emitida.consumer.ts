// Feature M4-008
// Consumidor de `RECETA_EMITIDA` (cola `farmacia.receta-emitida`, con `.retry.30s` y `.dlq`). Solo
// traduce: valida el sobre (ConsumidorBase), abre la transacción con `evento_procesado` (inbox) y llama
// al caso de uso con la clínica del sobre. Clasificación (la misma que M4-007, reutilizada):
//   - DATOS_INVALIDOS (aviso mal armado)         → RECHAZADO + DLQ, sin reintentos.
//   - RECETA_EN_CONFLICTO (recetaId de otra clínica) → REVISION_MANUAL + DLQ, sin reintentos.
//   - RECETA_NO_GUARDABLE (violación permanente de la base: única, clave foránea, CHECK, valor largo)
//                                                → REVISION_MANUAL + DLQ, sin reintentos.
//   - Falla transitoria (base de datos, red)      → `.retry.30s` hasta 5 veces; luego DLQ.
// Un producto desconocido NO es un error: el ítem se guarda «se compra afuera».
import { Inject, Injectable } from '@nestjs/common';
import {
  PROCESAR_EVENTO_USE_CASE,
  type ProcesarEventoUseCase,
} from '../../../../../domain/ports/in/procesar-evento.use-case';
import {
  REGISTRAR_RECETA_POR_DISPENSAR_USE_CASE,
  type RegistrarRecetaPorDispensarUseCase,
} from '../../../../../domain/ports/in/dispensacion/registrar-receta-por-dispensar.use-case';
import {
  EVENTO_PROCESADO_PORT,
  type EventoProcesadoPort,
} from '../../../../../domain/ports/out/evento-procesado.port';
import type { SobreEvento } from '../../../../../domain/model/shared/sobre-evento';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../http/contexto/contexto-peticion.service';
import { ConexionRabbit } from '../../../out/messaging/conexion-rabbit';
import { ConsumidorBase } from '../consumidor-base';
import { ProcesadorConRevisionManual } from '../procesador-con-revision-manual';

/** Errores de estado imposible o de la base: el aviso es válido, pero no se puede guardar sin revisión. */
export const CODIGOS_DE_RECETA_PARA_REVISION_MANUAL: ReadonlySet<string> = new Set([
  'RECETA_EN_CONFLICTO',
  'RECETA_NO_GUARDABLE',
]);

@Injectable()
export class RecetaEmitidaConsumer extends ConsumidorBase {
  protected readonly tipoEvento = 'RECETA_EMITIDA';

  constructor(
    conexion: ConexionRabbit,
    @Inject(PROCESAR_EVENTO_USE_CASE) procesador: ProcesarEventoUseCase,
    contexto: ContextoPeticionService,
    @Inject(REGISTRAR_RECETA_POR_DISPENSAR_USE_CASE)
    private readonly registrar: RegistrarRecetaPorDispensarUseCase,
    @Inject(EVENTO_PROCESADO_PORT) eventos: EventoProcesadoPort,
  ) {
    super(
      conexion,
      new ProcesadorConRevisionManual(procesador, eventos, CODIGOS_DE_RECETA_PARA_REVISION_MANUAL),
      contexto,
    );
  }

  protected async efecto(sobre: SobreEvento, tx: ContextoTransaccion): Promise<void> {
    const resultado = await this.registrar.registrar(sobre.clinicaId, sobre.datos, tx);
    if (resultado.yaRegistrada) {
      this.logger.log(`Receta ${resultado.recetaId} ya estaba registrada: reenvío sin efecto`);
    }
  }
}
