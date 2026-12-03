// Feature M1-009
import type { RelojPort } from '../../../../domain/ports/out/reloj.port';

/** La hora real del servidor. Las pruebas la sustituyen por una hora fija. */
export class RelojSistema implements RelojPort {
  ahora(): Date {
    return new Date();
  }
}
