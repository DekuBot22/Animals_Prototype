// Feature M4-003
// Feature M4-012
// Caso de uso «Registrar entrada de mercancía» (US1, FR-001 a FR-004). Reutilizable por la recepción
// de órdenes de compra (M4-012): recibe la sede y el actor, no lee nada de la petición HTTP. La
// clínica sale siempre del token. Todo ocurre en una transacción: la entrada, sus ítems, el aumento
// de cada lote y su movimiento de kardex se guardan juntos o no se guarda nada (NFR-001).
import { ProductoNoEncontradoError } from '../../../domain/errors/producto-no-encontrado.error';
import { ProveedorNoEncontradoError } from '../../../domain/errors/proveedor-no-encontrado.error';
import { ProveedorInactivoError } from '../../../domain/errors/proveedor-inactivo.error';
import { LoteConOtroVencimientoError } from '../../../domain/errors/lote-con-otro-vencimiento.error';
import { EntradaNoEncontradaError } from '../../../domain/errors/entrada-no-encontrada.error';
import {
  DatosInvalidosError,
  ProhibidoError,
  SedeNoPermitidaError,
  type DetalleError,
} from '../../../domain/errors/error-dominio';
import type { Producto } from '../../../domain/model/catalogo/producto';
import {
  EntradaMercancia,
  loteDeItem,
  type LoteDeItem,
  subtotalDeItem,
  validarEntrada,
  valorTotal,
  type ItemDeEntradaLeido,
} from '../../../domain/model/inventario/entrada-mercancia';
import { Lote } from '../../../domain/model/inventario/lote';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import {
  esFechaYmd,
  fechaConOffset,
  fechaLocal,
  inicioDelDiaLocal,
} from '../../../domain/model/shared/fechas';
import { normalizarPaginacion, type Pagina } from '../../../domain/model/shared/paginacion';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import type {
  ComandoDeEntrada,
  ContextoDeRecepcionDeOrden,
  ConsultaDeEntradas,
  EntradaDetalleVista,
  EntradaRegistrada,
  EntradaVista,
  LoteResultante,
  RegistrarEntradaDeMercanciaUseCase,
} from '../../../domain/ports/in/inventario/registrar-entrada-de-mercancia.use-case';
import type { ProductoRepositoryPort } from '../../../domain/ports/out/catalogo/producto.repository.port';
import type { ProveedorRepositoryPort } from '../../../domain/ports/out/catalogo/proveedor.repository.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type {
  EntradaMercanciaRepositoryPort,
  FiltroDeEntradas,
} from '../../../domain/ports/out/inventario/entrada-mercancia.repository.port';
import type { EntradaItemRepositoryPort } from '../../../domain/ports/out/inventario/entrada-item.repository.port';
import type { LoteRepositoryPort } from '../../../domain/ports/out/inventario/lote.repository.port';
import type { MovimientoInventarioRepositoryPort } from '../../../domain/ports/out/inventario/movimiento-inventario.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';

const vacio = (v: unknown) =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/** El día siguiente de `YYYY-MM-DD` (calendario, sin zona). */
function diaSiguiente(fecha: string): string {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia + 1)).toISOString().slice(0, 10);
}

export class RegistrarEntradaDeMercanciaService implements RegistrarEntradaDeMercanciaUseCase {
  constructor(
    private readonly proveedores: ProveedorRepositoryPort,
    private readonly productos: ProductoRepositoryPort,
    private readonly lotes: LoteRepositoryPort,
    private readonly movimientos: MovimientoInventarioRepositoryPort,
    private readonly entradas: EntradaMercanciaRepositoryPort,
    private readonly items: EntradaItemRepositoryPort,
    private readonly ids: GeneradorIdPort,
    private readonly reloj: RelojPort,
    private readonly transaccion: TransaccionPort,
  ) {}

  async registrar(
    actor: UsuarioAutenticado,
    sedeId: string,
    comando: ComandoDeEntrada,
    recepcionDeOrden?: ContextoDeRecepcionDeOrden,
  ): Promise<EntradaRegistrada> {
    const clinicaId = this.clinicaDe(actor);
    this.sedeDe(actor, sedeId);
    // Orden de errores: forma (400) → cantidades (400) → proveedor (404, 409) → productos (404) →
    // lote de cada ítem (400, 409) → vencimiento de un lote que ya existe (409, dentro de la transacción).
    const entrada = validarEntrada(comando);

    const proveedor = await this.proveedores.buscar(
      clinicaId,
      entrada.proveedorId,
      recepcionDeOrden?.tx,
    );
    if (!proveedor) throw new ProveedorNoEncontradoError();
    if (!proveedor.activo && !recepcionDeOrden) throw new ProveedorInactivoError();

    const ahora = this.reloj.ahora();
    const hoy = fechaLocal(ahora, actor.zonaHoraria);
    const conocidos = new Map<string, Producto>();
    const destinos: LoteDeItem[] = [];
    for (const item of entrada.items) {
      let producto = conocidos.get(item.productoId);
      if (!producto) {
        const buscado = await this.productos.buscar(
          clinicaId,
          item.productoId,
          recepcionDeOrden?.tx,
        );
        if (!buscado || !buscado.activo) throw new ProductoNoEncontradoError();
        producto = buscado;
        conocidos.set(item.productoId, producto);
      }
      destinos.push(loteDeItem(producto, item, hoy));
    }

    // El UUID ya está normalizado. La comparación de las claves prescinde del idioma del servidor.
    const clavesDeLote = destinos.map(
      ({ codigoLote }, i) => `${entrada.items[i].productoId}/${codigoLote}`,
    );
    const ordenDeLotes = [...entrada.items.keys()].sort((a, b) => {
      if (clavesDeLote[a] < clavesDeLote[b]) return -1;
      if (clavesDeLote[a] > clavesDeLote[b]) return 1;
      return 0;
    });

    const guardar = async (tx: ContextoTransaccion) => {
      const entradaId = this.ids.nuevoId();
      await this.entradas.crear(
        new EntradaMercancia({
          id: entradaId,
          clinicaId,
          sedeId,
          proveedorId: entrada.proveedorId,
          documentoProveedor: entrada.documentoProveedor,
          observaciones: entrada.observaciones,
          recibidaEn: ahora,
          recibidaPor: actor.usuarioId,
          ordenCompraId: recepcionDeOrden?.ordenCompraId,
        }),
        tx,
      );
      const lotes: Lote[] = [];
      for (const i of ordenDeLotes) {
        const item = entrada.items[i];
        const destino = destinos[i];
        const lote = await this.lotes.asegurar(
          Lote.nuevo(
            {
              id: this.ids.nuevoId(),
              clinicaId,
              sedeId,
              productoId: item.productoId,
              codigoLote: destino.codigoLote,
              fechaVencimiento: destino.fechaVencimiento,
            },
            ahora,
          ),
          tx,
        );
        // FR-003: un código de lote existente con otro vencimiento se rechaza (y no queda nada).
        if (lote.fechaVencimiento !== destino.fechaVencimiento) {
          throw new LoteConOtroVencimientoError();
        }
        lotes[i] = lote;
      }

      const itemIds: string[] = [];
      for (const [i, item] of entrada.items.entries()) {
        const itemId = this.ids.nuevoId();
        await this.items.crear(
          {
            id: itemId,
            clinicaId,
            entradaId,
            orden: i + 1,
            productoId: item.productoId,
            loteId: lotes[i].id,
            cantidad: item.cantidad,
            costoUnitario: item.costoUnitario,
          },
          tx,
        );
        itemIds.push(itemId);
      }

      const resultantes = new Map<string, LoteResultante>();
      for (const i of ordenDeLotes) {
        const item = entrada.items[i];
        const lote = lotes[i];
        const { saldoLote } = await this.movimientos.mover(
          clinicaId,
          sedeId,
          item.productoId,
          lote.id,
          item.cantidad,
          {
            tipo: 'ENTRADA',
            origenTipo: 'ENTRADA',
            origenId: entradaId,
            origenLineaId: itemIds[i],
            referencia: `Entrada ${entrada.documentoProveedor}`,
            costoUnitario: item.costoUnitario,
            ocurridoEn: ahora,
            registradoPor: actor.usuarioId,
          },
          tx,
        );
        // Un lote repetido en la misma entrada informa su saldo final.
        resultantes.set(lote.id, {
          productoId: item.productoId,
          loteId: lote.id,
          cantidadDisponible: saldoLote,
        });
      }
      const lotesEnOrdenDeEntrada = [...new Set(lotes.map((lote) => lote.id))];
      return { entradaId, lotes: lotesEnOrdenDeEntrada.map((id) => resultantes.get(id)!) };
    };
    return recepcionDeOrden ? guardar(recepcionDeOrden.tx) : this.transaccion.ejecutar(guardar);
  }

  async listar(
    actor: UsuarioAutenticado,
    sedeId: string,
    consulta: ConsultaDeEntradas,
  ): Promise<Pagina<EntradaVista>> {
    const clinicaId = this.clinicaDe(actor);
    this.sedeDe(actor, sedeId);
    const problemas: DetalleError[] = [];
    const fecha = (valor: unknown, campo: string): string | undefined => {
      if (vacio(valor)) return undefined;
      if (typeof valor !== 'string' || !esFechaYmd(valor.trim())) {
        problemas.push({ campo, problema: 'Debe ser una fecha AAAA-MM-DD' });
        return undefined;
      }
      return valor.trim();
    };
    const desde = fecha(consulta.desde, 'desde');
    const hasta = fecha(consulta.hasta, 'hasta');
    if (desde && hasta && desde > hasta) {
      problemas.push({ campo: 'hasta', problema: 'No puede ser anterior a la fecha desde' });
    }
    let proveedorId: string | undefined;
    if (!vacio(consulta.proveedorId)) {
      if (typeof consulta.proveedorId !== 'string' || !PATRON_UUID.test(consulta.proveedorId)) {
        problemas.push({
          campo: 'proveedorId',
          problema: 'Debe ser el identificador de un proveedor',
        });
      } else proveedorId = consulta.proveedorId;
    }
    if (problemas.length > 0) throw new DatosInvalidosError(problemas);
    const paginacion = normalizarPaginacion(consulta);

    const zona = actor.zonaHoraria;
    const filtro: FiltroDeEntradas = {
      ...(desde ? { desde: inicioDelDiaLocal(desde, zona) } : {}),
      ...(hasta ? { hasta: inicioDelDiaLocal(diaSiguiente(hasta), zona) } : {}),
      ...(proveedorId ? { proveedorId } : {}),
    };
    const pagina = await this.entradas.listar(clinicaId, sedeId, filtro, paginacion);
    const itemsDe = await this.items.listarDe(
      clinicaId,
      pagina.items.map((e) => e.id),
    );
    const razones = new Map<string, string>();
    const vistas: EntradaVista[] = [];
    for (const e of pagina.items) {
      vistas.push(await this.vista(clinicaId, e, itemsDe.get(e.id) ?? [], actor, razones));
    }
    return { ...pagina, items: vistas };
  }

  async detalle(actor: UsuarioAutenticado, entradaId: string): Promise<EntradaDetalleVista> {
    const clinicaId = this.clinicaDe(actor);
    const entrada = await this.entradas.buscar(clinicaId, entradaId);
    if (!entrada || !actor.sedes.some((s) => s.toLowerCase() === entrada.sedeId.toLowerCase())) {
      throw new EntradaNoEncontradaError();
    }
    const items = (await this.items.listarDe(clinicaId, [entrada.id])).get(entrada.id) ?? [];
    const base = await this.vista(clinicaId, entrada, items, actor, new Map());
    const productos = new Map<string, Producto | null>();
    const detalle = [];
    for (const item of items) {
      if (!productos.has(item.productoId)) {
        productos.set(item.productoId, await this.productos.buscar(clinicaId, item.productoId));
      }
      const producto = productos.get(item.productoId);
      detalle.push({
        itemId: item.id,
        productoId: item.productoId,
        productoCodigo: producto?.codigo ?? '',
        productoNombre: producto?.nombre ?? '',
        loteId: item.loteId,
        codigoLote: item.codigoLote,
        fechaVencimiento: item.fechaVencimiento,
        cantidad: item.cantidad,
        costoUnitario: item.costoUnitario,
        subtotal: subtotalDeItem(item.cantidad, item.costoUnitario),
      });
    }
    return { ...base, items: detalle };
  }

  // Apoyo ---------------------------------------------------------------------------------------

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

  private async vista(
    clinicaId: string,
    e: EntradaMercancia,
    items: ItemDeEntradaLeido[],
    actor: UsuarioAutenticado,
    razones: Map<string, string>,
  ): Promise<EntradaVista> {
    let proveedor = razones.get(e.proveedorId);
    if (proveedor === undefined) {
      proveedor = (await this.proveedores.buscar(clinicaId, e.proveedorId))?.razonSocial ?? '';
      razones.set(e.proveedorId, proveedor);
    }
    return {
      entradaId: e.id,
      sedeId: e.sedeId,
      proveedorId: e.proveedorId,
      proveedor,
      documentoProveedor: e.documentoProveedor,
      observaciones: e.observaciones,
      recibidaEn: fechaConOffset(e.recibidaEn, actor.zonaHoraria),
      recibidaPor: e.recibidaPor,
      totalItems: items.length,
      valorTotal: valorTotal(items.map((i) => subtotalDeItem(i.cantidad, i.costoUnitario))),
    };
  }
}
