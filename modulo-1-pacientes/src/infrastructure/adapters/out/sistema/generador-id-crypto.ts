// Feature M1-001
import { randomUUID } from 'node:crypto';
import type { GeneradorIdPort } from '../../../../domain/ports/out/generador-id.port';

export class GeneradorIdCrypto implements GeneradorIdPort {
  nuevoId(): string {
    return randomUUID();
  }
}
