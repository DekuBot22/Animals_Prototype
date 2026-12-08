// Feature M4-012
import {
  DatosInvalidosError,
  ProhibidoError,
  SedeNoPermitidaError,
} from '../../../domain/errors/error-dominio';
import { OrdenNoEncontradaError } from '../../../domain/errors/orden-no-encontrada.error';
import { ProductoNoEncontradoError } from '../../../domain/errors/producto-no-encontrado.error';
import { ProveedorInactivoError } from '../../../domain/errors/proveedor-inactivo.error';
import { ProveedorNoEncontradoError } from '../../../domain/errors/proveedor-no-encontrado.error';
import { ProveedorSinEmailError } from '../../../domain/errors/proveedor-sin-email.error';
import {
  OrdenCompra,
  cantidadSugerida,
  normalizarItems,
  type BorradorDeOrden,
  type ItemDeOrden,
} from '../../../domain/model/compras/orden-compra';
import { alertaDeStockBajo } from '../../../domain/model/inventario/alerta';
import {
  validarEntrada,
  type ComandoDeEntrada,
} from '../../../domain/model/inventario/entrada-mercancia';
import { diaSiguiente } from '../../../domain/model/inventario/kardex';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import {
  esFechaYmd,
  fechaConOffset,
  fechaLocal,
  inicioDelDiaLocal,
} from '../../../domain/model/shared/fechas';
import { normalizarPaginacion } from '../../../domain/model/shared/paginacion';
import type {
  ConsultaDeOrdenes,
  GenerarOrdenDeCompraUseCase,
  OrdenDeCompraVista,
} from '../../../domain/ports/in/compras/generar-orden-de-compra.use-case';
import type { RegistrarEntradaDeMercanciaUseCase } from '../../../domain/ports/in/inventario/registrar-entrada-de-mercancia.use-case';
import type { ProductoRepositoryPort } from '../../../domain/ports/out/catalogo/producto.repository.port';
import type { ProveedorRepositoryPort } from '../../../domain/ports/out/catalogo/proveedor.repository.port';
import type { CorreoProveedor } from '../../../domain/ports/out/compras/correo-proveedor.port';
import type { OrdenCompraItemRepositoryPort } from '../../../domain/ports/out/compras/orden-compra-item.repository.port';
import type { OrdenCompraRepositoryPort } from '../../../domain/ports/out/compras/orden-compra.repository.port';
import type { ConsecutivoPort } from '../../../domain/ports/out/consecutivo.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { AlertasRepositoryPort } from '../../../domain/ports/out/inventario/alertas.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';

const VIGENCIA_INTENTO_CORREO_MS = 60_000;

function vista(orden: OrdenCompra, zona: string): OrdenDeCompraVista {
  const d = orden.datos;
  return {
    ordenId: d.id,
    sedeId: d.sedeId,
    proveedorId: d.proveedorId,
    proveedor: d.proveedor,
    numero: d.numero,
    estado: d.estado,
    direccionEntrega: d.direccionEntrega,
    observaciones: d.observaciones,
    motivoCancelacion: d.motivoCancelacion,
    correoPendiente: d.correoPendiente,
    version: d.version,
    creadaEn: fechaConOffset(d.creadoEn, zona),
    enviadaEn: d.enviadaEn && fechaConOffset(d.enviadaEn, zona),
    items: orden.items,
  };
}

export class GenerarOrdenDeCompraService implements GenerarOrdenDeCompraUseCase {
  constructor(
    private readonly ordenes: OrdenCompraRepositoryPort,
    private readonly items: OrdenCompraItemRepositoryPort,
    private readonly proveedores: ProveedorRepositoryPort,
    private readonly productos: ProductoRepositoryPort,
    private readonly alertas: AlertasRepositoryPort,
    private readonly entradas: Pick<RegistrarEntradaDeMercanciaUseCase, 'registrar'>,
    private readonly correo: CorreoProveedor,
    private readonly consecutivo: ConsecutivoPort,
    private readonly ids: GeneradorIdPort,
    private readonly reloj: RelojPort,
    private readonly transaccion: TransaccionPort,
    private readonly advertir: (mensaje: string) => void,
  ) {}

  async sugerir(actor: UsuarioAutenticado, proveedorId: string, sedeId: string) {
    const clinicaId = this.clinicaDe(actor);
    this.exigirSede(actor, sedeId);
    await this.buscarProveedor(clinicaId, proveedorId);
    const hoy = fechaLocal(this.reloj.ahora(), actor.zonaHoraria);
    const candidatos = await this.alertas.candidatosStockBajo(clinicaId, sedeId, hoy);
    return {
      items: candidatos
        .flatMap((producto) => {
          if (producto.proveedorPreferidoId !== proveedorId) return [];
          const alerta = alertaDeStockBajo(producto, producto.stockMinimo, producto.lotes, hoy);
          if (!alerta) return [];
          return [
            {
              productoId: producto.productoId,
              nombre: producto.nombre,
              existencia: alerta.cantidad,
              stockMinimo: producto.stockMinimo,
              cantidadSugerida: cantidadSugerida(producto.stockMinimo, alerta.cantidad),
            },
          ];
        })
        .sort(
          (a, b) =>
            a.nombre.localeCompare(b.nombre, 'es') || a.productoId.localeCompare(b.productoId),
        ),
    };
  }

  async crear(actor: UsuarioAutenticado, borrador: BorradorDeOrden) {
    const clinicaId = this.clinicaDe(actor);
    this.exigirSede(actor, borrador.sedeId);
    return this.transaccion.ejecutar(async (tx) => {
      const { proveedor, items, direccionEntrega, observaciones } = await this.prepararBorrador(
        clinicaId,
        borrador,
        tx,
      );
      const id = this.ids.nuevoId();
      const ahora = this.reloj.ahora();
      await this.ordenes.crear(
        {
          id,
          clinicaId,
          sedeId: borrador.sedeId,
          proveedorId: proveedor.id,
          proveedor: proveedor.razonSocial,
          direccionEntrega,
          observaciones,
          estado: 'BORRADOR',
          numero: null,
          enviadaEn: null,
          enviadaPor: null,
          motivoCancelacion: null,
          correoPendiente: false,
          correoIntentoHasta: null,
          version: 1,
          creadoEn: ahora,
          creadoPor: actor.usuarioId,
          actualizadoEn: ahora,
          actualizadoPor: actor.usuarioId,
        },
        tx,
      );
      await this.items.reemplazar(clinicaId, id, items, tx);
      return { ordenId: id, estado: 'BORRADOR' as const, version: 1 };
    });
  }

  async editar(
    actor: UsuarioAutenticado,
    ordenId: string,
    borrador: BorradorDeOrden,
    version: number,
  ) {
    return this.transaccion.ejecutar(async (tx) => {
      const orden = await this.bloquear(actor, ordenId, tx);
      orden.exigirBorrador(version);
      this.exigirSede(actor, borrador.sedeId);
      const { clinicaId } = orden.datos;
      const { proveedor, items, direccionEntrega, observaciones } = await this.prepararBorrador(
        clinicaId,
        borrador,
        tx,
      );
      const cambios = {
        proveedorId: proveedor.id,
        sedeId: borrador.sedeId,
        direccionEntrega,
        observaciones,
        ...this.auditoria(actor),
      };
      const siguiente = await this.ordenes.guardar(clinicaId, ordenId, cambios, tx);
      await this.items.reemplazar(clinicaId, ordenId, items, tx);
      return vista(
        new OrdenCompra(
          {
            ...orden.datos,
            ...cambios,
            proveedor: proveedor.razonSocial,
            version: siguiente,
          },
          items,
        ),
        actor.zonaHoraria,
      );
    });
  }

  async enviar(actor: UsuarioAutenticado, ordenId: string, version: number, reenviar = false) {
    const intento = await this.transaccion.ejecutar(async (tx) => {
      const orden = await this.bloquear(actor, ordenId, tx);
      const d = orden.datos;
      const auditoria = this.auditoria(actor);
      const ahora = auditoria.actualizadoEn;
      if (reenviar) orden.exigirReenvio(version, ahora);
      else orden.exigirBorrador(version);

      const proveedor = await this.buscarProveedor(d.clinicaId, d.proveedorId, tx);
      const destino = proveedor.email?.trim();
      if (!destino) throw new ProveedorSinEmailError();
      const numero =
        d.numero ??
        `OC-${String(await this.consecutivo.siguiente(d.clinicaId, 'ORDEN_COMPRA', tx)).padStart(6, '0')}`;
      const estado = reenviar ? d.estado : 'ENVIADA';
      const correoIntentoHasta = new Date(ahora.getTime() + VIGENCIA_INTENTO_CORREO_MS);
      await this.ordenes.guardar(
        d.clinicaId,
        ordenId,
        {
          ...auditoria,
          correoIntentoHasta,
          correoPendiente: true,
          ...(reenviar
            ? {}
            : {
                numero,
                estado,
                direccionEntrega: d.direccionEntrega,
                enviadaEn: ahora,
                enviadaPor: actor.usuarioId,
              }),
        },
        tx,
      );
      return {
        clinicaId: d.clinicaId,
        estado,
        correoIntentoHasta,
        mensaje: {
          destino,
          numero,
          proveedor: proveedor.razonSocial,
          direccionEntrega: d.direccionEntrega,
          observaciones: d.observaciones,
          items: orden.items,
        },
      };
    });

    let entregado = false;
    try {
      await this.correo.enviar(intento.mensaje);
      entregado = true;
    } catch {
      // La orden quedó numerada y el administrador puede reintentar desde la pantalla.
    }
    try {
      await this.ordenes.cerrarIntentoDeCorreo(
        intento.clinicaId,
        ordenId,
        intento.correoIntentoHasta,
        entregado,
      );
    } catch {
      this.advertir(
        `No se pudo cerrar el intento de correo de la orden ${ordenId}. La reserva vencerá automáticamente.`,
      );
    }
    return { numero: intento.mensaje.numero, estado: intento.estado, correoPendiente: !entregado };
  }

  async cancelar(actor: UsuarioAutenticado, ordenId: string, motivo: string, version: number) {
    return this.transaccion.ejecutar(async (tx) => {
      const orden = await this.bloquear(actor, ordenId, tx);
      const cambios = { ...orden.cancelar(motivo, version), ...this.auditoria(actor) };
      const siguiente = await this.ordenes.guardar(orden.datos.clinicaId, ordenId, cambios, tx);
      return vista(
        new OrdenCompra(
          {
            ...orden.datos,
            ...cambios,
            version: siguiente,
          },
          orden.items,
        ),
        actor.zonaHoraria,
      );
    });
  }

  async recibir(
    actor: UsuarioAutenticado,
    sedeId: string,
    ordenId: string,
    recepcion: Pick<ComandoDeEntrada, 'documentoProveedor' | 'items'>,
  ) {
    this.exigirSede(actor, sedeId);
    return this.transaccion.ejecutar(async (tx) => {
      const orden = await this.bloquear(actor, ordenId, tx, [sedeId]);
      const { clinicaId, proveedorId } = orden.datos;
      const comando = { ...recepcion, proveedorId };
      const entrada = validarEntrada(comando);
      const { cantidades, estado, advertencias } = orden.recibir(entrada.items);
      const { entradaId } = await this.entradas.registrar(actor, sedeId, comando, {
        ordenCompraId: ordenId,
        tx,
      });
      await this.items.acumular(clinicaId, ordenId, cantidades, tx);
      await this.ordenes.guardar(clinicaId, ordenId, { estado, ...this.auditoria(actor) }, tx);
      return { entradaId, estadoOrden: estado, advertencias };
    });
  }

  async listar(actor: UsuarioAutenticado, consulta: ConsultaDeOrdenes) {
    const clinicaId = this.clinicaDe(actor);
    const { estado, proveedorId, desde, hasta } = consulta;
    if (desde !== undefined && (!esFechaYmd(desde) || (hasta !== undefined && desde > hasta))) {
      throw new DatosInvalidosError([
        { campo: 'desde', problema: 'Ingrese una fecha válida anterior o igual a la fecha final' },
      ]);
    }
    if (hasta !== undefined && !esFechaYmd(hasta)) {
      throw new DatosInvalidosError([{ campo: 'hasta', problema: 'Ingrese una fecha válida' }]);
    }
    const zona = actor.zonaHoraria;
    const pagina = await this.ordenes.listar(
      clinicaId,
      {
        sedes: actor.sedes,
        estado,
        proveedorId,
        desde: desde ? inicioDelDiaLocal(desde, zona) : undefined,
        hasta: hasta ? inicioDelDiaLocal(diaSiguiente(hasta), zona) : undefined,
      },
      normalizarPaginacion(consulta),
    );
    return { ...pagina, items: pagina.items.map((orden) => vista(orden, zona)) };
  }

  private async prepararBorrador(
    clinicaId: string,
    borrador: BorradorDeOrden,
    tx: ContextoTransaccion,
  ) {
    const normalizados = normalizarItems(borrador.items);
    const direccionEntrega = borrador.direccionEntrega.trim();
    if (!direccionEntrega) {
      throw new DatosInvalidosError([
        { campo: 'direccionEntrega', problema: 'Ingrese la dirección de entrega' },
      ]);
    }
    const proveedor = await this.buscarProveedor(clinicaId, borrador.proveedorId, tx);
    if (!proveedor.activo) throw new ProveedorInactivoError();
    const items: ItemDeOrden[] = [];
    for (const item of normalizados) {
      const producto = await this.productos.buscar(clinicaId, item.productoId, tx);
      if (!producto?.activo) throw new ProductoNoEncontradoError();
      items.push({
        ...item,
        id: this.ids.nuevoId(),
        costoEstimado: item.costoEstimado ?? null,
        cantidadRecibida: '0.00',
        productoNombre: producto.nombre,
        manejaLote: producto.manejaLote,
      });
    }
    return {
      proveedor,
      items,
      direccionEntrega,
      observaciones: borrador.observaciones?.trim() || null,
    };
  }

  private async bloquear(
    actor: UsuarioAutenticado,
    ordenId: string,
    tx: ContextoTransaccion,
    sedes = actor.sedes,
  ) {
    const orden = await this.ordenes.bloquear(this.clinicaDe(actor), ordenId, sedes, tx);
    if (!orden) throw new OrdenNoEncontradaError();
    return orden;
  }

  private async buscarProveedor(clinicaId: string, proveedorId: string, tx?: ContextoTransaccion) {
    const proveedor = await this.proveedores.buscar(clinicaId, proveedorId, tx);
    if (!proveedor) throw new ProveedorNoEncontradoError();
    return proveedor;
  }

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }

  private exigirSede(actor: UsuarioAutenticado, sedeId: string): void {
    if (!actor.sedes.includes(sedeId)) throw new SedeNoPermitidaError();
  }

  private auditoria(actor: UsuarioAutenticado) {
    return { actualizadoEn: this.reloj.ahora(), actualizadoPor: actor.usuarioId };
  }
}
