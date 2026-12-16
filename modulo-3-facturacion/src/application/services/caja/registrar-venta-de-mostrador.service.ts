// Feature M3-008
import { randomUUID } from 'node:crypto';
import { CajaNoAbiertaError } from '../../../domain/errors/caja-no-abierta.error';
import {
  DatosInvalidosError,
  NoAutenticadoError,
  SedeNoPermitidaError,
} from '../../../domain/errors/error-dominio';
import {
  adquirienteVenta,
  leerItems,
  prepararLinea,
} from '../../../domain/model/caja/venta-mostrador';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type {
  RegistrarVentaDeMostradorUseCase,
  SolicitudVenta,
} from '../../../domain/ports/in/caja/registrar-venta-de-mostrador.use-case';
import type { SesionCajaRepositoryPort } from '../../../domain/ports/out/caja/sesion-caja.repository.port';
import type {
  FabricaSobreVenta,
  VentaMostradorRepositoryPort,
} from '../../../domain/ports/out/caja/venta-mostrador.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { FarmaciaPort } from '../../../domain/ports/out/farmacia.port';
import type { OutboxPort } from '../../../domain/ports/out/outbox.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';
import type { EmisionFacturaService } from '../facturas/emision-factura.service';

export class RegistrarVentaDeMostradorService implements RegistrarVentaDeMostradorUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly transaccion: TransaccionPort,
    private readonly sesiones: Pick<SesionCajaRepositoryPort, 'actual'>,
    private readonly farmacia: Pick<FarmaciaPort, 'obtenerProducto'>,
    private readonly ventas: VentaMostradorRepositoryPort,
    private readonly emision: Pick<EmisionFacturaService, 'emitir'>,
    private readonly sobres: FabricaSobreVenta,
    private readonly outbox: Pick<OutboxPort, 'agregar'>,
    private readonly reloj: RelojPort,
  ) {}
  async registrar(solicitud: SolicitudVenta) {
    const items = leerItems(solicitud.items);
    const adquiriente = adquirienteVenta(solicitud.adquiriente);
    const clinicaId = this.contexto.clinicaId();
    const { usuarioId, sedeActiva, zonaHoraria } = this.contexto.obtener();
    if (!usuarioId) throw new NoAutenticadoError();
    if (!sedeActiva) throw new SedeNoPermitidaError();
    const sedeId = sedeActiva.toLowerCase();
    const cajeroId = usuarioId.toLowerCase();
    const sesion = await this.sesiones.actual(clinicaId, cajeroId);
    if (!sesion || sesion.sedeId !== sedeId) throw new CajaNoAbiertaError();
    const { sesionCajaId } = sesion;
    const ventaId = randomUUID();
    // No mantener bloqueos durante las consultas a Farmacia.
    const resultados = await Promise.allSettled(
      items.map(async (item) =>
        prepararLinea(ventaId, sedeId, item, await this.farmacia.obtenerProducto(item.productoId)),
      ),
    );
    const lineas = resultados.map((resultado) => {
      if (resultado.status === 'rejected') throw resultado.reason;
      return resultado.value;
    });
    const cargos = lineas.map((l) => l.cargo);
    const advertencias = lineas.flatMap((l) => (l.aviso ? [l.aviso] : []));
    return this.transaccion.ejecutar(async (tx) => {
      if (!(await this.ventas.bloquearAbierta(clinicaId, cajeroId, sedeId, sesionCajaId, tx)))
        throw new CajaNoAbiertaError();
      await this.ventas.insertarCargos(clinicaId, cargos, tx);
      const { facturaId, numero, total, saldo } = await this.emision
        .emitir(
          {
            clinicaId,
            sedeId,
            usuarioId,
            zonaHoraria,
            tutorId: null,
            origen: 'VENTA_MOSTRADOR',
            adquiriente,
            cargoIds: cargos.map((c) => c.cargoId),
          },
          tx,
        )
        .catch((error: unknown) => {
          if (
            error instanceof DatosInvalidosError &&
            error.detalles?.some((d) => d.campo === 'cargoIds')
          )
            throw new DatosInvalidosError(
              error.detalles.map((d) => (d.campo === 'cargoIds' ? { ...d, campo: 'items' } : d)),
            );
          throw error;
        });
      const registradaEn = await this.ventas.insertar(
        { ventaId, clinicaId, sedeId, sesionCajaId, facturaId, registradaPor: cajeroId },
        tx,
      );
      const sobre = this.sobres.crear(
        'VENTA_MOSTRADOR_REGISTRADA',
        {
          ventaId,
          sedeId,
          registradaEn: fechaConOffset(registradaEn, zonaHoraria),
          items: lineas.map((l) => l.detalle),
        },
        { ocurridoEn: this.reloj.ahora() },
      );
      await this.outbox.agregar(sobre, tx);
      return { ventaId, factura: { facturaId, numero, total, saldo }, advertencias };
    });
  }
}
