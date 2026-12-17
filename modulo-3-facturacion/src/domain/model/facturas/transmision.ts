// Feature M3-013
// Feature M3-014
import type { Ambiente } from '../configuracion/configuracion-fiscal';
import type { TipoDocumento } from '../configuracion/numeracion';
import type {
  AdquirienteFactura,
  EmisorFactura,
  EstadoDian,
  LineaFactura,
  TotalesFactura,
} from './factura';

export const ESTADOS_TRANSMISION = ['PENDIENTE', 'ACEPTADA', 'RECHAZADA', 'FALLIDA'] as const;

export interface DatosParaTransmision extends TotalesFactura {
  numero: string;
  numeroFiscal: string;
  emitidaEn: Date;
  claveTecnica: string | null;
  emisor: EmisorFactura;
  adquiriente: AdquirienteFactura;
  lineas: LineaFactura[];
  /** Solo en una nota crédito: el número de la factura que anula. */
  facturaAnulada?: string;
}
export interface ContenidoDocumento
  extends Omit<DatosParaTransmision, 'claveTecnica' | 'emitidaEn'> {
  emitidaEn: string;
  ambiente: Ambiente;
  cufe: string;
}
export interface Documento {
  tipoDocumento: TipoDocumento;
  documentoId: string;
}
export interface Reclamada extends Documento {
  clinicaId: string;
  transmisionId: string;
  contenido: ContenidoDocumento;
  intentos: number;
}
export interface EstadoTransmision {
  estado: EstadoDian;
  intentos: number;
  proximoIntentoEn: Date | null;
  mensajes: string[];
}
export interface FilaPanel extends Documento, EstadoTransmision {
  transmisionId: string;
  numero: string;
  creadaEn: Date;
  aceptadaEn: Date | null;
}
export interface FiltroTransmisiones {
  estado?: EstadoDian;
  desde?: Date;
  hastaExclusivo?: Date;
}
export interface RespuestaProveedor {
  resultado: 'ACEPTADA' | 'RECHAZADA';
  mensajes: string[];
}

export class Transmision {
  private constructor(
    readonly estado: EstadoDian,
    readonly intentos: number,
    readonly mensajes: string[],
    readonly esperaMinutos: number | null,
  ) {
    if (!Number.isInteger(intentos) || intentos < 0 || intentos > 5)
      throw new RangeError('Cantidad de reintentos inválida.');
  }
  static respondida(intentos: number, respuesta: RespuestaProveedor) {
    return new Transmision(respuesta.resultado, intentos, respuesta.mensajes, null);
  }
  static sinConexion(intentos: number, mensaje: string) {
    if (intentos === 5) return new Transmision('FALLIDA', intentos, [mensaje], null);
    return new Transmision('PENDIENTE', intentos + 1, [mensaje], 2 ** intentos);
  }
}
