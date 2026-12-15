// Feature M3-006
import { cargosDeDispensacion } from '../../../domain/model/cargos/cargo-dispensacion';
import type { DispensacionParaCobro } from '../../../domain/model/cargos/cargo-dispensacion';
import type { RegistrarCargosDeDispensacionUseCase } from '../../../domain/ports/in/cargos/registrar-cargos-de-dispensacion.use-case';
import type { CargoRepositoryPort } from '../../../domain/ports/out/cargos/cargo.repository.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';

export class RegistrarCargosDeDispensacionService implements RegistrarCargosDeDispensacionUseCase {
  constructor(private readonly cargos: CargoRepositoryPort) {}

  async registrar(dispensacion: DispensacionParaCobro, tx: ContextoTransaccion): Promise<void> {
    const filas = cargosDeDispensacion(dispensacion);
    // Los reenvíos concurrentes deben tomar las claves únicas en el mismo orden.
    filas.sort((a, b) => a.origenLinea.localeCompare(b.origenLinea));
    await this.cargos.insertar(filas, tx);
  }
}
