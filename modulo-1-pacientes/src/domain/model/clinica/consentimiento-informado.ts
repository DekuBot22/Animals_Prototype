// Feature M1-012
// Consentimiento informado (entidad «Consentimiento informado»): el texto que se aceptó, quién firmó
// y la firma, ligado a una atención en borrador. Firma el tutor o la persona que él autorice en el
// momento (`firmante.tipo` TUTOR | AUTORIZADO) con su nombre y su documento y, si es autorizada, su
// relación con el tutor (texto libre, opcional). Inmutable de origen (FR-003): la clase no tiene
// ningún método que cambie algo, y el acceso a datos solo crea y lee; un error se corrige firmando
// otro. El texto y la firma se guardan tal cual se aceptaron (NFR-001): el texto no se recorta ni se
// normaliza, la firma son los mismos bytes del PNG.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { DocumentoIdentidad } from '../registro/documento-identidad';
import { PATRON_UUID } from '../shared/sobre-evento';
import { validarFirmaPng } from './firma-png';

export const TIPOS_DE_CONSENTIMIENTO = ['CIRUGIA', 'ANESTESIA', 'EUTANASIA', 'OTRO'] as const;
export type TipoDeConsentimiento = (typeof TIPOS_DE_CONSENTIMIENTO)[number];
export const TIPOS_DE_FIRMANTE = ['TUTOR', 'AUTORIZADO'] as const;
export type TipoDeFirmante = (typeof TIPOS_DE_FIRMANTE)[number];

export const LARGO_MAXIMO_TEXTO_CONSENTIMIENTO = 10000;
export const LARGO_MAXIMO_NOMBRE_FIRMANTE = 200;
export const LARGO_MAXIMO_RELACION_CON_TUTOR = 100;

/** El firmante tal como se guarda. */
export interface Firmante {
  tipo: TipoDeFirmante;
  nombre: string;
  tipoDocumento: string;
  numeroDocumento: string;
  /** Solo si firma una persona autorizada; texto libre. */
  relacionConTutor: string | null;
}

/** El cuerpo de `POST /api/atenciones/{atencionId}/consentimientos`, sin validar. */
export interface DatosDeConsentimientoPedido {
  tipo?: unknown;
  servicioLineaId?: unknown;
  texto?: unknown;
  firmante?: unknown;
  firmaPng?: unknown;
}

export interface ConsentimientoValido {
  tipo: TipoDeConsentimiento;
  servicioLineaId: string | null;
  /** Tal como se aceptó. */
  texto: string;
  firmante: Firmante;
  firmaPng: Uint8Array;
}

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * FR-001: tipo, texto, firmante y firma. Los problemas de datos (tipo, texto, firmante, línea) llegan
 * juntos en un `DATOS_INVALIDOS`; después se comprueba la firma (`FIRMA_INVALIDA`, 400) y el formato
 * del documento (`DOCUMENTO_INVALIDO`).
 */
export function validarConsentimiento(pedido: DatosDeConsentimientoPedido): ConsentimientoValido {
  const detalles: DetalleError[] = [];

  if (
    typeof pedido.tipo !== 'string' ||
    !(TIPOS_DE_CONSENTIMIENTO as readonly string[]).includes(pedido.tipo)
  ) {
    detalles.push({
      campo: 'tipo',
      problema: `Debe ser uno de: ${TIPOS_DE_CONSENTIMIENTO.join(', ')}`,
    });
  }

  let servicioLineaId: string | null = null;
  if (pedido.servicioLineaId !== undefined && pedido.servicioLineaId !== null) {
    if (typeof pedido.servicioLineaId !== 'string' || !PATRON_UUID.test(pedido.servicioLineaId)) {
      detalles.push({ campo: 'servicioLineaId', problema: 'Debe ser un identificador válido' });
    } else {
      servicioLineaId = pedido.servicioLineaId;
    }
  }

  if (typeof pedido.texto !== 'string' || pedido.texto.trim() === '') {
    detalles.push({ campo: 'texto', problema: 'El texto del consentimiento es obligatorio' });
  } else if (pedido.texto.length > LARGO_MAXIMO_TEXTO_CONSENTIMIENTO) {
    detalles.push({
      campo: 'texto',
      problema: `Debe tener máximo ${LARGO_MAXIMO_TEXTO_CONSENTIMIENTO} caracteres`,
    });
  }

  const firmante = validarFirmante(pedido.firmante, detalles);
  if (detalles.length > 0) throw new DatosInvalidosError(detalles);

  const firmaPng = validarFirmaPng(pedido.firmaPng);
  const documento = DocumentoIdentidad.de(firmante!.tipoDocumento, firmante!.numeroDocumento);
  return {
    tipo: pedido.tipo as TipoDeConsentimiento,
    servicioLineaId,
    texto: pedido.texto as string,
    firmante: { ...firmante!, tipoDocumento: documento.tipo, numeroDocumento: documento.numero },
    firmaPng,
  };
}

function validarFirmante(valor: unknown, detalles: DetalleError[]): Firmante | null {
  if (!esObjeto(valor)) {
    detalles.push({ campo: 'firmante', problema: 'Debe indicar quién firma' });
    return null;
  }
  const antes = detalles.length;
  if (
    typeof valor.tipo !== 'string' ||
    !(TIPOS_DE_FIRMANTE as readonly string[]).includes(valor.tipo)
  ) {
    detalles.push({
      campo: 'firmante.tipo',
      problema: `Debe ser uno de: ${TIPOS_DE_FIRMANTE.join(', ')}`,
    });
  }
  const nombre = typeof valor.nombre === 'string' ? valor.nombre.trim() : '';
  if (nombre === '') {
    detalles.push({ campo: 'firmante.nombre', problema: 'El nombre del firmante es obligatorio' });
  } else if (nombre.length > LARGO_MAXIMO_NOMBRE_FIRMANTE) {
    detalles.push({
      campo: 'firmante.nombre',
      problema: `Debe tener máximo ${LARGO_MAXIMO_NOMBRE_FIRMANTE} caracteres`,
    });
  }
  for (const d of DocumentoIdentidad.problemasDeCompletitud(
    valor.tipoDocumento,
    valor.numeroDocumento,
  )) {
    detalles.push({ campo: `firmante.${d.campo}`, problema: d.problema });
  }

  let relacion: string | null = null;
  const pedida = valor.relacionConTutor;
  if (pedida !== undefined && pedida !== null) {
    if (typeof pedida !== 'string') {
      detalles.push({ campo: 'firmante.relacionConTutor', problema: 'Debe ser un texto' });
    } else if (pedida.trim() !== '') {
      if (valor.tipo === 'TUTOR') {
        detalles.push({
          campo: 'firmante.relacionConTutor',
          problema: 'Solo aplica cuando firma una persona autorizada',
        });
      } else if (pedida.trim().length > LARGO_MAXIMO_RELACION_CON_TUTOR) {
        detalles.push({
          campo: 'firmante.relacionConTutor',
          problema: `Debe tener máximo ${LARGO_MAXIMO_RELACION_CON_TUTOR} caracteres`,
        });
      } else {
        relacion = pedida.trim();
      }
    }
  }
  if (detalles.length > antes) return null;
  return {
    tipo: valor.tipo as TipoDeFirmante,
    nombre,
    tipoDocumento: valor.tipoDocumento as string,
    numeroDocumento: valor.numeroDocumento as string,
    relacionConTutor: relacion,
  };
}

export interface DatosConsentimientoInformado extends ConsentimientoValido {
  id: string;
  clinicaId: string;
  atencionId: string;
  firmadoEn: Date;
  registradoPor: string;
}

export class ConsentimientoInformado {
  readonly id: string;
  readonly clinicaId: string;
  readonly atencionId: string;
  readonly servicioLineaId: string | null;
  readonly tipo: TipoDeConsentimiento;
  readonly texto: string;
  readonly firmante: Readonly<Firmante>;
  readonly firmaPng: Uint8Array;
  readonly firmadoEn: Date;
  readonly registradoPor: string;

  constructor(datos: DatosConsentimientoInformado) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.atencionId = datos.atencionId;
    this.servicioLineaId = datos.servicioLineaId;
    this.tipo = datos.tipo;
    this.texto = datos.texto;
    this.firmante = Object.freeze({ ...datos.firmante });
    this.firmaPng = datos.firmaPng;
    this.firmadoEn = datos.firmadoEn;
    this.registradoPor = datos.registradoPor;
  }
}

/** El consentimiento sin la imagen de la firma: lo que ve la lista de la atención (la imagen pesa y no hace falta). */
export type ResumenDeConsentimiento = Omit<ConsentimientoInformado, 'firmaPng'>;

export function resumenDe(c: ConsentimientoInformado): ResumenDeConsentimiento {
  return {
    id: c.id,
    clinicaId: c.clinicaId,
    atencionId: c.atencionId,
    servicioLineaId: c.servicioLineaId,
    tipo: c.tipo,
    texto: c.texto,
    firmante: c.firmante,
    firmadoEn: c.firmadoEn,
    registradoPor: c.registradoPor,
  };
}
