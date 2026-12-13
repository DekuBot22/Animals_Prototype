// Feature M2-017
export const MAX_INTENTOS_RECORDATORIO = 4;
const CODIGOS_SMTP = new Set([
  'EAUTH',
  'ECONNECTION',
  'EDNS',
  'EENVELOPE',
  'EMESSAGE',
  'ESOCKET',
  'ETIMEDOUT',
  'ETLS',
]);

type ResultadoEnvio =
  | { estado: 'PENDIENTE' | 'FALLIDO'; destino: string; ultimoError: string; enviadoEn: null }
  | { estado: 'ENVIADO'; destino: string; ultimoError: null; enviadoEn: Date }
  | { estado: 'SIN_CANAL'; destino: null; ultimoError: null; enviadoEn: null };

export type ActualizacionEnvioRecordatorio = ResultadoEnvio & { intentos: number };

export class EnvioRecordatorio {
  constructor(private readonly intentos: number) {
    if (!Number.isInteger(intentos) || intentos < 0 || intentos >= MAX_INTENTOS_RECORDATORIO) {
      throw new RangeError('El envío pendiente tiene un número de intentos inválido.');
    }
  }

  sinCanal(): ActualizacionEnvioRecordatorio {
    return {
      estado: 'SIN_CANAL',
      intentos: this.intentos,
      destino: null,
      ultimoError: null,
      enviadoEn: null,
    };
  }

  enviar(destino: string, enviadoEn: Date): ActualizacionEnvioRecordatorio {
    return { estado: 'ENVIADO', intentos: this.intentos, destino, ultimoError: null, enviadoEn };
  }

  fallar(destino: string, error: unknown): ActualizacionEnvioRecordatorio {
    const intentos = this.intentos + 1;
    return {
      estado: intentos === MAX_INTENTOS_RECORDATORIO ? 'FALLIDO' : 'PENDIENTE',
      intentos,
      destino,
      ultimoError: diagnosticoSeguro(error).slice(0, 500),
      enviadoEn: null,
    };
  }
}

function diagnosticoSeguro(error: unknown): string {
  const detalles: string[] = [];
  if (typeof error === 'object' && error !== null) {
    if ('code' in error && typeof error.code === 'string' && CODIGOS_SMTP.has(error.code)) {
      detalles.push(error.code);
    }
    if (
      'responseCode' in error &&
      typeof error.responseCode === 'number' &&
      Number.isInteger(error.responseCode) &&
      error.responseCode >= 400 &&
      error.responseCode <= 599
    ) {
      detalles.push(`SMTP ${error.responseCode}`);
    }
  }
  return detalles.length
    ? `Falló el envío de correo (${detalles.join(', ')}).`
    : 'Falló el envío de correo.';
}
