// Feature M4-010
// Caso de uso «Descontar productos vendidos» (US1, FR-001 a FR-004, BR-001). Por cada línea de la venta
// de mostrador reparte la cantidad entre los lotes vigentes de la sede en orden FEFO (`AsignadorFefo` de
// M4-009, a través de `repartirVenta`) y registra una `SALIDA_VENTA` por lote con `movimientos.mover`
// (el mismo servicio de M4-003, M4-005 y M4-007). Lo que no alcanza, también si solo hay lotes vencidos,
// sale del lote técnico `SIN-LOTE` de la sede, que puede quedar negativo: los hechos no se rechazan.
// Orden de trabajo, todo dentro de la transacción del inbox:
//   1. Primera revisión de idempotencia por línea (`origen_tipo = VENTA_MOSTRADOR` y la línea).
//   2. Productos de las líneas pendientes (archivados también: el hecho ya ocurrió).
//   3. Lote técnico `SIN-LOTE` de TODOS los productos pendientes (con y sin manejo de lote), en orden
//      ascendente de `productoId`, creado con `Lote.nuevo` + `asegurar` si falta. Es el ÚNICO paso que
//      inserta filas y va antes de cualquier candado: así dos avisos con productos en orden cruzado no
//      se interbloquean por un INSERT hecho con candados en la mano.
//   4. Lotes candidatos (vigentes con existencia y los técnicos) y candados de TODOS, una sola vez, en
//      orden ascendente de `loteId`. Los candidatos se listan antes del candado: una entrada que llegue
//      justo antes queda fuera de este reparto y el faltante va al técnico.
//   5. Por línea: segunda revisión de idempotencia (ya con candados), reparto FEFO con las existencias
//      que devolvió el candado (no con saldos leídos antes) y los movimientos.
// Un producto sin manejo de lote sale entero del técnico.
import { LoteNoValidoError } from '../../../domain/errors/lote-no-valido.error';
import { ProductoNoEncontradoError } from '../../../domain/errors/producto-no-encontrado.error';
import type { Producto } from '../../../domain/model/catalogo/producto';
import { CODIGO_LOTE_TECNICO, Lote } from '../../../domain/model/inventario/lote';
import { quedoNegativo } from '../../../domain/model/inventario/salida-atencion';
import {
  cantidadDeSalidaConSigno,
  leerVentaMostrador,
  REFERENCIA_DE_SALIDA_POR_VENTA,
  repartirVenta,
  type ParteDeVenta,
  type SalidaVenta,
} from '../../../domain/model/inventario/salida-venta';
import { Decimales } from '../../../domain/model/shared/decimal-texto';
import { fechaLocal } from '../../../domain/model/shared/fechas';
import type {
  DescontarProductosVendidosUseCase,
  ResultadoDeVenta,
} from '../../../domain/ports/in/inventario/descontar-productos-vendidos.use-case';
import type { ProductoRepositoryPort } from '../../../domain/ports/out/catalogo/producto.repository.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { AjusteInventarioRepositoryPort } from '../../../domain/ports/out/inventario/ajuste-inventario.repository.port';
import type { LoteRepositoryPort } from '../../../domain/ports/out/inventario/lote.repository.port';
import type { MovimientoInventarioRepositoryPort } from '../../../domain/ports/out/inventario/movimiento-inventario.repository.port';
import type { SalidaAtencionRepositoryPort } from '../../../domain/ports/out/inventario/salida-atencion.repository.port';
import type { SalidaVentaRepositoryPort } from '../../../domain/ports/out/inventario/salida-venta.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';

export class DescontarProductosVendidosService implements DescontarProductosVendidosUseCase {
  constructor(
    private readonly productos: ProductoRepositoryPort,
    private readonly ventas: SalidaVentaRepositoryPort,
    /** `buscarLoteTecnico` de M4-007: no se duplica esa consulta. */
    private readonly tecnicos: SalidaAtencionRepositoryPort,
    /** Se reutiliza `bloquearLote` de M4-005: toma el candado de la fila y devuelve la existencia vigente. */
    private readonly lotes: AjusteInventarioRepositoryPort,
    private readonly movimientos: MovimientoInventarioRepositoryPort,
    /** `asegurar` de M4-003: crea el lote técnico si falta y no falla si otro aviso lo crea a la vez. */
    private readonly lotesDeEntrada: LoteRepositoryPort,
    private readonly ids: GeneradorIdPort,
    private readonly reloj: RelojPort,
  ) {}

  async descontar(
    clinicaId: string,
    zonaHoraria: string,
    datos: unknown,
    tx: ContextoTransaccion,
  ): Promise<ResultadoDeVenta> {
    const venta = leerVentaMostrador(datos);
    // Vencido o no se decide el día de la venta, en la zona de la clínica (el día de vencimiento cuenta).
    const hoy = fechaLocal(venta.registradaEn, zonaHoraria);
    let lineasDescontadas = 0;
    let lineasYaRegistradas = 0;
    const negativos = new Set<string>();

    // 1. Líneas pendientes (primera revisión de idempotencia, todavía sin candados).
    const pendientes: SalidaVenta[] = [];
    for (const salida of venta.salidas) {
      if (await this.ventas.existeSalidaDeLinea(clinicaId, salida.lineaId, tx)) {
        lineasYaRegistradas += 1;
      } else {
        pendientes.push(salida);
      }
    }
    if (pendientes.length === 0) {
      return { ventaId: venta.ventaId, lineasDescontadas, lineasYaRegistradas, lotesNegativos: [] };
    }

    // 2. Productos (en orden de id: dos avisos que crean técnicos a la vez los insertan en la misma secuencia).
    const productos = new Map<string, Producto>();
    for (const productoId of [...new Set(pendientes.map((s) => s.productoId))].sort()) {
      const producto = await this.productos.buscar(clinicaId, productoId, tx);
      if (!producto) throw new ProductoNoEncontradoError();
      productos.set(productoId, producto);
    }

    // 3. Lote técnico de todos los productos, en orden de productoId (ningún INSERT después del primer candado).
    const tecnicoDe = new Map<string, string>(); // productoId -> loteId del técnico
    const candidatos = new Map<string, string>(); // loteId -> productoId
    for (const productoId of [...productos.keys()].sort()) {
      const tecnico =
        (await this.tecnicos.buscarLoteTecnico(clinicaId, venta.sedeId, productoId, tx)) ??
        (await this.crearTecnico(clinicaId, venta.sedeId, productoId, tx));
      tecnicoDe.set(productoId, tecnico.id);
      candidatos.set(tecnico.id, productoId);
    }

    // 4. Lotes vigentes candidatos y candados de todos, en orden ascendente de loteId.
    for (const [productoId, producto] of productos) {
      if (!producto.manejaLote) continue;
      const vigentes = await this.ventas.listarLotesVigentesConExistencia(
        clinicaId,
        venta.sedeId,
        productoId,
        hoy,
        tx,
      );
      for (const lote of vigentes) candidatos.set(lote.id, productoId);
    }
    const bloqueados = new Map<string, Lote>();
    for (const loteId of [...candidatos.keys()].sort()) {
      await this.bloquear(clinicaId, venta.sedeId, candidatos.get(loteId)!, loteId, bloqueados, tx);
    }

    // 5. Cada línea, en el orden del aviso, con las existencias bloqueadas.
    for (const salida of pendientes) {
      // Segunda revisión ya con candados: si otro aviso con la misma línea (reenvío con otro eventoId)
      // estaba en curso, aquí ya ve sus movimientos confirmados y no reparte dos veces.
      if (await this.ventas.existeSalidaDeLinea(clinicaId, salida.lineaId, tx)) {
        lineasYaRegistradas += 1;
        continue;
      }
      const producto = productos.get(salida.productoId)!;
      const partes: ParteDeVenta[] = [];
      let faltante = salida.cantidad;
      if (producto.manejaLote) {
        const delProducto = [...bloqueados.values()].filter(
          (l) => l.productoId === salida.productoId && !l.esTecnico,
        );
        const reparto = repartirVenta(delProducto, salida.cantidad, hoy);
        partes.push(...reparto.deLotes);
        faltante = reparto.faltante;
      }
      if (new Decimales(faltante).gt(0)) {
        const tecnicoId = tecnicoDe.get(salida.productoId)!;
        partes.push({ loteId: tecnicoId, cantidad: faltante });
      }

      for (const parte of partes) {
        // Sin tope de existencia (BR-001): el hecho ocurrió.
        const { saldoLote } = await this.movimientos.mover(
          clinicaId,
          salida.sedeId,
          salida.productoId,
          parte.loteId,
          cantidadDeSalidaConSigno(parte.cantidad),
          {
            tipo: 'SALIDA_VENTA',
            origenTipo: 'VENTA_MOSTRADOR',
            origenId: salida.ventaId,
            origenLineaId: salida.lineaId,
            referencia: REFERENCIA_DE_SALIDA_POR_VENTA,
            costoUnitario: null,
            ocurridoEn: salida.ocurridoEn,
            registradoPor: null,
          },
          tx,
        );
        // Las líneas siguientes del aviso reparten sobre este saldo, no sobre el de antes.
        const lote = bloqueados.get(parte.loteId)!;
        bloqueados.set(parte.loteId, new Lote({ ...lote, cantidadDisponible: saldoLote }));
        if (quedoNegativo(saldoLote)) negativos.add(parte.loteId);
        else negativos.delete(parte.loteId);
      }
      lineasDescontadas += 1;
    }
    return {
      ventaId: venta.ventaId,
      lineasDescontadas,
      lineasYaRegistradas,
      lotesNegativos: [...negativos],
    };
  }

  /** Candado del lote (valida clínica, sede y producto) y su existencia vigente en `bloqueados`. */
  private async bloquear(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    loteId: string,
    bloqueados: Map<string, Lote>,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const lote = await this.lotes.bloquearLote(clinicaId, sedeId, productoId, loteId, tx);
    if (!lote) throw new LoteNoValidoError();
    bloqueados.set(loteId, lote);
  }

  /** Crea el lote técnico `SIN-LOTE` sin existencia, con la misma regla de M4-003. */
  private crearTecnico(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    tx: ContextoTransaccion,
  ): Promise<Lote> {
    return this.lotesDeEntrada.asegurar(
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
    );
  }
}
