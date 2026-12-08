// Feature M4-007
// Consumidor de `ATENCION_FINALIZADA` (cola `farmacia.atencion-finalizada`, con `.retry.30s` y `.dlq`).
// Solo traduce: valida el sobre (ConsumidorBase), abre la transacción con `evento_procesado` (inbox) y
// llama al caso de uso con la clínica del sobre. Toda la lógica y la idempotencia están en
// `application/` y en la base de datos. Un aviso cuyo producto o lote no se puede resolver llega al
// procesador del inbox como error de negocio (RECHAZADO); aquí se reclasifica como `REVISION_MANUAL`
// (el plan lo pide así) para que el administrador de clínica lo revise y el aviso se pueda reprocesar:
// un RECHAZADO no se reprocesa, un REVISION_MANUAL sí.
import { Inject, Injectable } from '@nestjs/common';
import type { ProcesarEventoUseCase } from '../../../../../domain/ports/in/procesar-evento.use-case';
import {
  DESCONTAR_INSUMOS_APLICADOS_USE_CASE,
  type DescontarInsumosAplicadosUseCase,
} from '../../../../../domain/ports/in/inventario/descontar-insumos-aplicados.use-case';
import {
  EVENTO_PROCESADO_PORT,
  type EventoProcesadoPort,
} from '../../../../../domain/ports/out/evento-procesado.port';
import { PROCESAR_EVENTO_USE_CASE } from '../../../../../domain/ports/in/procesar-evento.use-case';
import type { SobreEvento } from '../../../../../domain/model/shared/sobre-evento';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../http/contexto/contexto-peticion.service';
import { ConexionRabbit } from '../../../out/messaging/conexion-rabbit';
import { ConsumidorBase } from '../consumidor-base';
import { ProcesadorConRevisionManual } from '../procesador-con-revision-manual';

@Injectable()
export class AtencionFinalizadaConsumer extends ConsumidorBase {
  protected readonly tipoEvento = 'ATENCION_FINALIZADA';

  constructor(
    conexion: ConexionRabbit,
    @Inject(PROCESAR_EVENTO_USE_CASE) procesador: ProcesarEventoUseCase,
    contexto: ContextoPeticionService,
    @Inject(DESCONTAR_INSUMOS_APLICADOS_USE_CASE)
    private readonly descontar: DescontarInsumosAplicadosUseCase,
    @Inject(EVENTO_PROCESADO_PORT) eventos: EventoProcesadoPort,
  ) {
    super(conexion, new ProcesadorConRevisionManual(procesador, eventos), contexto);
  }

  protected async efecto(sobre: SobreEvento, tx: ContextoTransaccion): Promise<void> {
    const resultado = await this.descontar.descontar(sobre.clinicaId, sobre.datos, tx);
    if (resultado.lotesNegativos.length > 0) {
      // BR-001: el hecho se registró; la alerta «Existencia negativa» la muestra el kardex (M4-011).
      this.logger.warn(
        `Atención ${resultado.atencionId}: existencia negativa en ${resultado.lotesNegativos.length} lote(s)`,
      );
    }
  }
}
