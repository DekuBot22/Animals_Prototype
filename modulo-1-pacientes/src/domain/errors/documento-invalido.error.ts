// Feature M1-003
import { ErrorDominio } from './error-dominio';

/** El número no tiene el formato que exige su tipo de documento (FR-002). El detalle no repite el número. */
export class DocumentoInvalidoError extends ErrorDominio {
  constructor(regla: string, mensaje: string = 'El número no corresponde al tipo de documento.') {
    super('DOCUMENTO_INVALIDO', 400, mensaje, [{ campo: 'numeroDocumento', problema: regla }]);
  }
}
