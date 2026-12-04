// Feature M1-010
// Feature M1-015
// Doble en memoria del acceso a datos de las vacunas aplicadas. Reproduce lo que hace la base: el
// índice único `(clinica_id, insumo_linea_id)` y el rollback de la transacción (`guardar`).
import type { VacunaAplicada } from '../../src/domain/model/clinica/vacuna-aplicada';
import type { VacunaAplicadaRepositoryPort } from '../../src/domain/ports/out/clinica/vacuna-aplicada.repository.port';

export class AlmacenVacunas {
  vacunas: VacunaAplicada[] = [];
  /** Para probar la atomicidad: falla al guardar la vacuna aplicada (después de congelar los precios). */
  falloAlAgregar: Error | null = null;

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén. */
  guardar(): () => void {
    const vacunas = [...this.vacunas];
    return () => {
      this.vacunas = vacunas;
    };
  }
}

export class VacunasAplicadasMemoria implements VacunaAplicadaRepositoryPort {
  constructor(private readonly almacen: AlmacenVacunas) {}

  async agregar(vacuna: VacunaAplicada): Promise<void> {
    if (this.almacen.falloAlAgregar) throw this.almacen.falloAlAgregar;
    const repetida = this.almacen.vacunas.some(
      (v) => v.clinicaId === vacuna.clinicaId && v.insumoLineaId === vacuna.insumoLineaId,
    );
    if (repetida) throw new Error('Índice único uq_vacuna_aplicada_clinica_insumo_linea violado');
    this.almacen.vacunas.push(vacuna);
  }

  async listarPorAtencion(clinicaId: string, atencionId: string): Promise<VacunaAplicada[]> {
    return this.almacen.vacunas.filter(
      (v) => v.clinicaId === clinicaId && v.atencionId === atencionId,
    );
  }

  async listarPorMascota(clinicaId: string, mascotaId: string): Promise<VacunaAplicada[]> {
    return this.almacen.vacunas
      .filter((v) => v.clinicaId === clinicaId && v.mascotaId === mascotaId)
      .sort((a, b) => a.aplicadaEn.getTime() - b.aplicadaEn.getTime() || a.id.localeCompare(b.id));
  }
}
