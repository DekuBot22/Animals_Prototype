// Feature M2-014
import { randomUUID } from 'node:crypto';
import type { Tramo } from '../../src/domain/model/hospitalizacion/tramo';
import { crearPagina } from '../../src/domain/model/shared/paginacion';
import type {
  ConsultaHospitalizacionRepositoryPort,
  DetalleHospitalizacion,
} from '../../src/domain/ports/out/hospitalizacion/consulta-hospitalizacion.repository.port';
import type { OcupacionJaulasPort } from '../../src/domain/ports/out/hospitalizacion/ocupacion-jaulas.port';
import type { TramoHospitalizacionRepositoryPort } from '../../src/domain/ports/out/hospitalizacion/tramo-hospitalizacion.repository.port';
import type {
  EstanciaEnSede,
  TrasladoRepositoryPort,
} from '../../src/domain/ports/out/hospitalizacion/traslado.repository.port';
import { ESTANCIA_TABLERO } from './tablero-hospitalizacion';
import { CLINICA_A } from './tokens';

export class TrasladosEnMemoria implements TrasladoRepositoryPort, OcupacionJaulasPort {
  estancia = { ...ESTANCIA_TABLERO, clinicaId: CLINICA_A, infeccioso: false };
  readonly tramos = new Map<string, Tramo>();

  sembrar(tramoId: string, tramo: Tramo) {
    this.estancia = { ...ESTANCIA_TABLERO, clinicaId: CLINICA_A, infeccioso: false };
    this.tramos.clear();
    this.tramos.set(tramoId, tramo);
  }

  private buscar(estancia: EstanciaEnSede) {
    return this.estancia.clinicaId === estancia.clinicaId &&
      this.estancia.sedeId === estancia.sedeId &&
      this.estancia.hospitalizacionId === estancia.hospitalizacionId
      ? this.estancia
      : null;
  }

  async buscarEstancia(estancia: EstanciaEnSede) {
    return this.buscar(estancia);
  }

  async bloquear(estancia: EstanciaEnSede) {
    return this.buscar(estancia);
  }

  async leerTramoAbierto({ clinicaId, hospitalizacionId }: EstanciaEnSede) {
    for (const [id, tramo] of this.tramos) {
      if (
        tramo.clinicaId === clinicaId &&
        tramo.hospitalizacionId === hospitalizacionId &&
        tramo.hasta === null
      ) {
        return { id, jaulaId: tramo.jaulaId, desde: tramo.desde };
      }
    }
    return null;
  }

  async cerrarTramo(clinicaId: string, tramoId: string, hasta: Date) {
    const tramo = this.tramos.get(tramoId);
    if (!tramo || tramo.clinicaId !== clinicaId) throw new Error('Tramo ausente');
    this.tramos.set(tramoId, { ...tramo, hasta });
  }

  async actualizarEstancia(estancia: EstanciaEnSede, cambio: { infeccioso: boolean }) {
    const actual = this.buscar(estancia);
    if (!actual) throw new Error('Estancia ausente');
    this.estancia = { ...actual, infeccioso: cambio.infeccioso, version: actual.version + 1 };
    return this.estancia.version;
  }

  readonly escritura: TramoHospitalizacionRepositoryPort = {
    insertar: async (tramo) => {
      const id = randomUUID();
      this.tramos.set(id, tramo);
      return id;
    },
  };

  async listarOcupadas(clinicaId: string, _sedeId: string, jaulaIds: readonly string[]) {
    return new Set(
      [...this.tramos.values()]
        .filter(
          (tramo) =>
            tramo.clinicaId === clinicaId &&
            tramo.hasta === null &&
            jaulaIds.includes(tramo.jaulaId),
        )
        .map((tramo) => tramo.jaulaId),
    );
  }

  readonly consultas: ConsultaHospitalizacionRepositoryPort = {
    tablero: async () => [],
    historial: async (_clinicaId, filtros) => crearPagina([], 0, filtros),
    detalle: async (clinicaId, hospitalizacionId): Promise<DetalleHospitalizacion | null> => {
      if (
        clinicaId !== this.estancia.clinicaId ||
        hospitalizacionId !== this.estancia.hospitalizacionId
      )
        return null;
      return {
        ...this.estancia,
        tramos: [...this.tramos]
          .filter(
            ([, tramo]) =>
              tramo.clinicaId === clinicaId && tramo.hospitalizacionId === hospitalizacionId,
          )
          .map(([tramoId, tramo]) => ({
            ...tramo,
            tramoId,
            motivoTraslado: tramo.motivoTraslado ?? null,
          })),
      };
    },
  };
}
