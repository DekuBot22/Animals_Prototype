// Feature M0-001
import type { RelojPort } from '../../../../domain/ports/out/identidad/reloj.port';

export class RelojSistema implements RelojPort {
  ahora(): Date {
    return new Date();
  }
}
