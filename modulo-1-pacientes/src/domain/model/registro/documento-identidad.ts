// Feature M1-003
// Documento de identidad del tutor (FR-002): tipo + número, con el formato que exige cada tipo.
// CC: 5 a 10 dígitos; NIT: 9 o 10 dígitos; CE, PASAPORTE y PPT: 4 a 20 letras o dígitos (se guardan
// en mayúsculas para que la unicidad no dependa de cómo se escribió). Inmutable.
import { DatosInvalidosError } from '../../errors/error-dominio';
import { DocumentoInvalidoError } from '../../errors/documento-invalido.error';

export const TIPOS_DE_DOCUMENTO = ['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'] as const;
export type TipoDeDocumento = (typeof TIPOS_DE_DOCUMENTO)[number];

const REGLAS: Record<TipoDeDocumento, { patron: RegExp; descripcion: string }> = {
  CC: { patron: /^\d{5,10}$/, descripcion: 'La cédula de ciudadanía lleva de 5 a 10 dígitos' },
  NIT: { patron: /^\d{9,10}$/, descripcion: 'El NIT lleva 9 o 10 dígitos' },
  CE: { patron: /^[A-Z0-9]{4,20}$/, descripcion: 'Debe tener de 4 a 20 letras o dígitos' },
  PASAPORTE: { patron: /^[A-Z0-9]{4,20}$/, descripcion: 'Debe tener de 4 a 20 letras o dígitos' },
  PPT: { patron: /^[A-Z0-9]{4,20}$/, descripcion: 'Debe tener de 4 a 20 letras o dígitos' },
};

export function esTipoDeDocumento(valor: unknown): valor is TipoDeDocumento {
  return typeof valor === 'string' && (TIPOS_DE_DOCUMENTO as readonly string[]).includes(valor);
}

export class DocumentoIdentidad {
  private constructor(
    readonly tipo: TipoDeDocumento,
    readonly numero: string,
  ) {}

  /** `DATOS_INVALIDOS` si falta o no es texto; `DOCUMENTO_INVALIDO` si no cumple el formato del tipo. */
  static de(tipo: unknown, numero: unknown): DocumentoIdentidad {
    DocumentoIdentidad.exigirCompleto(tipo, numero);
    const tipoValido = tipo as TipoDeDocumento;
    const limpio = (numero as string).trim();
    const normalizado = tipoValido === 'CC' || tipoValido === 'NIT' ? limpio : limpio.toUpperCase();
    const regla = REGLAS[tipoValido];
    if (!regla.patron.test(normalizado)) throw new DocumentoInvalidoError(regla.descripcion);
    return new DocumentoIdentidad(tipoValido, normalizado);
  }

  /** Rehidrata un documento ya guardado (viene de la base: no se vuelve a validar). */
  static desdeGuardado(tipo: TipoDeDocumento, numero: string): DocumentoIdentidad {
    return new DocumentoIdentidad(tipo, numero);
  }

  /** Solo las faltas de datos (tipo desconocido, número ausente); el formato lo valida `de`. */
  static exigirCompleto(tipo: unknown, numero: unknown): void {
    const detalles = DocumentoIdentidad.problemasDeCompletitud(tipo, numero);
    if (detalles.length > 0) throw new DatosInvalidosError(detalles);
  }

  static problemasDeCompletitud(tipo: unknown, numero: unknown) {
    const detalles: Array<{ campo: string; problema: string }> = [];
    if (!esTipoDeDocumento(tipo)) {
      detalles.push({
        campo: 'tipoDocumento',
        problema: `Debe ser uno de: ${TIPOS_DE_DOCUMENTO.join(', ')}`,
      });
    }
    if (typeof numero !== 'string' || numero.trim() === '') {
      detalles.push({
        campo: 'numeroDocumento',
        problema: 'El número de documento es obligatorio',
      });
    }
    return detalles;
  }

  igualA(otro: DocumentoIdentidad): boolean {
    return this.tipo === otro.tipo && this.numero === otro.numero;
  }

  /** `******5678`: para mensajes y registros (NFR-001: nunca el documento completo). */
  enmascarado(): string {
    const visibles = this.numero.slice(-4);
    return `${'*'.repeat(Math.max(this.numero.length - 4, 0))}${visibles}`;
  }
}
