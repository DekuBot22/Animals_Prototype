// Feature M3-013
// Feature M3-014
import type {
  ContenidoDocumento,
  DatosParaTransmision,
  EstadoTransmision,
  FilaPanel,
  FiltroTransmisiones,
  Reclamada,
  Transmision,
} from '../../../model/facturas/transmision';
import type { ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ContextoTransaccion } from '../transaccion.port';
export const TRANSMISION_REPOSITORY = Symbol('TRANSMISION_REPOSITORY');
export interface TransmisionDocumentoRepositoryPort {
  datosFactura(
    clinicaId: string,
    facturaId: string,
    tx: ContextoTransaccion,
  ): Promise<DatosParaTransmision>;
  crear(
    clinicaId: string,
    facturaId: string,
    contenido: ContenidoDocumento,
    tx: ContextoTransaccion,
  ): Promise<void>;
  /** Los datos de la nota crédito para transmitirla: los de la factura anulada y los propios. */
  datosNotaCredito(
    clinicaId: string,
    notaCreditoId: string,
    tx: ContextoTransaccion,
  ): Promise<DatosParaTransmision>;
  /** Crea la transmisión `PENDIENTE` de la nota crédito y le pone su CUDE y su estado DIAN. */
  crearNotaCredito(
    clinicaId: string,
    notaCreditoId: string,
    contenido: ContenidoDocumento,
    tx: ContextoTransaccion,
  ): Promise<void>;
  reclamar(): Promise<Reclamada[]>;
  guardar(fila: Reclamada, resultado: Transmision, tx: ContextoTransaccion): Promise<boolean>;
  // null indica que no existe la factura. Sin estado electrónico se devuelve NO_APLICA.
  consultar(
    clinicaId: string,
    facturaId: string,
  ): Promise<(EstadoTransmision & { cufe: string }) | 'NO_APLICA' | null>;
  listar(
    clinicaId: string,
    filtro: FiltroTransmisiones,
    pagina: ParametrosPaginacion,
  ): Promise<{ items: FilaPanel[]; total: number }>;
  reintentar(clinicaId: string, transmisionId: string, tx: ContextoTransaccion): Promise<boolean>;
}
