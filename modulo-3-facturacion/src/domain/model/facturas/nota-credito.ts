// Feature M3-014
import { DatosAdquirienteIncompletosError } from '../../errors/datos-adquiriente-incompletos.error';
import {
  DatosInvalidosError,
  VersionEnConflictoError,
  type DetalleError,
} from '../../errors/error-dominio';
import { FacturaAnuladaError } from '../../errors/factura-anulada.error';
import { leerSolicitudAdquiriente, type SolicitudAdquiriente } from './adquiriente-factura';
import type { EstadoFactura } from './factura';

export const MOTIVOS_ANULACION = [
  'ERROR_EN_DATOS',
  'ERROR_EN_COBRO',
  'DEVOLUCION_TOTAL',
  'OTRO',
] as const;
export type MotivoAnulacion = (typeof MOTIVOS_ANULACION)[number];

export const OBSERVACION_MINIMA = 10;
export const OBSERVACION_MAXIMA = 500;

export interface SolicitudAnulacion {
  motivo: MotivoAnulacion;
  observacion: string;
  liberarCargos: boolean;
  /** Presente si se refactura: el adquiriente de la factura nueva. */
  refacturar?: SolicitudAdquiriente;
  version: number;
}

/** La factura tal como se bloquea para anularla. */
export interface FacturaParaAnular {
  facturaId: string;
  numero: string;
  sedeId: string;
  estado: EstadoFactura;
  version: number;
  origen: 'CUENTA' | 'VENTA_MOSTRADOR';
  total: string;
}

/** Un cargo de la factura, bloqueado para devolverlo a la cuenta o descartarlo. */
export interface CargoDeFactura {
  cargoId: string;
  tutorId: string | null;
}

export interface NuevaNotaCredito {
  clinicaId: string;
  sedeId: string;
  numero: string;
  resolucionId: string;
  consecutivo: number;
  facturaId: string;
  motivo: MotivoAnulacion;
  observacion: string;
  total: string;
  cargosLiberados: boolean;
  emitidaPor: string;
}

export interface NotaCreditoDeFactura {
  notaCreditoId: string;
  numero: string;
  facturaReemplazoId: string | null;
}

export interface FacturaReemplazada {
  facturaId: string;
  numero: string;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/**
 * Valida el cuerpo de la anulación. Todo dato inválido da 400 `DATOS_INVALIDOS` con su campo; los
 * datos que faltan del adquiriente a refacturar dan 409 `DATOS_ADQUIRIENTE_INCOMPLETOS`, como en
 * M3-010, solo cuando lo demás está bien.
 */
export function leerSolicitudAnulacion(entrada: unknown): SolicitudAnulacion {
  const crudo = esObjeto(entrada) ? entrada : {};
  const problemas: DetalleError[] = [];

  const motivo = MOTIVOS_ANULACION.find((m) => m === crudo.motivo);
  if (motivo === undefined) {
    problemas.push({ campo: 'motivo', problema: 'Seleccione el motivo de la anulación.' });
  }

  let observacion = '';
  if (typeof crudo.observacion === 'string') observacion = crudo.observacion.trim();
  const largo = [...observacion].length;
  if (largo < OBSERVACION_MINIMA || largo > OBSERVACION_MAXIMA) {
    problemas.push({
      campo: 'observacion',
      problema: `Ingrese la observación, de ${OBSERVACION_MINIMA} a ${OBSERVACION_MAXIMA} caracteres.`,
    });
  }

  let liberarCargos = true;
  if (crudo.liberarCargos !== undefined) {
    if (typeof crudo.liberarCargos === 'boolean') liberarCargos = crudo.liberarCargos;
    else problemas.push({ campo: 'liberarCargos', problema: 'Debe ser verdadero o falso.' });
  }

  const version = crudo.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    problemas.push({
      campo: 'version',
      problema: 'Ingrese la versión de la factura, un entero desde 1.',
    });
  }

  let refacturar: SolicitudAdquiriente | undefined;
  let incompleto: DatosAdquirienteIncompletosError | undefined;
  if (crudo.refacturar !== undefined) {
    if (!esObjeto(crudo.refacturar)) {
      problemas.push({ campo: 'refacturar', problema: 'Ingrese los datos de la factura nueva.' });
    } else {
      try {
        refacturar = leerSolicitudAdquiriente(crudo.refacturar.adquiriente);
      } catch (error) {
        if (error instanceof DatosInvalidosError) {
          problemas.push(
            ...(error.detalles ?? []).map((d) => ({ ...d, campo: 'refacturar.' + d.campo })),
          );
        } else if (error instanceof DatosAdquirienteIncompletosError) incompleto = error;
        else throw error;
      }
      if (crudo.liberarCargos === false) {
        problemas.push({
          campo: 'liberarCargos',
          problema: 'Para refacturar se liberan los cargos.',
        });
      }
    }
  }

  if (problemas.length > 0) throw new DatosInvalidosError(problemas);
  if (incompleto) throw incompleto;
  return {
    motivo: motivo!,
    observacion,
    liberarCargos,
    ...(refacturar ? { refacturar } : {}),
    version: version as number,
  };
}

export class NotaCredito {
  /**
   * FR-003: una venta de mostrador nunca libera sus cargos (se corrige con una venta nueva), aunque
   * se pida liberarlos.
   */
  static liberaCargos(factura: Pick<FacturaParaAnular, 'origen'>, liberarCargos: boolean): boolean {
    return liberarCargos && factura.origen !== 'VENTA_MOSTRADOR';
  }

  /** La factura debe seguir emitida y ser la misma que vio quien la anula. */
  static exigirAnulable(factura: Pick<FacturaParaAnular, 'estado' | 'version'>, version: number) {
    if (factura.estado === 'ANULADA') throw new FacturaAnuladaError();
    if (factura.version !== version) throw new VersionEnConflictoError();
  }

  /** FR-004: las ventas de mostrador no se refacturan. */
  static exigirRefacturable(factura: Pick<FacturaParaAnular, 'origen'>) {
    if (factura.origen === 'VENTA_MOSTRADOR') {
      throw new DatosInvalidosError([
        { campo: 'refacturar', problema: 'Una venta de mostrador no se refactura.' },
      ]);
    }
  }

  /** La anulación es total: la nota crédito lleva el total de la factura (las parciales son de la fase 2). */
  static emitir(datos: {
    clinicaId: string;
    sedeId: string;
    numero: string;
    resolucionId: string;
    consecutivo: number;
    factura: FacturaParaAnular;
    solicitud: Pick<SolicitudAnulacion, 'motivo' | 'observacion' | 'liberarCargos'>;
    emitidaPor: string;
  }): NuevaNotaCredito {
    const { factura, solicitud } = datos;
    return {
      clinicaId: datos.clinicaId,
      sedeId: datos.sedeId,
      numero: datos.numero,
      resolucionId: datos.resolucionId,
      consecutivo: datos.consecutivo,
      facturaId: factura.facturaId,
      motivo: solicitud.motivo,
      observacion: solicitud.observacion,
      total: factura.total,
      cargosLiberados: NotaCredito.liberaCargos(factura, solicitud.liberarCargos),
      emitidaPor: datos.emitidaPor,
    };
  }
}
