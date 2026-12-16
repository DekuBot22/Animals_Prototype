// Feature M3-012
import { CajaNoAbiertaError } from '../../../domain/errors/caja-no-abierta.error';
import { NoAutenticadoError, SedeNoPermitidaError } from '../../../domain/errors/error-dominio';
import { FacturaNoEncontradaError } from '../../../domain/errors/factura-no-encontrada.error';
import { PagoNoEncontradoError } from '../../../domain/errors/pago-no-encontrado.error';
import { PagoYaDevueltoError } from '../../../domain/errors/pago-ya-devuelto.error';
import { devolver, leerMotivo } from '../../../domain/model/caja/devolucion';
import { aplicarMovimiento, leerPago, type SolicitudPago } from '../../../domain/model/caja/pago';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import type { RegistrarPagoUseCase } from '../../../domain/ports/in/caja/registrar-pago.use-case';
import type { PagoRepositoryPort } from '../../../domain/ports/out/caja/pago.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';

export async function historial(
  pagos: Pick<PagoRepositoryPort, 'listar'>,
  clinicaId: string,
  facturaId: string,
  zona: string,
) {
  const filas = await pagos.listar(clinicaId, facturaId);
  return filas.map((p) => ({ ...p, registradoEn: fechaConOffset(p.registradoEn, zona) }));
}

export class RegistrarPagoService implements RegistrarPagoUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly transaccion: TransaccionPort,
    private readonly pagos: PagoRepositoryPort,
  ) {}
  private async caja(clinicaId: string, tx: ContextoTransaccion) {
    const { usuarioId, sedeActiva } = this.contexto.obtener();
    if (!usuarioId) throw new NoAutenticadoError();
    if (!sedeActiva) throw new SedeNoPermitidaError();
    const registradoPor = usuarioId.toLowerCase(),
      sedeId = sedeActiva.toLowerCase();
    const sesionCajaId = await this.pagos.bloquearCaja(clinicaId, registradoPor, sedeId, tx);
    if (!sesionCajaId) throw new CajaNoAbiertaError();
    return { sesionCajaId, sedeId, registradoPor };
  }
  async registrar(id: string, entrada: SolicitudPago) {
    const pago = leerPago(entrada);
    const clinicaId = this.contexto.clinicaId();
    return this.transaccion.ejecutar(async (tx) => {
      const caja = await this.caja(clinicaId, tx);
      if (!PATRON_UUID.test(id)) throw new FacturaNoEncontradaError();
      const facturaId = id.toLowerCase();
      const factura = await this.pagos.bloquearFactura(clinicaId, facturaId, tx);
      if (!factura) throw new FacturaNoEncontradaError();
      const saldo = aplicarMovimiento(factura, pago);
      const pagoId = await this.pagos.insertar(clinicaId, facturaId, { ...pago, ...caja }, tx);
      await this.pagos.actualizarSaldo(clinicaId, facturaId, saldo, tx);
      return { pagoId, ...saldo, cambio: pago.cambio };
    });
  }
  async listar(id: string) {
    const clinicaId = this.contexto.clinicaId();
    const facturaId = id.toLowerCase();
    if (!PATRON_UUID.test(id) || !(await this.pagos.existeFactura(clinicaId, facturaId)))
      throw new FacturaNoEncontradaError();
    return {
      items: await historial(this.pagos, clinicaId, facturaId, this.contexto.obtener().zonaHoraria),
    };
  }
  async devolver(id: string, entrada: unknown) {
    const motivo = leerMotivo(entrada);
    const clinicaId = this.contexto.clinicaId();
    return this.transaccion.ejecutar(async (tx) => {
      const caja = await this.caja(clinicaId, tx);
      if (!PATRON_UUID.test(id)) throw new PagoNoEncontradoError();
      const original = await this.pagos.original(clinicaId, id.toLowerCase(), tx);
      if (!original) throw new PagoNoEncontradoError();
      const { facturaId, pagoId } = original;
      const factura = await this.pagos.bloquearFactura(clinicaId, facturaId, tx);
      if (!factura) throw new PagoNoEncontradoError();
      if (await this.pagos.yaDevuelto(clinicaId, pagoId, tx)) throw new PagoYaDevueltoError();
      const movimiento = devolver(original, motivo);
      const saldo = aplicarMovimiento(factura, movimiento);
      const devolucionId = await this.pagos.insertar(
        clinicaId,
        facturaId,
        { ...movimiento, ...caja },
        tx,
      );
      await this.pagos.actualizarSaldo(clinicaId, facturaId, saldo, tx);
      return { devolucionId, ...saldo };
    });
  }
}
