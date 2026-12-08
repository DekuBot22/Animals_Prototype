// Feature M4-010
// Consumidor de `VENTA_MOSTRADOR_REGISTRADA` (cola `farmacia.venta-mostrador-registrada`, con `.retry.30s`
// y `.dlq`). Solo traduce: valida el sobre (ConsumidorBase), abre la transacción con `evento_procesado`
// (inbox) y llama al caso de uso con la clínica y la zona horaria del sobre. Toda la lógica y la
// idempotencia están en `application/` y en la base de datos. Un aviso cuyo producto no se puede resolver
// (o cuyo movimiento la base rechaza de forma permanente) llega al procesador del inbox como error de
// negocio (RECHAZADO); aquí se reclasifica como `REVISION_MANUAL` para que el administrador de clínica lo
// revise y el aviso se pueda reprocesar.
import { Inject, Injectable } from '@nestjs/common';
import type { ProcesarEventoUseCase } from '../../../../../domain/ports/in/procesar-evento.use-case';
import {
  DESCONTAR_PRODUCTOS_VENDIDOS_USE_CASE,
  type DescontarProductosVendidosUseCase,
} from '../../../../../domain/ports/in/inventario/descontar-productos-vendidos.use-case';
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
import {
  CODIGOS_PARA_REVISION_MANUAL,
  ProcesadorConRevisionManual,
} from '../procesador-con-revision-manual';

/** Referencia desconocida (producto) y violación permanente de la base al guardar el movimiento. */
export const CODIGOS_DE_VENTA_PARA_REVISION_MANUAL: ReadonlySet<string> = new Set([
  ...CODIGOS_PARA_REVISION_MANUAL,
  'MOVIMIENTO_NO_REGISTRABLE',
]);

@Injectable()
export class VentaMostradorRegistradaConsumer extends ConsumidorBase {
  protected readonly tipoEvento = 'VENTA_MOSTRADOR_REGISTRADA';

  constructor(
    conexion: ConexionRabbit,
    @Inject(PROCESAR_EVENTO_USE_CASE) procesador: ProcesarEventoUseCase,
    contexto: ContextoPeticionService,
    @Inject(DESCONTAR_PRODUCTOS_VENDIDOS_USE_CASE)
    private readonly descontar: DescontarProductosVendidosUseCase,
    @Inject(EVENTO_PROCESADO_PORT) eventos: EventoProcesadoPort,
  ) {
    super(
      conexion,
      new ProcesadorConRevisionManual(procesador, eventos, CODIGOS_DE_VENTA_PARA_REVISION_MANUAL),
      contexto,
    );
  }

  protected async efecto(sobre: SobreEvento, tx: ContextoTransaccion): Promise<void> {
    const resultado = await this.descontar.descontar(
      sobre.clinicaId,
      sobre.zonaHoraria,
      sobre.datos,
      tx,
    );
    if (resultado.lotesNegativos.length > 0) {
      // BR-001: el hecho se registró; la alerta «Existencia negativa» es de M4-011 (aún no existe) y hoy
      // el lote negativo se ve en el kárdex.
      this.logger.warn(
        `Venta ${resultado.ventaId}: existencia negativa en ${resultado.lotesNegativos.length} lote(s)`,
      );
    }
  }
}
