// Feature M2-002
// Feature M2-012
import { randomUUID } from 'node:crypto';
import { JaulaDuplicadaError } from '../../src/domain/errors/jaulas.error';
import type {
  CambioTarifa,
  EntradaHistorialTarifa,
} from '../../src/domain/model/hospitalizacion/historial-tarifa';
import { Jaula, type DatosJaula } from '../../src/domain/model/hospitalizacion/jaula';
import type {
  FiltroJaulas,
  JaulaRepositoryPort,
} from '../../src/domain/ports/out/hospitalizacion/jaula.repository.port';
import type { JaulaTarifaHistorialRepositoryPort } from '../../src/domain/ports/out/hospitalizacion/jaula-tarifa-historial.repository.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../src/domain/ports/out/transaccion.port';
import { CLINICA_A, SEDE_1, SEDE_2 } from './tokens';

export const OTRA_CLINICA = '99999999-9999-4999-8999-999999999999';
export const SEDE_INACTIVA = 'a9c6796c-e13e-41ae-ad23-dba95fa0574c';
export const INSTANTE_HISTORIAL = new Date('2026-12-09T02:30:00Z');
export const CAMPOS_JAULA = {
  codigo: 'G-01',
  area: 'GENERAL',
  tamanoMaximo: 'GRANDE',
  tarifaNoche: '80000.00',
  categoriaImpuesto: 'GENERAL',
} satisfies DatosJaula;

const SEDES = [
  { clinicaId: CLINICA_A, sedeId: SEDE_1, activa: true },
  { clinicaId: CLINICA_A, sedeId: SEDE_2, activa: true },
  { clinicaId: CLINICA_A, sedeId: SEDE_INACTIVA, activa: false },
  { clinicaId: OTRA_CLINICA, sedeId: SEDE_1, activa: true },
];

export class JaulasEnMemoria
  implements JaulaRepositoryPort, JaulaTarifaHistorialRepositoryPort, TransaccionPort
{
  private jaulas: Jaula[] = [];
  private historial: EntradaHistorialTarifa[] = [];
  private turno: Promise<unknown> = Promise.resolve();
  private readonly tx: ContextoTransaccion = { __tipo: 'ContextoTransaccion' };
  instanteHistorial = INSTANTE_HISTORIAL;

  limpiar(): void {
    this.jaulas = [];
    this.historial = [];
    this.instanteHistorial = INSTANTE_HISTORIAL;
  }

  async sedeActiva(clinicaId: string, sedeId: string): Promise<boolean> {
    return SEDES.some(
      (sede) => sede.clinicaId === clinicaId && sede.sedeId === sedeId && sede.activa,
    );
  }

  async listar(clinicaId: string, filtro: FiltroJaulas): Promise<Jaula[]> {
    return this.jaulas.filter(
      ({ datos }) =>
        datos.clinicaId === clinicaId &&
        datos.sedeId === filtro.sedeId &&
        (filtro.incluirArchivadas || datos.estado !== 'ARCHIVADA') &&
        (!filtro.area || filtro.area === datos.area),
    );
  }

  async buscar(clinicaId: string, jaulaId: string): Promise<Jaula | null> {
    return (
      this.jaulas.find(({ datos }) => datos.clinicaId === clinicaId && datos.jaulaId === jaulaId) ??
      null
    );
  }

  async bloquear(
    clinicaId: string,
    jaulaId: string,
    tx: ContextoTransaccion,
  ): Promise<Jaula | null> {
    expect(tx).toBe(this.tx);
    return this.buscar(clinicaId, jaulaId);
  }

  async crear(clinicaId: string, sedeId: string, datos: DatosJaula): Promise<Jaula> {
    const jaula = new Jaula({
      ...datos,
      clinicaId,
      sedeId,
      jaulaId: randomUUID(),
      estado: 'ACTIVA',
      version: 1,
    });
    this.verificarCodigo(jaula);
    this.jaulas.push(jaula);
    return jaula;
  }

  async guardar(
    jaula: Jaula,
    version: number,
    _usuarioId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    expect(tx).toBe(this.tx);
    const { clinicaId, jaulaId } = jaula.datos;
    const indice = this.jaulas.findIndex(
      ({ datos }) =>
        datos.clinicaId === clinicaId &&
        datos.jaulaId === jaulaId &&
        datos.version === version &&
        datos.estado !== 'ARCHIVADA',
    );
    if (indice < 0) return false;
    this.verificarCodigo(jaula);
    this.jaulas[indice] = jaula;
    return true;
  }

  async agregar(cambio: CambioTarifa, tx: ContextoTransaccion): Promise<void> {
    expect(tx).toBe(this.tx);
    this.historial.push({
      ...cambio,
      historialId: randomUUID(),
      cambiadoEn: this.instanteHistorial,
    });
  }

  async listarHistorial(clinicaId: string, jaulaId: string): Promise<EntradaHistorialTarifa[]> {
    return this.historial
      .filter((entrada) => entrada.clinicaId === clinicaId && entrada.jaulaId === jaulaId)
      .sort(
        (a, b) =>
          b.cambiadoEn.getTime() - a.cambiadoEn.getTime() ||
          b.historialId.localeCompare(a.historialId),
      );
  }

  ejecutar<T>(trabajo: (tx: ContextoTransaccion) => Promise<T>): Promise<T> {
    const resultado = this.turno.then(async () => {
      const jaulas = [...this.jaulas];
      const historial = [...this.historial];
      try {
        return await trabajo(this.tx);
      } catch (error) {
        this.jaulas = jaulas;
        this.historial = historial;
        throw error;
      }
    });
    this.turno = resultado.catch(() => undefined);
    return resultado;
  }

  private verificarCodigo(jaula: Jaula): void {
    const { codigo, clinicaId, sedeId, jaulaId, estado } = jaula.datos;
    if (estado === 'ARCHIVADA') return;
    if (
      this.jaulas.some(
        ({ datos }) =>
          datos.clinicaId === clinicaId &&
          datos.sedeId === sedeId &&
          datos.codigo === codigo &&
          datos.estado !== 'ARCHIVADA' &&
          datos.jaulaId !== jaulaId,
      )
    ) {
      throw new JaulaDuplicadaError();
    }
  }
}
