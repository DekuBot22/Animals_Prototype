// Feature M3-011
import type {
  PagosDeSesionPort,
  ResumenDePagos,
} from '../../../../domain/ports/out/caja/pagos-de-sesion.port';

// M3-012 sustituye este adaptador al registrar pagos y devoluciones.
export class PagosDeSesionNeutro implements PagosDeSesionPort {
  async resumen(): Promise<ResumenDePagos> {
    const cero = () => ({ pagos: '0.00', devoluciones: '0.00', neto: '0.00' });
    return {
      pagos: [],
      totalesPorMedio: {
        EFECTIVO: cero(),
        TARJETA_DEBITO: cero(),
        TARJETA_CREDITO: cero(),
        TRANSFERENCIA: cero(),
      },
    };
  }
}
