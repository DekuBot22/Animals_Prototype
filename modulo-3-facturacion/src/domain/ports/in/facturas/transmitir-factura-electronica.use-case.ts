// Feature M3-013
import type { EstadoDian } from '../../../model/facturas/factura';
import type { FilaPanel } from '../../../model/facturas/transmision';
import type { Pagina } from '../../../model/shared/paginacion';
export const TRANSMITIR_FACTURA_ELECTRONICA = Symbol('TRANSMITIR_FACTURA_ELECTRONICA');
export interface ConsultaTransmisiones {
  estado?: string;
  desde?: string;
  hasta?: string;
  pagina?: unknown;
  tamanoPagina?: unknown;
}
export interface DetalleTransmision {
  estado: EstadoDian | 'NO_APLICA';
  cufe: string | null;
  intentos: number;
  proximoIntentoEn: string | null;
  mensajes: string[];
}
export interface ItemTransmision
  extends Omit<FilaPanel, 'creadaEn' | 'aceptadaEn' | 'proximoIntentoEn'> {
  creadaEn: string;
  aceptadaEn: string | null;
  proximoIntentoEn: string | null;
}
export interface TransmitirFacturaElectronicaUseCase {
  procesar(): Promise<void>;
  consultar(facturaId: string): Promise<DetalleTransmision>;
  reintentar(transmisionId: string): Promise<void>;
  listar(consulta: ConsultaTransmisiones): Promise<Pagina<ItemTransmision>>;
}
