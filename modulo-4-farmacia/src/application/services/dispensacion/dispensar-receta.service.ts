// Feature M4-009
// Caso de uso «Dispensar receta» (US1, FR-001 a FR-005, BR-001, BR-002, NFR-001). Listar y ver una
// receta son lecturas; `dispensar` es una sola transacción en este orden:
//   1. Bloquea la receta (`SELECT ... FOR UPDATE` en el acceso a datos) ANTES de mirar lo pendiente:
//      dos auxiliares que entregan la misma receta a la vez se ponen en fila y el segundo ve lo que
//      dejó el primero, así no se entrega lo mismo dos veces.
//   2. Valida receta (completa, vencida), ítems (de la receta, dispensables), lotes según el producto y
//      la cantidad contra lo pendiente.
//   3. Bloquea los lotes en orden ascendente de `loteId` (contra el interbloqueo entre entregas con los
//      mismos lotes en distinto orden) y valida que sean de la sede y del producto y que no estén
//      vencidos (SC-002: nunca sale mercancía de un lote vencido).
//   4. Guarda la dispensación y sus líneas, descuenta cada línea con `movimientos.mover`
//      (`SALIDA_DISPENSACION`, sin tope: si el lote no alcanza se entrega con advertencia y queda
//      negativo, FR-005), actualiza la receta y escribe `PRODUCTOS_DISPENSADOS` en el outbox.
// Si algo falla, no se guarda nada (FR-004, NFR-001). M4 no factura: avisa a M3 (BR-002).
import {
  DatosInvalidosError,
  ProhibidoError,
  SedeNoPermitidaError,
  type DetalleError,
} from '../../../domain/errors/error-dominio';
import { ItemNoDispensableError } from '../../../domain/errors/item-no-dispensable.error';
import { ItemNoEncontradoError } from '../../../domain/errors/item-no-encontrado.error';
import { LoteNoValidoError } from '../../../domain/errors/lote-no-valido.error';
import { RecetaCompletaError } from '../../../domain/errors/receta-completa.error';
import { RecetaNoEncontradaError } from '../../../domain/errors/receta-no-encontrada.error';
import { RecetaVencidaError } from '../../../domain/errors/receta-vencida.error';
import type { Producto } from '../../../domain/model/catalogo/producto';
import {
  Dispensacion,
  estadoTrasEntrega,
  exigirDentroDePendiente,
  leerPedidoDeDispensacion,
  recetaVencida,
  totalesPorItem,
  type LineaPedida,
} from '../../../domain/model/dispensacion/dispensacion';
import { LineaDispensada } from '../../../domain/model/dispensacion/linea-dispensada';
import { datosDeProductosDispensados } from '../../../domain/model/dispensacion/productos-dispensados';
import {
  ESTADOS_DE_RECETA,
  type ItemPorDispensar,
  type RecetaDispensar,
} from '../../../domain/model/dispensacion/receta-dispensar';
import { lotesSinExistencia } from '../../../domain/model/inventario/producto-con-existencia';
import { AsignadorFefo } from '../../../domain/model/inventario/asignador-fefo';
import { CODIGO_LOTE_TECNICO, Lote } from '../../../domain/model/inventario/lote';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { Decimales, formatearDecimal } from '../../../domain/model/shared/decimal-texto';
import { fechaConOffset, fechaLocal } from '../../../domain/model/shared/fechas';
import { normalizarPaginacion, type Pagina } from '../../../domain/model/shared/paginacion';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import type {
  AdvertenciaDeDispensacion,
  ComandoDeDispensacion,
  ConsultaDeRecetas,
  DispensacionRegistrada,
  DispensarRecetaUseCase,
  ItemDeRecetaVista,
  RecetaDetalleVista,
  RecetaPendienteVista,
} from '../../../domain/ports/in/dispensacion/dispensar-receta.use-case';
import type { ProductoRepositoryPort } from '../../../domain/ports/out/catalogo/producto.repository.port';
import type { DispensacionEventosPort } from '../../../domain/ports/out/dispensacion/dispensacion-eventos.port';
import type { DispensacionItemRepositoryPort } from '../../../domain/ports/out/dispensacion/dispensacion-item.repository.port';
import type { DispensacionRepositoryPort } from '../../../domain/ports/out/dispensacion/dispensacion.repository.port';
import type {
  EntregaDeItem,
  FiltroDeRecetas,
  RecetaParaDispensarRepositoryPort,
} from '../../../domain/ports/out/dispensacion/receta-para-dispensar.repository.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { AjusteInventarioRepositoryPort } from '../../../domain/ports/out/inventario/ajuste-inventario.repository.port';
import type { LoteRepositoryPort } from '../../../domain/ports/out/inventario/lote.repository.port';
import type { LotesDeSedeRepositoryPort } from '../../../domain/ports/out/inventario/lotes-de-sede.repository.port';
import type { MovimientoInventarioRepositoryPort } from '../../../domain/ports/out/inventario/movimiento-inventario.repository.port';
import type { SalidaAtencionRepositoryPort } from '../../../domain/ports/out/inventario/salida-atencion.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';

export const REFERENCIA_DE_SALIDA_POR_DISPENSACION = 'Dispensación de receta';
const LARGO_MAXIMO_BUSQUEDA = 100;

/** Una línea del pedido ya cruzada con su ítem, su producto y el lote del que sale. */
interface LineaResuelta {
  pedida: LineaPedida;
  item: ItemPorDispensar;
  producto: Producto;
  /** `loteId` indicado por quien entrega; nulo si el producto no maneja lote. */
  loteIndicado: string | null;
  indice: number;
}

export class DispensarRecetaService implements DispensarRecetaUseCase {
  constructor(
    private readonly recetas: RecetaParaDispensarRepositoryPort,
    private readonly productos: ProductoRepositoryPort,
    private readonly dispensaciones: DispensacionRepositoryPort,
    private readonly lineasDispensadas: DispensacionItemRepositoryPort,
    /** Se reutiliza `bloquearLote` de M4-005: toma el candado de la fila y valida clínica/sede/producto. */
    private readonly lotes: AjusteInventarioRepositoryPort,
    private readonly movimientos: MovimientoInventarioRepositoryPort,
    /** `asegurar` de M4-003: crea el lote técnico si falta y no falla si otra entrega lo crea a la vez. */
    private readonly lotesDeEntrada: LoteRepositoryPort,
    /** `buscarLoteTecnico` de M4-007. */
    private readonly salidas: SalidaAtencionRepositoryPort,
    /** Lotes de la sede para sugerir en orden FEFO (M4-006). */
    private readonly lotesDeSede: LotesDeSedeRepositoryPort,
    private readonly eventos: DispensacionEventosPort,
    private readonly ids: GeneradorIdPort,
    private readonly reloj: RelojPort,
    private readonly transaccion: TransaccionPort,
  ) {}

  // Lecturas -------------------------------------------------------------------------------------

  async listar(
    actor: UsuarioAutenticado,
    consulta: ConsultaDeRecetas,
  ): Promise<Pagina<RecetaPendienteVista>> {
    const clinicaId = this.clinicaDe(actor);
    const problemas: DetalleError[] = [];
    let q: string | undefined;
    if (consulta.q !== undefined && consulta.q !== null) {
      if (typeof consulta.q !== 'string' || consulta.q.length > LARGO_MAXIMO_BUSQUEDA) {
        problemas.push({
          campo: 'q',
          problema: `Debe ser un texto de hasta ${LARGO_MAXIMO_BUSQUEDA} caracteres`,
        });
      } else if (consulta.q.trim() !== '') q = consulta.q.trim();
    }
    let estado: FiltroDeRecetas['estado'];
    const e = consulta.estado;
    if (e !== undefined && e !== null && e !== '') {
      if (e === 'PENDIENTE' || e === 'PARCIAL') estado = e;
      else {
        problemas.push({
          campo: 'estado',
          problema: `Debe ser PENDIENTE o PARCIAL (de ${ESTADOS_DE_RECETA.join(', ')} solo esas se dispensan)`,
        });
      }
    }
    if (problemas.length > 0) throw new DatosInvalidosError(problemas);
    const paginacion = normalizarPaginacion(consulta);

    const hoy = fechaLocal(this.reloj.ahora(), actor.zonaHoraria);
    const pagina = await this.recetas.listar(
      clinicaId,
      { ...(q ? { q } : {}), ...(estado ? { estado } : {}), noVencidasAl: hoy },
      paginacion,
    );
    return {
      ...pagina,
      items: pagina.items.map((r) => ({
        recetaId: r.recetaId,
        codigo: r.codigo,
        estado: r.estado,
        mascotaNombre: r.mascotaNombre,
        tutorNombre: r.tutorNombre,
        tutorTipoDocumento: r.tutorTipoDocumento,
        tutorNumeroDocumento: r.tutorNumeroDocumento,
        emitidaEn: fechaConOffset(r.emitidaEn, actor.zonaHoraria),
        venceEn: r.venceEn,
        itemsPorDispensar: r.itemsPorDispensar,
        itemsCompraAfuera: r.itemsCompraAfuera,
      })),
    };
  }

  async detalle(
    actor: UsuarioAutenticado,
    sedeId: string,
    recetaId: string,
  ): Promise<RecetaDetalleVista> {
    const clinicaId = this.clinicaDe(actor);
    this.sedeDe(actor, sedeId);
    if (!PATRON_UUID.test(recetaId)) throw new RecetaNoEncontradaError();
    const receta = await this.recetas.buscar(clinicaId, recetaId.toLowerCase());
    if (!receta) throw new RecetaNoEncontradaError();
    const hoy = fechaLocal(this.reloj.ahora(), actor.zonaHoraria);

    // Productos de los ítems dispensables (archivados también: se pueden entregar, decisión 3).
    const productos = new Map<string, Producto | null>();
    for (const item of receta.itemsDispensables) {
      if (!productos.has(item.productoId!)) {
        productos.set(item.productoId!, await this.productos.buscar(clinicaId, item.productoId!));
      }
    }
    const conLote = [...productos.values()].filter((p): p is Producto => !!p && p.manejaLote);
    const lotes = await this.lotesDeSede.listarDe(
      clinicaId,
      sedeId,
      conLote.map((p) => p.id),
    );

    const items: ItemDeRecetaVista[] = receta.items.map((item) => {
      const producto = item.productoId ? (productos.get(item.productoId) ?? null) : null;
      const sugerencia =
        producto?.manejaLote && new Decimales(item.cantidadPendiente).gt(0)
          ? AsignadorFefo.asignar(lotes.get(producto.id) ?? [], item.cantidadPendiente, hoy)
          : null;
      return {
        itemId: item.itemId,
        descripcion: item.descripcion,
        unidad: item.unidad,
        indicaciones: item.indicaciones,
        cantidadPrescrita: item.cantidadPrescrita,
        cantidadDispensada: item.cantidadDispensada,
        pendiente: item.cantidadPendiente,
        dispensable: item.dispensable,
        seCompraAfuera: item.seCompraAfuera,
        productoId: item.productoId,
        manejaLote: producto ? producto.manejaLote : null,
        lotesSugeridos: sugerencia?.sugeridos ?? [],
        lotesSinExistencia:
          producto?.manejaLote && item.dispensable && new Decimales(item.cantidadPendiente).gt(0)
            ? lotesSinExistencia(lotes.get(producto.id) ?? [], hoy).map((l) => ({
                loteId: l.id,
                codigoLote: l.codigoLote,
                fechaVencimiento: l.fechaVencimiento!,
                existencia: formatearDecimal(l.cantidadDisponible, 2),
              }))
            : [],
        sinCubrir: sugerencia?.sinCubrir ?? '0.00',
      };
    });
    return {
      receta: {
        recetaId: receta.id,
        codigo: receta.codigo,
        estado: receta.estado,
        emitidaEn: fechaConOffset(receta.emitidaEn, actor.zonaHoraria),
        venceEn: receta.venceEn,
        vencida: recetaVencida(receta, hoy),
        mascota: {
          mascotaId: receta.mascotaId,
          nombre: receta.mascotaNombre,
          especieCodigo: receta.especieCodigo,
        },
        tutor: {
          tutorId: receta.tutorId,
          nombre: receta.tutorNombre,
          tipoDocumento: receta.tutorTipoDocumento,
          numeroDocumento: receta.tutorNumeroDocumento,
        },
        veterinario: {
          nombre: receta.veterinarioNombre,
          tarjetaProfesional: receta.tarjetaProfesional,
        },
      },
      items,
    };
  }

  // Dispensar ------------------------------------------------------------------------------------

  async dispensar(
    actor: UsuarioAutenticado,
    sedeId: string,
    recetaId: string,
    comando: ComandoDeDispensacion,
  ): Promise<DispensacionRegistrada> {
    const clinicaId = this.clinicaDe(actor);
    this.sedeDe(actor, sedeId);
    // Orden de errores: forma (400) → cantidades (400) → receta (404, 409) → ítems (404, 409, 400) →
    // cantidad contra lo pendiente (409) → lotes (409).
    const pedido = leerPedidoDeDispensacion(comando);
    if (!PATRON_UUID.test(recetaId)) throw new RecetaNoEncontradaError();

    const ahora = this.reloj.ahora();
    const hoy = fechaLocal(ahora, actor.zonaHoraria);
    return this.transaccion.ejecutar(async (tx) => {
      // 1. La receta, bloqueada, antes de mirar nada más.
      const receta = await this.recetas.bloquear(clinicaId, recetaId.toLowerCase(), tx);
      if (!receta) throw new RecetaNoEncontradaError();
      if (receta.estado === 'DISPENSADA') throw new RecetaCompletaError();
      if (recetaVencida(receta, hoy)) throw new RecetaVencidaError();

      // 2. Ítems, productos y lo pendiente.
      const lineas = await this.resolverLineas(clinicaId, receta, pedido, tx);
      const totales = totalesPorItem(pedido);
      exigirDentroDePendiente(receta, totales);

      // 3. Lote de cada línea (el técnico si el producto no maneja lote) y candados en orden ascendente.
      const destinos = await this.resolverDestinos(clinicaId, sedeId, lineas, tx);
      const bloqueados = await this.bloquearLotes(clinicaId, sedeId, lineas, destinos, hoy, tx);

      // 4. La dispensación, el descuento, la receta y el aviso: todo en esta transacción.
      const dispensacionId = this.ids.nuevoId();
      const lineasNuevas = lineas.map(
        (l, i) =>
          new LineaDispensada({
            id: this.ids.nuevoId(),
            clinicaId,
            dispensacionId,
            itemId: l.item.id,
            productoId: l.producto.id,
            loteId: destinos[i],
            codigoLote: bloqueados.get(destinos[i])!.codigoLote,
            cantidad: l.pedida.cantidad,
            precioBase: l.producto.precioBase.texto,
            categoriaImpuesto: l.producto.categoriaImpuesto,
            nombre: l.producto.nombre,
            unidad: l.producto.unidad,
          }),
      );
      const dispensacion = new Dispensacion({
        id: dispensacionId,
        clinicaId,
        sedeId,
        recetaId: receta.id,
        dispensadaEn: ahora,
        dispensadaPor: actor.usuarioId,
        lineas: lineasNuevas,
      });
      await this.dispensaciones.crear(dispensacion, tx);
      await this.lineasDispensadas.crear(dispensacion.lineas, tx);

      const advertencias: AdvertenciaDeDispensacion[] = [];
      for (const [i, linea] of dispensacion.lineas.entries()) {
        // Sin tope de existencia (FR-005): si el lote no alcanza, se entrega y queda negativo.
        const { saldoLote } = await this.movimientos.mover(
          clinicaId,
          sedeId,
          linea.productoId,
          linea.loteId,
          linea.cantidadConSigno,
          {
            tipo: 'SALIDA_DISPENSACION',
            origenTipo: 'DISPENSACION',
            origenId: dispensacion.id,
            origenLineaId: linea.id,
            referencia: `${REFERENCIA_DE_SALIDA_POR_DISPENSACION} ${receta.codigo}`,
            costoUnitario: null,
            ocurridoEn: ahora,
            registradoPor: actor.usuarioId,
          },
          tx,
        );
        if (new Decimales(saldoLote).isNegative()) {
          advertencias.push({
            itemId: lineas[i].item.itemId,
            loteId: linea.esSinLote ? null : linea.loteId,
            codigo: 'EXISTENCIA_INSUFICIENTE',
          });
        }
      }

      const estadoReceta = estadoTrasEntrega(receta, totales);
      await this.recetas.registrarEntrega(
        clinicaId,
        receta.id,
        this.entregasPorItem(receta, totales),
        estadoReceta,
        tx,
      );
      await this.eventos.productosDispensados(
        datosDeProductosDispensados(dispensacion, receta, actor.zonaHoraria),
        ahora,
        tx,
      );
      return { dispensacionId: dispensacion.id, estadoReceta, advertencias };
    });
  }

  // Apoyo ----------------------------------------------------------------------------------------

  /** Cada línea del pedido con su ítem (de la receta, dispensable) y su producto (del catálogo). */
  private async resolverLineas(
    clinicaId: string,
    receta: RecetaDispensar,
    pedido: readonly LineaPedida[],
    tx: ContextoTransaccion,
  ): Promise<LineaResuelta[]> {
    const productos = new Map<string, Producto | null>();
    const resueltas: LineaResuelta[] = [];
    for (const [indice, pedida] of pedido.entries()) {
      const item = receta.items.find((i) => i.itemId === pedida.itemId);
      if (!item) throw new ItemNoEncontradoError();
      // Solo se dispensan ítems con producto del catálogo (caso límite 1): el resto se compra afuera.
      if (!item.dispensable) throw new ItemNoDispensableError();
      const productoId = item.productoId!;
      if (!productos.has(productoId)) {
        productos.set(productoId, await this.productos.buscar(clinicaId, productoId, tx));
      }
      // Archivado también se dispensa (decisión 3): el precio y el impuesto son los vigentes.
      const producto = productos.get(productoId);
      if (!producto) throw new ItemNoDispensableError();
      // Producto con lote: el lote es obligatorio; sin manejo de lote: no se elige lote (decisión 1).
      if (producto.manejaLote && pedida.loteId === null) {
        throw new DatosInvalidosError([
          { campo: `items[${indice}].loteId`, problema: 'El producto maneja lote: elija el lote' },
        ]);
      }
      if (!producto.manejaLote && pedida.loteId !== null) {
        throw new DatosInvalidosError([
          {
            campo: `items[${indice}].loteId`,
            problema: 'El producto no maneja lote: no se indica lote',
          },
        ]);
      }
      resueltas.push({ pedida, item, producto, loteIndicado: pedida.loteId, indice });
    }
    return resueltas;
  }

  /**
   * El lote del que sale cada línea: el indicado, o el técnico `SIN-LOTE` de la sede si el producto no
   * maneja lote (si falta, se crea aquí con `Lote.nuevo` y `asegurar`, como M4-007). Los técnicos se
   * crean en orden de `productoId` para que dos entregas que crean técnicos distintos no se crucen.
   */
  private async resolverDestinos(
    clinicaId: string,
    sedeId: string,
    lineas: readonly LineaResuelta[],
    tx: ContextoTransaccion,
  ): Promise<string[]> {
    const sinLote = [
      ...new Set(lineas.filter((l) => !l.producto.manejaLote).map((l) => l.producto.id)),
    ].sort();
    const tecnicos = new Map<string, string>();
    for (const productoId of sinLote) {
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
    return lineas.map((l) =>
      l.producto.manejaLote ? l.loteIndicado! : tecnicos.get(l.producto.id)!,
    );
  }

  /**
   * Toma los candados de los lotes en orden ascendente de `loteId` y valida cada uno: de la clínica, la
   * sede y el producto, no vencido y, si el producto maneja lote, no el técnico. Cualquier otra cosa es
   * `LOTE_NO_VALIDO`.
   */
  private async bloquearLotes(
    clinicaId: string,
    sedeId: string,
    lineas: readonly LineaResuelta[],
    destinos: readonly string[],
    hoy: string,
    tx: ContextoTransaccion,
  ): Promise<Map<string, Lote>> {
    const productoDeLote = new Map<string, string>();
    lineas.forEach((l, i) => {
      if (!productoDeLote.has(destinos[i])) productoDeLote.set(destinos[i], l.producto.id);
    });
    const bloqueados = new Map<string, Lote>();
    for (const loteId of [...productoDeLote.keys()].sort()) {
      const lote = await this.lotes.bloquearLote(
        clinicaId,
        sedeId,
        productoDeLote.get(loteId)!,
        loteId,
        tx,
      );
      if (!lote) throw new LoteNoValidoError();
      bloqueados.set(loteId, lote);
    }
    lineas.forEach((l, i) => {
      const lote = bloqueados.get(destinos[i])!;
      // Un mismo lote pedido para dos productos distintos: al segundo no le corresponde.
      if (lote.productoId !== l.producto.id) throw new LoteNoValidoError();
      // Nunca se entrega de un lote vencido (SC-002); el técnico no se elige: solo sirve sin lote.
      if (lote.estaVencidoEl(hoy)) throw new LoteNoValidoError();
      if (l.producto.manejaLote && lote.esTecnico) throw new LoteNoValidoError();
    });
    return bloqueados;
  }

  /** Lo entregado de cada ítem con la clave interna de M4 (la que actualiza el acceso a datos). */
  private entregasPorItem(
    receta: RecetaDispensar,
    totales: ReadonlyMap<string, string>,
  ): EntregaDeItem[] {
    return [...totales].map(([itemIdM1, cantidad]) => ({
      itemId: receta.items.find((i) => i.itemId === itemIdM1)!.id,
      cantidad: formatearDecimal(cantidad, 2),
    }));
  }

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }

  /** La sede debe ser una de las del token (el guard ya lo comprueba; el servicio no se fía). */
  private sedeDe(actor: UsuarioAutenticado, sedeId: string): void {
    if (!actor.sedes.some((s) => s.toLowerCase() === sedeId.toLowerCase())) {
      throw new SedeNoPermitidaError();
    }
  }
}
