// Feature M3-005
import { liquidarAlta, type AltaParaCobro } from '../../../domain/model/cargos/estancia-liquidada';
import type { LiquidarEstanciaHospitalariaUseCase } from '../../../domain/ports/in/cargos/liquidar-estancia-hospitalaria.use-case';
import type {
  CargosEstanciaPort,
  EstanciaRepositoryPort,
} from '../../../domain/ports/out/cargos/estancia.repository.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';

export class LiquidarEstanciaHospitalariaService implements LiquidarEstanciaHospitalariaUseCase {
  constructor(
    private readonly estancias: EstanciaRepositoryPort,
    private readonly cargos: CargosEstanciaPort,
  ) {}

  async liquidar(alta: AltaParaCobro, tx: ContextoTransaccion): Promise<void> {
    const { estancia, cargos } = liquidarAlta(alta);
    // Solo quien inserta la estancia puede tomar las claves de sus tramos.
    if (await this.estancias.insertar(estancia, tx)) await this.cargos.insertar(cargos, tx);
  }
}
