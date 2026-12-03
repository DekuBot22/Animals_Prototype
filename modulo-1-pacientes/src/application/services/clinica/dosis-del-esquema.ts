// Feature M1-010
// Las dosis del esquema de vacunación de una especie (M1-001), para validar la dosis de una vacuna
// al agregarla (FR-004) y para nombrarla al finalizar (`dosisNombre` del aviso). Solo lectura.
import type { DosisEsquema } from '../../../domain/model/catalogos/esquema-vacunacion';
import type { EsquemaDosisRepositoryPort } from '../../../domain/ports/out/catalogos/esquema-dosis.repository.port';
import type { EsquemaVacunacionRepositoryPort } from '../../../domain/ports/out/catalogos/esquema-vacunacion.repository.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';

export class DosisDelEsquema {
  constructor(
    private readonly esquemas: EsquemaVacunacionRepositoryPort,
    private readonly dosis: EsquemaDosisRepositoryPort,
  ) {}

  /** Activas e inactivas; una especie sin esquema guardado no tiene dosis. */
  async deLaEspecie(
    clinicaId: string,
    especieId: string,
    tx?: ContextoTransaccion,
  ): Promise<DosisEsquema[]> {
    const esquema = await this.esquemas.buscarPorEspecie(clinicaId, especieId, tx);
    return esquema ? this.dosis.listar(clinicaId, esquema.id, tx) : [];
  }
}
