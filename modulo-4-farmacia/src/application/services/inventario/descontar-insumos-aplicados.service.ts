// Feature M4-007
// Caso de uso «Descontar insumos aplicados» (US1, FR-001 a FR-004, BR-001). Por cada insumo de la
// atención registra una `SALIDA_ATENCION` con `movimientos.mover` (el mismo servicio de movimientos de
// M4-003 y M4-005), bloqueando el lote antes de mover. Los hechos no se rechazan: la salida se registra
// aunque deje el lote negativo y aunque el lote esté vencido. Solo se deja sin descontar el aviso cuyo
// producto o lote no se puede resolver (otro producto, otra sede, inexistente, producto con lote sin
// `loteId`): lanza un error de negocio y, como corre dentro de la transacción del inbox, no queda
// ninguna salida de ese aviso. La idempotencia por línea (`lineaId`) evita descontar dos veces.
// Evita el interbloqueo entre avisos: primero resuelve todos los lotes, luego toma los candados en
// orden ascendente de `loteId` y solo después mueve. Si el producto sin manejo de lote aún no tiene
// su lote técnico `SIN-LOTE` en la sede, lo crea en la misma transacción con la misma regla de M4-003
// (`Lote.nuevo` + `LoteRepositoryPort.asegurar`): los hechos no se rechazan (BR-001).
import { LoteNoValidoError } from '../../../domain/errors/lote-no-valido.error';
import { LoteObligatorioError } from '../../../domain/errors/lote-obligatorio.error';
import { ProductoNoEncontradoError } from '../../../domain/errors/producto-no-encontrado.error';
import {
  leerInsumosDeAtencion,
  quedoNegativo,
  REFERENCIA_DE_SALIDA_POR_ATENCION,
  type SalidaAtencion,
} from '../../../domain/model/inventario/salida-atencion';
import type {
  DescontarInsumosAplicadosUseCase,
  ResultadoDeDescuento,
} from '../../../domain/ports/in/inventario/descontar-insumos-aplicados.use-case';
import { CODIGO_LOTE_TECNICO, Lote } from '../../../domain/model/inventario/lote';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type { LoteRepositoryPort } from '../../../domain/ports/out/inventario/lote.repository.port';
import type { ProductoRepositoryPort } from '../../../domain/ports/out/catalogo/producto.repository.port';
import type { AjusteInventarioRepositoryPort } from '../../../domain/ports/out/inventario/ajuste-inventario.repository.port';
import type { MovimientoInventarioRepositoryPort } from '../../../domain/ports/out/inventario/movimiento-inventario.repository.port';
import type { SalidaAtencionRepositoryPort } from '../../../domain/ports/out/inventario/salida-atencion.repository.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';

export class DescontarInsumosAplicadosService implements DescontarInsumosAplicadosUseCase {
  constructor(
    private readonly productos: ProductoRepositoryPort,
    private readonly salidas: SalidaAtencionRepositoryPort,
    /** Se reutiliza `bloquearLote` de M4-005: toma el candado de la fila y valida clínica/sede/producto. */
    private readonly lotes: AjusteInventarioRepositoryPort,
    private readonly movimientos: MovimientoInventarioRepositoryPort,
    /** `asegurar` de M4-003: crea el lote técnico si falta y no falla si otro aviso lo crea a la vez. */
    private readonly lotesDeEntrada: LoteRepositoryPort,
    private readonly ids: GeneradorIdPort,
    private readonly reloj: RelojPort,
  ) {}

  async descontar(
    clinicaId: string,
    datos: unknown,
    tx: ContextoTransaccion,
  ): Promise<ResultadoDeDescuento> {
    const atencion = leerInsumosDeAtencion(datos);
    let descontadas = 0;
    let yaRegistradas = 0;
    const negativos = new Set<string>();

    // 1. Líneas pendientes (primera revisión de idempotencia, todavía sin candado).
    const pendientes: SalidaAtencion[] = [];
    for (const salida of atencion.salidas) {
      if (await this.salidas.existeSalidaDeLinea(clinicaId, salida.lineaId, tx)) {
        yaRegistradas += 1;
      } else {
        pendientes.push(salida);
      }
    }

    // 2. Cada línea pendiente a su lote (incluido el técnico, que se crea si falta).
    const tecnicos = await this.resolverLotesTecnicos(clinicaId, atencion.sedeId, pendientes, tx);
    const destinos = pendientes.map((s) => (s.esSinLote ? tecnicos.get(s.productoId)! : s.loteId!));

    // 3. Candados en orden ascendente de loteId: dos avisos con los mismos lotes en distinto orden
    //    esperan en la misma secuencia y no se interbloquean.
    const productoDeLote = new Map<string, string>();
    pendientes.forEach((s, i) => {
      if (!productoDeLote.has(destinos[i])) productoDeLote.set(destinos[i], s.productoId);
    });
    const bloqueados = new Map<string, Lote>();
    for (const loteId of [...productoDeLote.keys()].sort()) {
      const lote = await this.lotes.bloquearLote(
        clinicaId,
        atencion.sedeId,
        productoDeLote.get(loteId)!,
        loteId,
        tx,
      );
      if (!lote) throw new LoteNoValidoError();
      bloqueados.set(loteId, lote);
    }

    // 4. Los movimientos, en el orden del aviso.
    for (const [i, salida] of pendientes.entries()) {
      const lote = bloqueados.get(destinos[i])!;
      // Un mismo lote pedido con dos productos distintos: el segundo no le corresponde.
      if (lote.productoId !== salida.productoId) throw new LoteNoValidoError();
      // Segunda revisión ya con el candado del lote: si otro aviso con la misma línea (reenvío con otro
      // eventoId) estaba en curso, aquí ya ve su salida confirmada y no descuenta dos veces.
      if (await this.salidas.existeSalidaDeLinea(clinicaId, salida.lineaId, tx)) {
        yaRegistradas += 1;
        continue;
      }

      // Sin tope de existencia (BR-001): el hecho ocurrió. Un lote vencido también se descuenta.
      const { saldoLote } = await this.movimientos.mover(
        clinicaId,
        salida.sedeId,
        salida.productoId,
        lote.id,
        salida.cantidadConSigno,
        {
          tipo: 'SALIDA_ATENCION',
          origenTipo: 'ATENCION',
          origenId: salida.atencionId,
          origenLineaId: salida.lineaId,
          referencia: REFERENCIA_DE_SALIDA_POR_ATENCION,
          costoUnitario: null,
          ocurridoEn: salida.ocurridoEn,
          registradoPor: null,
        },
        tx,
      );
      descontadas += 1;
      if (quedoNegativo(saldoLote)) negativos.add(lote.id);
      else negativos.delete(lote.id);
    }
    return {
      atencionId: atencion.atencionId,
      descontadas,
      yaRegistradas,
      lotesNegativos: [...negativos],
    };
  }

  /**
   * Lote técnico `SIN-LOTE` de cada producto sin `loteId` del aviso. El producto debe existir en la
   * clínica (archivado también: el hecho ya ocurrió, BR-001) y no manejar lote. Si la sede aún no tiene
   * el lote técnico se crea aquí, sin existencia, con `Lote.nuevo` y `asegurar` (la misma regla de
   * M4-003); el descuento lo deja negativo y el kárdex lo muestra. Los productos se recorren en orden
   * de id para que dos avisos que crean técnicos a la vez los inserten en la misma secuencia.
   */
  private async resolverLotesTecnicos(
    clinicaId: string,
    sedeId: string,
    pendientes: SalidaAtencion[],
    tx: ContextoTransaccion,
  ): Promise<Map<string, string>> {
    const sinLote = new Set<string>();
    for (const salida of pendientes) {
      if (!salida.esSinLote || sinLote.has(salida.productoId)) continue;
      const producto = await this.productos.buscar(clinicaId, salida.productoId, tx);
      if (!producto) throw new ProductoNoEncontradoError();
      if (producto.manejaLote) throw new LoteObligatorioError();
      sinLote.add(salida.productoId);
    }
    const tecnicos = new Map<string, string>();
    for (const productoId of [...sinLote].sort()) {
      const existente = await this.salidas.buscarLoteTecnico(clinicaId, sedeId, productoId, tx);
      const lote =
        existente ??
        (await this.lotesDeEntrada.asegurar(
          Lote.nuevo(
            {
              id: this.ids.nuevoId(),
              clinicaId,
              sedeId,
              productoId,
              codigoLote: CODIGO_LOTE_TECNICO,
              fechaVencimiento: null,
            },
            this.reloj.ahora(),
          ),
          tx,
        ));
      tecnicos.set(productoId, lote.id);
    }
    return tecnicos;
  }
}
