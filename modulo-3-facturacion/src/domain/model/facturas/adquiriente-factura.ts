// Feature M3-010
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { DatosAdquirienteIncompletosError } from '../../errors/datos-adquiriente-incompletos.error';
import type { DatosAdquiriente } from './datos-adquiriente';
import { TIPOS_ADQUIRIENTE, type AdquirienteFactura, type TipoAdquiriente } from './factura';

export const TIPOS_DOCUMENTO_ADQUIRIENTE = ['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'] as const;

const LIMITES = { numeroDocumento: 30, nombre: 200, direccion: 200, ciudad: 100, email: 254 };
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Lo que pide el cajero. Con `OTRO`, los datos ya vienen recortados y completos. */
export interface SolicitudAdquiriente {
  tipo: TipoAdquiriente;
  tipoDocumento?: string;
  numeroDocumento?: string;
  nombre?: string;
  email?: string;
  direccion?: string;
  ciudad?: string;
}

export const CONSUMIDOR_FINAL: AdquirienteFactura = {
  tipo: 'CONSUMIDOR_FINAL',
  tutorId: null,
  nombre: 'Consumidor final',
  tipoDocumento: 'CC',
  numeroDocumento: '222222222222',
  email: null,
  direccion: null,
  ciudad: null,
};

function detalle(campo: string, problema: string): DetalleError {
  return { campo: `adquiriente.${campo}`, problema };
}

/**
 * Valida el objeto `adquiriente` de la petición. Sin objeto, es el tutor. Con `TUTOR` o
 * `CONSUMIDOR_FINAL` se ignoran los demás campos. Con `OTRO`, un tipo o un formato inválido da
 * 400 `DATOS_INVALIDOS`; si faltan el tipo de documento, el número o el nombre, da 409
 * `DATOS_ADQUIRIENTE_INCOMPLETOS`.
 */
export function leerSolicitudAdquiriente(valor: unknown): SolicitudAdquiriente {
  if (valor === undefined || valor === null) return { tipo: 'TUTOR' };
  if (typeof valor !== 'object' || Array.isArray(valor)) {
    throw new DatosInvalidosError([
      { campo: 'adquiriente', problema: 'Ingrese los datos del adquiriente.' },
    ]);
  }
  const crudo = valor as Record<string, unknown>;
  const tipo = TIPOS_ADQUIRIENTE.find((t) => t === crudo.tipo);
  if (tipo === undefined) {
    throw new DatosInvalidosError([detalle('tipo', 'Seleccione Tutor, Consumidor final u Otro.')]);
  }
  if (tipo !== 'OTRO') return { tipo };

  const problemas: DetalleError[] = [];
  const texto = (campo: keyof typeof LIMITES | 'tipoDocumento'): string | undefined => {
    const bruto = crudo[campo];
    if (bruto === undefined || bruto === null) return undefined;
    if (typeof bruto !== 'string') {
      problemas.push(detalle(campo, 'Debe ser un texto.'));
      return undefined;
    }
    const recortado = bruto.trim();
    if (recortado === '') return undefined;
    const limite = campo === 'tipoDocumento' ? undefined : LIMITES[campo];
    if (limite !== undefined && [...recortado].length > limite) {
      problemas.push(detalle(campo, `Admite hasta ${limite} caracteres.`));
    }
    return recortado;
  };
  const tipoDocumento = texto('tipoDocumento');
  const numeroDocumento = texto('numeroDocumento');
  const nombre = texto('nombre');
  const email = texto('email');
  const direccion = texto('direccion');
  const ciudad = texto('ciudad');
  if (
    tipoDocumento !== undefined &&
    !(TIPOS_DOCUMENTO_ADQUIRIENTE as readonly string[]).includes(tipoDocumento)
  ) {
    problemas.push(detalle('tipoDocumento', 'Seleccione CC, CE, NIT, PASAPORTE o PPT.'));
  }
  if (email !== undefined && !CORREO.test(email)) {
    problemas.push(detalle('email', 'Ingrese un correo electrónico válido.'));
  }
  if (problemas.length > 0) throw new DatosInvalidosError(problemas);
  if (tipoDocumento === undefined || numeroDocumento === undefined || nombre === undefined) {
    throw new DatosAdquirienteIncompletosError();
  }
  return { tipo, tipoDocumento, numeroDocumento, nombre, email, direccion, ciudad };
}

const textoONulo = (valor: string | null | undefined): string | null =>
  valor && valor.trim() !== '' ? valor : null;

/** FR-004: el tutor con los datos vigentes de M1. */
export function adquirienteDeTutor(tutor: DatosAdquiriente): AdquirienteFactura {
  return {
    tipo: 'TUTOR',
    tutorId: tutor.tutorId,
    nombre: tutor.nombre,
    tipoDocumento: tutor.tipoDocumento,
    numeroDocumento: tutor.numeroDocumento,
    email: textoONulo(tutor.email),
    direccion: textoONulo(tutor.direccion),
    ciudad: textoONulo(tutor.ciudad),
  };
}

/** FR-004: otra persona o empresa, con los datos que escribió el cajero. */
export function adquirienteOtro(solicitud: SolicitudAdquiriente): AdquirienteFactura {
  const { tipoDocumento, numeroDocumento, nombre } = solicitud;
  if (!tipoDocumento || !numeroDocumento || !nombre) throw new DatosAdquirienteIncompletosError();
  return {
    tipo: 'OTRO',
    tutorId: null,
    nombre,
    tipoDocumento,
    numeroDocumento,
    email: textoONulo(solicitud.email),
    direccion: textoONulo(solicitud.direccion),
    ciudad: textoONulo(solicitud.ciudad),
  };
}

/** Con facturación electrónica, el tutor y otro adquiriente necesitan correo para recibirla. */
export function exigirCorreoSiEsElectronica(
  adquiriente: AdquirienteFactura,
  facturacionElectronicaActiva: boolean,
): void {
  if (
    facturacionElectronicaActiva &&
    adquiriente.tipo !== 'CONSUMIDOR_FINAL' &&
    adquiriente.email === null
  ) {
    throw new DatosAdquirienteIncompletosError();
  }
}
