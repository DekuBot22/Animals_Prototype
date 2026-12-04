// Feature M4-002
// Caso de uso «Gestionar productos» (US1 y US2, FR-001 a FR-005). La clínica y las sedes salen del
// token del actor. Un producto no se borra: archivarlo lo deja de ofrecer y conserva su kardex. Cada
// cambio de precio o de categoría de impuesto (y el alta) deja una fila en el historial, en la misma
// transacción que el cambio (SC-001); las filas ya escritas nunca se tocan (FR-005).
import {
  DatosInvalidosError,
  ProhibidoError,
  SedeNoPermitidaError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import { CambioNoPermitidoError } from '../../../domain/errors/cambio-no-permitido.error';
import { ProductoNoEncontradoError } from '../../../domain/errors/producto-no-encontrado.error';
import { ProveedorNoEncontradoError } from '../../../domain/errors/proveedor-no-encontrado.error';
import {
  CATEGORIAS,
  Producto,
  type CambioDePrecio,
  type Categoria,
} from '../../../domain/model/catalogo/producto';
import { StockMinimo } from '../../../domain/model/catalogo/stock-minimo';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import { normalizarPaginacion, type Pagina } from '../../../domain/model/shared/paginacion';
import type {
  CambioDePrecioVista,
  ConsultaDeProductos,
  CrearProductoComando,
  DefinirStockMinimoComando,
  EditarProductoComando,
  GestionarProductosUseCase,
  ProductoCreado,
  ProductoVista,
} from '../../../domain/ports/in/catalogo/gestionar-productos.use-case';
import type { MovimientosProductoPort } from '../../../domain/ports/out/catalogo/movimientos-producto.port';
import type { ProductoPrecioHistorialRepositoryPort } from '../../../domain/ports/out/catalogo/producto-precio-historial.repository.port';
import type { ProductoSedeRepositoryPort } from '../../../domain/ports/out/catalogo/producto-sede.repository.port';
import type { ProductoRepositoryPort } from '../../../domain/ports/out/catalogo/producto.repository.port';
import type { ProveedorRepositoryPort } from '../../../domain/ports/out/catalogo/proveedor.repository.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';

export class GestionarProductosService implements GestionarProductosUseCase {
  constructor(
    private readonly productos: ProductoRepositoryPort,
    private readonly sedes: ProductoSedeRepositoryPort,
    private readonly historial: ProductoPrecioHistorialRepositoryPort,
    private readonly movimientos: MovimientosProductoPort,
    private readonly proveedores: ProveedorRepositoryPort,
    private readonly ids: GeneradorIdPort,
    private readonly reloj: RelojPort,
    private readonly transaccion: TransaccionPort,
  ) {}

  async listar(
    actor: UsuarioAutenticado,
    consulta: ConsultaDeProductos,
  ): Promise<Pagina<ProductoVista>> {
    const clinicaId = this.clinicaDe(actor);
    const q = typeof consulta.q === 'string' ? consulta.q.trim() : '';
    const categoria =
      typeof consulta.categoria === 'string' &&
      (CATEGORIAS as readonly string[]).includes(consulta.categoria)
        ? (consulta.categoria as Categoria)
        : undefined;
    if (consulta.categoria !== undefined && categoria === undefined) {
      throw new DatosInvalidosError([
        { campo: 'categoria', problema: `Debe ser uno de: ${CATEGORIAS.join(', ')}` },
      ]);
    }
    const pagina = await this.productos.listar(
      clinicaId,
      {
        ...(q === '' ? {} : { q }),
        ...(categoria ? { categoria } : {}),
        incluirArchivados: consulta.incluirArchivados === true,
      },
      normalizarPaginacion(consulta),
    );
    const minimos = await this.sedes.listarDe(
      clinicaId,
      pagina.items.map((p) => p.id),
    );
    return {
      ...pagina,
      items: pagina.items.map((p) => this.vista(p, minimos.get(p.id) ?? [], actor)),
    };
  }

  async crear(actor: UsuarioAutenticado, comando: CrearProductoComando): Promise<ProductoCreado> {
    const clinicaId = this.clinicaDe(actor);
    const ahora = this.reloj.ahora();
    const nuevo = Producto.crear({ ...comando, id: this.ids.nuevoId(), clinicaId }, ahora);
    await this.exigirProveedor(clinicaId, nuevo.proveedorPreferidoId);
    await this.transaccion.ejecutar(async (tx) => {
      await this.productos.crear(nuevo, actor.usuarioId, tx);
      await this.historial.registrar(this.cambio(nuevo, null, actor, ahora), tx);
    });
    return { productoId: nuevo.id, version: nuevo.version };
  }

  async editar(
    actor: UsuarioAutenticado,
    productoId: string,
    comando: EditarProductoComando,
  ): Promise<ProductoVista> {
    const clinicaId = this.clinicaDe(actor);
    const actual = await this.activoODeclarar(clinicaId, productoId);
    if (actual.version !== comando.version) throw new VersionEnConflictoError();
    const ahora = this.reloj.ahora();
    const cambiado = actual.conDatos(comando, ahora);
    if (cambiado.proveedorPreferidoId !== actual.proveedorPreferidoId) {
      await this.exigirProveedor(clinicaId, cambiado.proveedorPreferidoId);
    }
    // Caso límite 2: con movimientos no se cambia el manejo de lote ni la unidad.
    if (
      (cambiado.manejaLote !== actual.manejaLote || cambiado.unidad !== actual.unidad) &&
      (await this.movimientos.tieneMovimientos(clinicaId, productoId))
    ) {
      throw new CambioNoPermitidoError();
    }
    await this.transaccion.ejecutar(async (tx) => {
      if (!(await this.productos.guardar(cambiado, actor.usuarioId, tx))) {
        throw new VersionEnConflictoError();
      }
      if (cambiado.cambiaPrecioOImpuestoDe(actual)) {
        await this.historial.registrar(this.cambio(cambiado, actual, actor, ahora), tx);
      }
    });
    return this.leer(actor, clinicaId, productoId);
  }

  async archivar(
    actor: UsuarioAutenticado,
    productoId: string,
    comando: { version: number },
  ): Promise<ProductoVista> {
    const clinicaId = this.clinicaDe(actor);
    const actual = await this.activoODeclarar(clinicaId, productoId);
    if (actual.version !== comando.version) throw new VersionEnConflictoError();
    if (!(await this.productos.guardar(actual.archivar(this.reloj.ahora()), actor.usuarioId))) {
      throw new VersionEnConflictoError();
    }
    return this.leer(actor, clinicaId, productoId);
  }

  async historialDePrecios(
    actor: UsuarioAutenticado,
    productoId: string,
  ): Promise<{ items: CambioDePrecioVista[] }> {
    const clinicaId = this.clinicaDe(actor);
    await this.activoODeclarar(clinicaId, productoId);
    const cambios = await this.historial.listar(clinicaId, productoId);
    return {
      items: cambios.map((c) => ({
        cambioId: c.id,
        precioAnterior: c.precioAnterior,
        precioNuevo: c.precioNuevo,
        categoriaImpuestoAnterior: c.categoriaAnterior,
        categoriaImpuestoNueva: c.categoriaNueva,
        cambiadoPor: c.cambiadoPor,
        cambiadoEn: fechaConOffset(c.cambiadoEn, actor.zonaHoraria),
      })),
    };
  }

  async definirStockMinimo(
    actor: UsuarioAutenticado,
    productoId: string,
    comando: DefinirStockMinimoComando,
  ): Promise<ProductoVista> {
    const clinicaId = this.clinicaDe(actor);
    const minimos = StockMinimo.listaDe(comando.items);
    const actual = await this.activoODeclarar(clinicaId, productoId);
    // FR-004: solo las sedes del usuario (las del token).
    const propias = actor.sedes.map((s) => s.toLowerCase());
    if (minimos.some((m) => !propias.includes(m.sedeId))) throw new SedeNoPermitidaError();
    if (actual.version !== comando.version) throw new VersionEnConflictoError();
    await this.transaccion.ejecutar(async (tx) => {
      // El mínimo es parte del producto: guardarlo sube su versión (control de concurrencia).
      if (!(await this.productos.guardar(actual.tocado(this.reloj.ahora()), actor.usuarioId, tx))) {
        throw new VersionEnConflictoError();
      }
      await this.sedes.definir(clinicaId, productoId, minimos, tx);
    });
    return this.leer(actor, clinicaId, productoId);
  }

  // Apoyo ---------------------------------------------------------------------------------------

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }

  private async activoODeclarar(clinicaId: string, productoId: string): Promise<Producto> {
    const producto = await this.productos.buscar(clinicaId, productoId);
    if (!producto || !producto.activo) throw new ProductoNoEncontradoError();
    return producto;
  }

  private async exigirProveedor(clinicaId: string, proveedorId: string | null): Promise<void> {
    if (proveedorId === null) return;
    if (!(await this.proveedores.buscar(clinicaId, proveedorId))) {
      throw new ProveedorNoEncontradoError();
    }
  }

  private cambio(
    nuevo: Producto,
    anterior: Producto | null,
    actor: UsuarioAutenticado,
    ahora: Date,
  ): CambioDePrecio {
    return {
      id: this.ids.nuevoId(),
      clinicaId: nuevo.clinicaId,
      productoId: nuevo.id,
      precioAnterior: anterior ? anterior.precioBase.texto : null,
      precioNuevo: nuevo.precioBase.texto,
      categoriaAnterior: anterior ? anterior.categoriaImpuesto : null,
      categoriaNueva: nuevo.categoriaImpuesto,
      cambiadoPor: actor.usuarioId,
      cambiadoEn: ahora,
    };
  }

  private async leer(
    actor: UsuarioAutenticado,
    clinicaId: string,
    productoId: string,
  ): Promise<ProductoVista> {
    const guardado = await this.productos.buscar(clinicaId, productoId);
    if (!guardado) throw new ProductoNoEncontradoError();
    const minimos = await this.sedes.listarDe(clinicaId, [productoId]);
    return this.vista(guardado, minimos.get(productoId) ?? [], actor);
  }

  private vista(p: Producto, minimos: StockMinimo[], actor: UsuarioAutenticado): ProductoVista {
    return {
      productoId: p.id,
      codigo: p.codigo,
      nombre: p.nombre,
      presentacion: p.presentacion,
      categoria: p.categoria,
      unidad: p.unidad,
      requiereReceta: p.requiereReceta,
      facturableEnAtencion: p.facturableEnAtencion,
      manejaLote: p.manejaLote,
      precioBase: p.precioBase.texto,
      categoriaImpuesto: p.categoriaImpuesto,
      proveedorPreferidoId: p.proveedorPreferidoId,
      estado: p.estado,
      version: p.version,
      stockMinimo: [...minimos]
        .sort((a, b) => a.sedeId.localeCompare(b.sedeId))
        .map((m) => ({ sedeId: m.sedeId, stockMinimo: m.stockMinimo })),
      actualizadoEn: p.actualizadoEn ? fechaConOffset(p.actualizadoEn, actor.zonaHoraria) : null,
    };
  }
}
