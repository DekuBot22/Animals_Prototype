// Feature M2-012
import { randomUUID } from 'node:crypto';
import type { Hospitalizacion } from '../../src/domain/model/hospitalizacion/hospitalizacion';
import type { Tramo } from '../../src/domain/model/hospitalizacion/tramo';
import type { HospitalizacionRepositoryPort } from '../../src/domain/ports/out/hospitalizacion/hospitalizacion.repository.port';
import type { OcupacionJaulasPort } from '../../src/domain/ports/out/hospitalizacion/ocupacion-jaulas.port';
import type { TramoHospitalizacionRepositoryPort } from '../../src/domain/ports/out/hospitalizacion/tramo-hospitalizacion.repository.port';

export class HospitalizacionesEnMemoria implements OcupacionJaulasPort {
  readonly estancias = new Map<string, Hospitalizacion>();
  readonly tramosGuardados = new Map<string, Tramo>();

  readonly hospitalizaciones: HospitalizacionRepositoryPort = {
    existeActiva: async (clinicaId, mascotaId) =>
      [...this.estancias.values()].some(
        (h) => h.clinicaId === clinicaId && h.mascotaId === mascotaId && h.estado === 'ACTIVA',
      ),
    insertar: async (hospitalizacion) => {
      const id = randomUUID();
      this.estancias.set(id, hospitalizacion);
      return id;
    },
  };

  readonly tramos: TramoHospitalizacionRepositoryPort = {
    insertar: async (tramo) => {
      const id = randomUUID();
      this.tramosGuardados.set(id, tramo);
      return id;
    },
  };

  limpiar() {
    this.estancias.clear();
    this.tramosGuardados.clear();
  }

  async listarOcupadas(clinicaId: string, sedeId: string, jaulaIds: readonly string[]) {
    const abiertas = [...this.tramosGuardados.values()].filter(
      (tramo) =>
        tramo.clinicaId === clinicaId &&
        tramo.hasta === null &&
        jaulaIds.includes(tramo.jaulaId) &&
        this.estancias.get(tramo.hospitalizacionId)?.sedeId === sedeId,
    );
    return new Set(abiertas.map((tramo) => tramo.jaulaId));
  }
}
