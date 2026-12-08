// Feature M4-005
// Caso de uso «Registrar ajuste de inventario» (US1, FR-001 a FR-004). Recibe la sede y el actor, no
// lee nada de la petición HTTP (M3-014 lo reutiliza con el motivo DEVOLUCION_CLIENTE). La clínica sale
// siempre del token. En una sola transacción: bloquea el lote, calcula el ajuste con su saldo real,
// guarda el ajuste y mueve la existencia dejando el movimiento en el kardex (BR-001, NFR-001).
import { DatosInvalidosError } from '../../../domain/errors/error-dominio';
import { fechaLocal } from '../../../domain/model/shared/fechas';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import { LoteNoEncontradoError } from '../../../domain/errors/lote-no-encontrado.error';
import { ProductoNoEncontradoError } from '../../../domain/errors/producto-no-encontrado.error';
import { ProhibidoError, SedeNoPermitidaError } from '../../../domain/errors/error-dominio';
import {
  AjusteInventario,
  cantidadConSigno,
  referenciaDeAjuste,
  resolverAjuste,
  tipoDeMovimientoDe,
  validarAjuste,
} from '../../../domain/model/inventario/ajuste-inventario';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import type {
  AjusteRegistrado,
  LoteParaAjuste,
  ComandoDeAjuste,
  RegistrarAjusteDeInventarioUseCase,
} from '../../../domain/ports/in/inventario/registrar-ajuste-de-inventario.use-case';
import type { ProductoRepositoryPort } from '../../../domain/ports/out/catalogo/producto.repository.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { AjusteInventarioRepositoryPort } from '../../../domain/ports/out/inventario/ajuste-inventario.repository.port';
import type { MovimientoInventarioRepositoryPort } from '../../../domain/ports/out/inventario/movimiento-inventario.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';

export class RegistrarAjusteDeInventarioService implements RegistrarAjusteDeInventarioUseCase {
  constructor(
    private readonly productos: ProductoRepositoryPort,
    private readonly ajustes: AjusteInventarioRepositoryPort,
    private readonly movimientos: MovimientoInventarioRepositoryPort,
    private readonly ids: GeneradorIdPort,
    private readonly reloj: RelojPort,
    private readonly transaccion: TransaccionPort,
  ) {}

  async lotesDelProducto(
    actor: UsuarioAutenticado,
    sedeId: string,
    productoId: unknown,
  ): Promise<LoteParaAjuste[]> {
    if (!actor.clinicaId) throw new ProhibidoError();
    const clinicaId = actor.clinicaId;
    if (!actor.sedes.some((s) => s.toLowerCase() === sedeId.toLowerCase())) {
      throw new SedeNoPermitidaError();
    }
    if (typeof productoId !== 'string' || !PATRON_UUID.test(productoId)) {
      throw new DatosInvalidosError([
        { campo: 'productoId', problema: 'Debe ser el identificador de un producto' },
      ]);
    }
    const producto = await this.productos.buscar(clinicaId, productoId);
    if (!producto || !producto.activo) throw new ProductoNoEncontradoError();
    const hoy = fechaLocal(this.reloj.ahora(), actor.zonaHoraria);
    const lotes = await this.ajustes.listarLotesDeProducto(clinicaId, sedeId, productoId);
    return lotes.map((l) => ({
      loteId: l.id,
      codigoLote: l.codigoLote,
      fechaVencimiento: l.fechaVencimiento,
      cantidadDisponible: l.cantidadDisponible,
      vencido: l.estaVencidoEl(hoy),
      negativo: l.cantidadDisponible.startsWith('-'),
    }));
  }

  async registrar(
    actor: UsuarioAutenticado,
    sedeId: string,
    comando: ComandoDeAjuste,
  ): Promise<AjusteRegistrado> {
    if (!actor.clinicaId) throw new ProhibidoError();
    const clinicaId = actor.clinicaId;
    if (!actor.sedes.some((s) => s.toLowerCase() === sedeId.toLowerCase())) {
      throw new SedeNoPermitidaError();
    }
    // Orden de errores: forma (400 DATOS_INVALIDOS) → cantidades (400 CANTIDAD_INVALIDA) → producto
    // (404) → lote (404) → conteo sin diferencia (400) → exceso (409, dentro de la transacción).
    const pedido = validarAjuste(comando);

    const producto = await this.productos.buscar(clinicaId, pedido.productoId);
    if (!producto || !producto.activo) throw new ProductoNoEncontradoError();

    const ahora = this.reloj.ahora();
    return this.transaccion.ejecutar(async (tx) => {
      const lote = await this.ajustes.bloquearLote(
        clinicaId,
        sedeId,
        pedido.productoId,
        pedido.loteId,
        tx,
      );
      if (!lote) throw new LoteNoEncontradoError();

      const resuelto = resolverAjuste(pedido, lote.cantidadDisponible);
      const ajusteId = this.ids.nuevoId();
      await this.ajustes.crear(
        new AjusteInventario({
          id: ajusteId,
          clinicaId,
          sedeId,
          productoId: pedido.productoId,
          loteId: lote.id,
          tipo: resuelto.tipo,
          cantidad: resuelto.cantidad,
          cantidadContada: resuelto.cantidadContada,
          motivo: pedido.motivo,
          observacion: pedido.observacion,
          registradoPor: actor.usuarioId,
          registradoEn: ahora,
        }),
        tx,
      );
      const { saldoLote } = await this.movimientos.mover(
        clinicaId,
        sedeId,
        pedido.productoId,
        lote.id,
        cantidadConSigno(resuelto.tipo, resuelto.cantidad),
        {
          tipo: tipoDeMovimientoDe(resuelto.tipo),
          origenTipo: 'AJUSTE',
          origenId: ajusteId,
          origenLineaId: ajusteId,
          referencia: referenciaDeAjuste(pedido.motivo),
          costoUnitario: null,
          ocurridoEn: ahora,
          registradoPor: actor.usuarioId,
        },
        tx,
      );
      return { ajusteId, tipo: resuelto.tipo, cantidad: resuelto.cantidad, saldoLote };
    });
  }
}
