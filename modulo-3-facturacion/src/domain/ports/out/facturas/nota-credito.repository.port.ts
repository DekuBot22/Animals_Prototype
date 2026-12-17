// Feature M3-014
import type {
  CargoDeFactura,
  FacturaParaAnular,
  FacturaReemplazada,
  NotaCreditoDeFactura,
  NuevaNotaCredito,
} from '../../../model/facturas/nota-credito';
import type { ContextoTransaccion } from '../transaccion.port';

export const NOTA_CREDITO_REPOSITORY = Symbol('NOTA_CREDITO_REPOSITORY');

/** Acceso a datos de la anulación. Todo lo que escribe recibe la transacción del llamador. */
export interface NotaCreditoRepositoryPort {
  /** Tutor de los cargos vigentes de la factura, leído sin bloquear (antes de consultar a M1). */
  tutorDeFactura(clinicaId: string, facturaId: string): Promise<string | null>;
  /** Bloquea la factura con `FOR UPDATE`; nulo si no existe en la clínica. */
  bloquearFactura(
    clinicaId: string,
    facturaId: string,
    tx: ContextoTransaccion,
  ): Promise<FacturaParaAnular | null>;
  /** Hay algún pago sin su devolución. */
  tienePagosVigentes(
    clinicaId: string,
    facturaId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean>;
  /** Bloquea los cargos de las líneas vigentes de la factura, ordenados por id. */
  bloquearCargos(
    clinicaId: string,
    facturaId: string,
    tx: ContextoTransaccion,
  ): Promise<CargoDeFactura[]>;
  insertar(nota: NuevaNotaCredito, tx: ContextoTransaccion): Promise<string>;
  /** `ANULADA`, saldo 0 y versión + 1; falso si ya no estaba `EMITIDA`. */
  marcarAnulada(clinicaId: string, facturaId: string, tx: ContextoTransaccion): Promise<boolean>;
  /** Marca `anulada` en las líneas: libera el índice único de un cargo por factura vigente. */
  anularLineas(clinicaId: string, facturaId: string, tx: ContextoTransaccion): Promise<void>;
  /** Devuelve a `PENDIENTE` los cargos `FACTURADO` y devuelve cuántos cambió. */
  liberarCargos(
    clinicaId: string,
    cargoIds: readonly string[],
    tx: ContextoTransaccion,
  ): Promise<number>;
  /** Pasa a `DESCARTADO` los cargos `FACTURADO` y devuelve cuántos cambió. */
  descartarCargos(
    clinicaId: string,
    cargoIds: readonly string[],
    motivo: string,
    usuarioId: string,
    tx: ContextoTransaccion,
  ): Promise<number>;
  enlazarReemplazo(
    clinicaId: string,
    notaCreditoId: string,
    facturaReemplazoId: string,
    tx: ContextoTransaccion,
  ): Promise<void>;
  /** La nota crédito que anuló la factura, para el detalle. */
  deFactura(clinicaId: string, facturaId: string): Promise<NotaCreditoDeFactura | null>;
  /** La factura anulada a la que reemplaza esta, para el detalle. */
  reemplazaA(clinicaId: string, facturaId: string): Promise<FacturaReemplazada | null>;
}
