// Feature M0-001
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { GeneradorSecretosPort } from '../../../../domain/ports/out/identidad/generador-secretos.port';

export class GeneradorSecretosCrypto implements GeneradorSecretosPort {
  nuevoId(): string {
    return randomUUID();
  }

  nuevoCodigo(): string {
    return randomBytes(32).toString('base64url');
  }

  hashear(codigo: string): string {
    return createHash('sha256').update(codigo, 'utf8').digest('hex');
  }
}
