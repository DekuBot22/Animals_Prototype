// Feature M2-002
import type { OcupacionJaulasPort } from '../../../../../domain/ports/out/hospitalizacion/ocupacion-jaulas.port';

/** M2-012 registra el adaptador basado en tramos de hospitalización. */
export class OcupacionJaulasLibre implements OcupacionJaulasPort {
  async listarOcupadas(): Promise<ReadonlySet<string>> {
    return new Set();
  }
}
