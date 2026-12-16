// Feature M3-010
import type { EfectoEmisionDocumento } from '../../../../domain/ports/out/facturas/efecto-emision-documento.port';

/** Adaptador neutro de FR-006: no hace nada. M3-013 registra el de la transmisión electrónica. */
export class EfectoEmisionNeutro implements EfectoEmisionDocumento {
  async ejecutar(): Promise<void> {
    return undefined;
  }
}
