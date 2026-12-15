// Feature M3-001
import { NitInvalidoError } from '../../errors/nit-invalido.error';

const PESOS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];

export class Nit {
  constructor(
    readonly numero: string,
    readonly digitoVerificacion: string,
  ) {
    if (
      typeof numero !== 'string' ||
      !/^[1-9]\d{0,14}$/.test(numero) ||
      typeof digitoVerificacion !== 'string' ||
      !/^\d$/.test(digitoVerificacion)
    )
      throw new NitInvalidoError();

    const suma = [...numero]
      .reverse()
      .reduce((total, digito, indice) => total + Number(digito) * PESOS[indice], 0);
    const residuo = suma % 11;
    const esperado = residuo < 2 ? residuo : 11 - residuo;
    if (digitoVerificacion !== String(esperado)) throw new NitInvalidoError();
  }
}
