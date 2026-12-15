// Feature M3-001
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { ResolucionInvalidaError } from '../../errors/resolucion-invalida.error';

export const TIPOS_DOCUMENTO = ['FACTURA', 'NOTA_CREDITO'] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

export interface AltaNumeracion {
  tipoDocumento: TipoDocumento;
  prefijo: string;
  numeroResolucion?: string;
  fechaResolucion?: string;
  rangoDesde: number;
  rangoHasta: number;
  vigenteDesde?: string;
  vigenteHasta?: string;
  claveTecnica?: string;
}

export interface Numeracion
  extends Required<
    Pick<AltaNumeracion, 'tipoDocumento' | 'prefijo' | 'rangoDesde' | 'rangoHasta'>
  > {
  resolucionId: string;
  numeroResolucion: string | null;
  fechaResolucion: string | null;
  vigenteDesde: string | null;
  vigenteHasta: string | null;
  activa: boolean;
  ultimoNumero: number;
  tieneClaveTecnica: boolean;
}

export interface NumeroDocumento {
  resolucionId: string;
  prefijo: string;
  numero: number;
}

export function validarNumeracion(datos: AltaNumeracion, hoy: string, electronica: boolean): void {
  const {
    prefijo,
    rangoDesde,
    rangoHasta,
    vigenteDesde,
    vigenteHasta,
    numeroResolucion,
    claveTecnica,
  } = datos;
  const detalles: DetalleError[] = [];
  if (numeroResolucion !== undefined && !/^\d{1,20}$/.test(numeroResolucion)) {
    detalles.push({ campo: 'numeroResolucion', problema: 'Ingrese de 1 a 20 dígitos.' });
  }
  if (
    claveTecnica !== undefined &&
    (claveTecnica.length === 0 ||
      [...claveTecnica].length > 200 ||
      claveTecnica !== claveTecnica.trim())
  ) {
    detalles.push({
      campo: 'claveTecnica',
      problema: 'Ingrese de 1 a 200 caracteres sin espacios al inicio ni al final.',
    });
  }
  if (datos.tipoDocumento === 'FACTURA') {
    if (numeroResolucion === undefined)
      detalles.push({ campo: 'numeroResolucion', problema: 'Ingrese el número de resolución.' });
    if (!datos.fechaResolucion)
      detalles.push({ campo: 'fechaResolucion', problema: 'Ingrese la fecha de resolución.' });
    if (electronica && claveTecnica === undefined) {
      detalles.push({ campo: 'claveTecnica', problema: 'Ingrese la clave técnica.' });
    }
    if (!vigenteDesde)
      detalles.push({ campo: 'vigenteDesde', problema: 'Ingrese el inicio de la vigencia.' });
    if (!vigenteHasta)
      detalles.push({ campo: 'vigenteHasta', problema: 'Ingrese el fin de la vigencia.' });
  }
  if (detalles.length) throw new DatosInvalidosError(detalles);
  if (vigenteDesde !== undefined && vigenteHasta !== undefined && vigenteDesde > vigenteHasta) {
    throw new ResolucionInvalidaError([
      {
        campo: 'vigenteHasta',
        problema: 'El fin de la vigencia debe ser igual o posterior al inicio.',
      },
    ]);
  }
  if (
    !/^[A-Z]{1,4}$/.test(prefijo) ||
    !Number.isSafeInteger(rangoDesde) ||
    !Number.isSafeInteger(rangoHasta) ||
    rangoDesde < 1 ||
    rangoDesde > rangoHasta ||
    (vigenteDesde !== undefined && vigenteDesde > hoy) ||
    (vigenteHasta !== undefined && vigenteHasta < hoy)
  )
    throw new ResolucionInvalidaError();
}

export function disponibleEn(numeracion: Numeracion, fecha: string): boolean {
  return (
    numeracion.activa &&
    (numeracion.vigenteDesde === null || numeracion.vigenteDesde <= fecha) &&
    (numeracion.vigenteHasta === null || fecha <= numeracion.vigenteHasta) &&
    numeracion.ultimoNumero < numeracion.rangoHasta
  );
}
