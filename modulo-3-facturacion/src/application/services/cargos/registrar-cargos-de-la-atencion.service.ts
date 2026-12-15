// Feature M3-004
import { cargosDeAtencion, type AtencionParaCobro } from '../../../domain/model/cargos/cargo';
import type { Recargo } from '../../../domain/model/configuracion/calculadora-recargo';
import type { CategoriaServicio } from '../../../domain/model/configuracion/regla-recargo';
import type { RegistrarCargosDeLaAtencionUseCase } from '../../../domain/ports/in/cargos/registrar-cargos-de-la-atencion.use-case';
import type { CargoRepositoryPort } from '../../../domain/ports/out/cargos/cargo.repository.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';
import type { RecargosService } from '../configuracion/recargos.service';

export class RegistrarCargosDeLaAtencionService implements RegistrarCargosDeLaAtencionUseCase {
  constructor(
    private readonly cargos: CargoRepositoryPort,
    private readonly recargos: Pick<RecargosService, 'recargo'>,
  ) {}

  async registrar(atencion: AtencionParaCobro, tx: ContextoTransaccion): Promise<void> {
    const porCategoria = new Map<CategoriaServicio, Recargo | null>();
    for (const { categoriaServicio } of atencion.servicios) {
      if (porCategoria.has(categoriaServicio)) continue;
      const recargo = await this.recargos.recargo(
        atencion.clinicaId,
        categoriaServicio,
        atencion.iniciadaEn,
        atencion.zonaHoraria,
        tx,
      );
      porCategoria.set(categoriaServicio, recargo);
    }
    const filas = cargosDeAtencion(atencion, porCategoria);
    // Los reenvíos concurrentes deben tomar las claves únicas en el mismo orden.
    filas.sort((a, b) => a.origenLinea.localeCompare(b.origenLinea));
    await this.cargos.insertar(filas, tx);
  }
}
