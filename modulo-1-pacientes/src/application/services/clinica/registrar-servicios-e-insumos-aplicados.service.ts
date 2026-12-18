// Feature M1-010
// Caso de uso «Registrar servicios e insumos aplicados» (US1 y US2, FR-001 a FR-006). Solo el autor
// agrega o quita líneas y solo en una atención en BORRADOR (los mismos errores y el mismo orden que
// M1-009: no existe → finalizada → de otro → datos). El servicio guarda lo suyo: el catálogo es de M1.
// El insumo se consulta a Farmacia (M4, por `FarmaciaPort` de M1-008) FUERA de la transacción: una
// llamada HTTP no mantiene abierta la base. La línea copia lo que M4 informó (M4 es el dueño del
// precio, BR-001 de M1-008); si M4 no responde, `FARMACIA_NO_DISPONIBLE` y los servicios siguen.
// Cada línea lleva su propio `lineaId` (BR-001): la clave con la que M3 y M4 no procesan dos veces lo
// mismo. La vacuna aplicada y su aviso se crean al finalizar (`CrearVacunasAplicadasAlFinalizar`).
import { LineaNoEncontradaError } from '../../../domain/errors/linea-no-encontrada.error';
import { ProhibidoError } from '../../../domain/errors/error-dominio';
import { AtencionNoEncontradaError } from '../../../domain/errors/atencion-no-encontrada.error';
import { AtencionNoEditableError } from '../../../domain/errors/atencion-no-editable.error';
import { MascotaNoEncontradaError } from '../../../domain/errors/mascota-no-encontrada.error';
import { ServicioNoEncontradoError } from '../../../domain/errors/servicio-no-encontrado.error';
import type { Atencion } from '../../../domain/model/clinica/atencion';
import {
  advertenciasDeExistencia,
  elegirLote,
  esVacuna,
  exigirSinDatosDeVacuna,
  exigirTopesDeLinea,
  resolverDosisAplicada,
  validarInsumoPedido,
  validarServicioPedido,
  type ComandoAgregarInsumo,
  type ComandoAgregarServicio,
  type DosisAplicada,
} from '../../../domain/model/clinica/insumo-aplicado';
import { LineaInsumo, LineaServicio } from '../../../domain/model/clinica/linea-servicio-insumo';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { aDecimal, formatearImporte } from '../../../domain/model/shared/decimal-texto';
import { fechaLocal } from '../../../domain/model/shared/fechas';
import type {
  InsumoAgregado,
  RegistrarServiciosEInsumosAplicadosUseCase,
  ServicioAgregado,
} from '../../../domain/ports/in/clinica/registrar-servicios-e-insumos-aplicados.use-case';
import type { ServicioRepositoryPort } from '../../../domain/ports/out/catalogos/servicio.repository.port';
import type { AtencionInsumoRepositoryPort } from '../../../domain/ports/out/clinica/atencion-insumo.repository.port';
import type { AtencionServicioRepositoryPort } from '../../../domain/ports/out/clinica/atencion-servicio.repository.port';
import type { AtencionRepositoryPort } from '../../../domain/ports/out/clinica/atencion.repository.port';
import type { FarmaciaPort } from '../../../domain/ports/out/farmacia.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { MascotaRepositoryPort } from '../../../domain/ports/out/registro/mascota.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';
import type { DosisDelEsquema } from './dosis-del-esquema';

export class RegistrarServiciosEInsumosAplicadosService
  implements RegistrarServiciosEInsumosAplicadosUseCase
{
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly atenciones: AtencionRepositoryPort,
    private readonly lineasDeServicio: AtencionServicioRepositoryPort,
    private readonly lineasDeInsumo: AtencionInsumoRepositoryPort,
    private readonly catalogo: ServicioRepositoryPort,
    private readonly farmacia: FarmaciaPort,
    private readonly mascotas: MascotaRepositoryPort,
    private readonly dosis: DosisDelEsquema,
    private readonly generadorId: GeneradorIdPort,
    private readonly reloj: RelojPort,
  ) {}

  async agregarServicio(
    actor: UsuarioAutenticado,
    atencionId: string,
    comando: ComandoAgregarServicio,
  ): Promise<ServicioAgregado> {
    const clinicaId = this.clinicaDe(actor);
    return this.transaccion.ejecutar(async (tx) => {
      const atencion = await this.exigirBorradorPropio(clinicaId, atencionId, actor, tx);
      const pedido = validarServicioPedido(comando);
      // Un servicio archivado ya no se ofrece (M1-002 BR-002): es como si no existiera.
      const servicio = await this.catalogo.buscarNoArchivado(clinicaId, pedido.servicioId, tx);
      if (!servicio) throw new ServicioNoEncontradoError();
      // Tope del contrato: el precio de hoy según el tamaño de la mascota (se vuelve a comprobar al congelar).
      const mascota = await this.mascotas.buscar(clinicaId, atencion.mascotaId, tx);
      if (!mascota) throw new MascotaNoEncontradaError();
      exigirTopesDeLinea(
        pedido.cantidad,
        servicio.resolverPrecio(mascota.tamano).valor,
        'cantidad',
      );
      await this.exigirQueSigaEnBorrador(clinicaId, atencionId, tx);
      const linea = new LineaServicio({
        id: this.generadorId.nuevoId(),
        clinicaId,
        atencionId,
        servicioId: servicio.id,
        codigo: servicio.codigo,
        nombre: servicio.nombre,
        categoriaServicio: servicio.categoria,
        cantidad: pedido.cantidad,
        // BR-002 de M1-002: el precio se congela al finalizar, no ahora.
        precioBase: null,
        categoriaImpuesto: servicio.categoriaImpuesto,
        requiereConsentimiento: servicio.requiereConsentimiento,
      });
      await this.lineasDeServicio.agregar(linea, tx);
      return { lineaId: linea.id };
    });
  }

  async quitarServicio(
    actor: UsuarioAutenticado,
    atencionId: string,
    lineaId: string,
  ): Promise<void> {
    const clinicaId = this.clinicaDe(actor);
    await this.transaccion.ejecutar(async (tx) => {
      await this.exigirBorradorPropio(clinicaId, atencionId, actor, tx);
      await this.exigirQueSigaEnBorrador(clinicaId, atencionId, tx);
      if (!(await this.lineasDeServicio.eliminar(clinicaId, atencionId, lineaId, tx))) {
        throw new LineaNoEncontradaError();
      }
    });
  }

  async agregarInsumo(
    actor: UsuarioAutenticado,
    atencionId: string,
    comando: ComandoAgregarInsumo,
  ): Promise<InsumoAgregado> {
    const clinicaId = this.clinicaDe(actor);
    // 1. Antes de molestar a Farmacia: la atención existe, es un borrador y es del autor.
    const atencion = await this.exigirBorradorPropio(clinicaId, atencionId, actor);
    const pedido = validarInsumoPedido(comando);

    // 2. M4 es la dueña del producto, sus lotes y su precio: `PRODUCTO_NO_ENCONTRADO` o el 424.
    const producto = await this.farmacia.obtenerProducto(pedido.productoId);
    const hoy = fechaLocal(this.reloj.ahora(), actor.zonaHoraria);
    const lote = elegirLote(producto, pedido.loteId, hoy); // nulo si el producto no maneja lote
    // Tope del contrato: M4 informa el precio y no cambia hasta que se finaliza (la línea lo copia).
    exigirTopesDeLinea(pedido.cantidad, producto.precioBase, 'cantidad');

    // 3. Una vacuna exige la dosis del esquema de la especie de la mascota y propone la próxima.
    let dosis: DosisAplicada | null = null;
    if (esVacuna(producto)) {
      const mascota = await this.mascotas.buscar(clinicaId, atencion.mascotaId);
      if (!mascota) throw new MascotaNoEncontradaError();
      dosis = resolverDosisAplicada(
        pedido,
        await this.dosis.deLaEspecie(clinicaId, mascota.especieId),
        hoy,
      );
    } else {
      exigirSinDatosDeVacuna(pedido);
    }

    // 4. Se guarda: se vuelve a comprobar el borrador con la fila bloqueada (pudo finalizarse mientras tanto).
    return this.transaccion.ejecutar(async (tx) => {
      await this.exigirBorradorPropio(clinicaId, atencionId, actor, tx);
      await this.exigirQueSigaEnBorrador(clinicaId, atencionId, tx);
      const yaAgregadas = await this.lineasDeInsumo.listarPorAtencion(clinicaId, atencionId, tx);
      // Con lote: lo disponible del lote. Sin lote: la existencia de la sede del producto y lo ya
      // agregado de ese producto sin lote (Farmacia lo descuenta de su lote técnico «sin lote»).
      const delMismoLote = yaAgregadas
        .filter((l) =>
          lote
            ? l.loteId !== null && l.loteId.toLowerCase() === lote.loteId.toLowerCase()
            : l.loteId === null && l.productoId === producto.productoId,
        )
        .reduce((suma, l) => suma.plus(aDecimal(l.cantidad)), aDecimal('0'));
      const advertencias = advertenciasDeExistencia(
        lote ?? { cantidadDisponible: producto.existenciaSede },
        pedido.cantidad,
        delMismoLote.toFixed(),
      );
      const linea = new LineaInsumo({
        id: this.generadorId.nuevoId(),
        clinicaId,
        atencionId,
        productoId: producto.productoId,
        loteId: lote?.loteId ?? null,
        codigoLote: lote?.codigoLote ?? null,
        // FR-003: se copia lo que M4 informó (nombre, unidad, categoría, facturable, precio, impuesto).
        nombre: producto.nombre,
        categoriaProducto: producto.categoria,
        unidad: producto.unidad,
        cantidad: formatearImporte(pedido.cantidad),
        facturable: producto.facturableEnAtencion,
        precioBase: formatearImporte(producto.precioBase),
        categoriaImpuesto: producto.categoriaImpuesto,
        dosisCodigo: dosis?.dosisCodigo ?? null,
        proximaDosisFecha: dosis?.proximaDosisFecha ?? null,
      });
      await this.lineasDeInsumo.agregar(linea, tx);
      return {
        lineaId: linea.id,
        ...(advertencias.length > 0 ? { advertencias } : {}),
        ...(dosis ? { proximaDosisFecha: dosis.proximaDosisFecha } : {}),
      };
    });
  }

  async quitarInsumo(
    actor: UsuarioAutenticado,
    atencionId: string,
    lineaId: string,
  ): Promise<void> {
    const clinicaId = this.clinicaDe(actor);
    await this.transaccion.ejecutar(async (tx) => {
      await this.exigirBorradorPropio(clinicaId, atencionId, actor, tx);
      await this.exigirQueSigaEnBorrador(clinicaId, atencionId, tx);
      if (!(await this.lineasDeInsumo.eliminar(clinicaId, atencionId, lineaId, tx))) {
        throw new LineaNoEncontradaError();
      }
    });
  }

  /** Orden de M1-009: la atención existe → no está finalizada → es del autor. */
  private async exigirBorradorPropio(
    clinicaId: string,
    atencionId: string,
    actor: UsuarioAutenticado,
    tx?: ContextoTransaccion,
  ): Promise<Atencion> {
    const atencion = await this.atenciones.buscar(clinicaId, atencionId, tx);
    if (!atencion) throw new AtencionNoEncontradaError();
    atencion.exigirBorrador();
    atencion.exigirAutor(actor.usuarioId);
    return atencion;
  }

  /**
   * Toma el bloqueo de la fila del borrador: finalizar espera a que termine este cambio y este
   * espera a que termine la finalización. Si la atención se finalizó entre tanto, es no editable.
   */
  private async exigirQueSigaEnBorrador(
    clinicaId: string,
    atencionId: string,
    tx: ContextoTransaccion,
  ): Promise<void> {
    if (!(await this.atenciones.bloquearBorrador(clinicaId, atencionId, tx))) {
      throw new AtencionNoEditableError();
    }
  }

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }
}
