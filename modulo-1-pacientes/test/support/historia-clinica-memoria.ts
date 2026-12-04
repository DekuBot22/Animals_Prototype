// Feature M1-013
// Doble en memoria del acceso a datos de la historia clínica. Lee los almacenes de atenciones, vacunas,
// recetas y consentimientos y reproduce lo que hace la base: filtro por clínica y mascota, solo lo
// definitivo (atenciones FINALIZADAS, recetas EMITIDAS, consentimientos de atenciones FINALIZADAS),
// rango `[desde, hasta)`, orden por fecha y `id` descendentes, límite y total aparte.
import type { Atencion } from '../../src/domain/model/clinica/atencion';
import {
  resumenDe,
  type ResumenDeConsentimiento,
} from '../../src/domain/model/clinica/consentimiento-informado';
import { puntoDePeso, type PuntoDePeso } from '../../src/domain/model/clinica/historia-clinica';
import type { VacunaAplicada } from '../../src/domain/model/clinica/vacuna-aplicada';
import type {
  ConsultaDeFuente,
  FuenteDeHistoria,
  HistoriaClinicaRepositoryPort,
  RecetaEmitidaConItems,
} from '../../src/domain/ports/out/clinica/historia-clinica.repository.port';
import type { AlmacenAtenciones } from './atenciones-memoria';
import type { AlmacenConsentimientos } from './consentimientos-memoria';
import type { AlmacenRecetas } from './recetas-memoria';
import type { AlmacenVacunas } from './vacunas-memoria';

function dentro(instante: Date | null, c: ConsultaDeFuente): boolean {
  if (instante === null) return false;
  if (c.desde && instante < c.desde) return false;
  if (c.hasta && instante >= c.hasta) return false;
  return true;
}

function ordenar<T>(filas: T[], fecha: (f: T) => Date, id: (f: T) => string): T[] {
  return [...filas].sort(
    (a, b) =>
      fecha(b).getTime() - fecha(a).getTime() || (id(a) < id(b) ? 1 : id(a) > id(b) ? -1 : 0),
  );
}

function fuente<T>(
  filas: T[],
  c: ConsultaDeFuente,
  fecha: (f: T) => Date,
  id: (f: T) => string,
): FuenteDeHistoria<T> {
  return { total: filas.length, filas: ordenar(filas, fecha, id).slice(0, c.limite) };
}

export class HistoriaClinicaMemoria implements HistoriaClinicaRepositoryPort {
  /** Cuántas lecturas se hicieron (para probar qué fuentes se consultan según el filtro). */
  lecturas = { atenciones: 0, vacunas: 0, recetas: 0, consentimientos: 0, curva: 0 };
  /** Los `limite` pedidos a cada fuente, en orden (para probar que la primera página es corta). */
  limites: number[] = [];

  constructor(
    private readonly atenciones_: AlmacenAtenciones,
    private readonly vacunas_: AlmacenVacunas,
    private readonly recetas_: AlmacenRecetas,
    private readonly consentimientos_: AlmacenConsentimientos,
  ) {}

  async atenciones(c: ConsultaDeFuente): Promise<FuenteDeHistoria<Atencion>> {
    this.lecturas.atenciones += 1;
    this.limites.push(c.limite);
    const filas = [...this.atenciones_.atenciones.values()].filter(
      (a) =>
        a.clinicaId === c.clinicaId &&
        a.mascotaId === c.mascotaId &&
        a.estado === 'FINALIZADA' &&
        dentro(a.finalizadaEn, c),
    );
    return fuente(
      filas,
      c,
      (a) => a.finalizadaEn!,
      (a) => a.id,
    );
  }

  async vacunas(c: ConsultaDeFuente): Promise<FuenteDeHistoria<VacunaAplicada>> {
    this.lecturas.vacunas += 1;
    this.limites.push(c.limite);
    const filas = this.vacunas_.vacunas.filter(
      (v) => v.clinicaId === c.clinicaId && v.mascotaId === c.mascotaId && dentro(v.aplicadaEn, c),
    );
    return fuente(
      filas,
      c,
      (v) => v.aplicadaEn,
      (v) => v.id,
    );
  }

  async recetas(c: ConsultaDeFuente): Promise<FuenteDeHistoria<RecetaEmitidaConItems>> {
    this.lecturas.recetas += 1;
    this.limites.push(c.limite);
    const filas = [...this.recetas_.recetas.values()]
      .filter(
        (r) =>
          r.clinicaId === c.clinicaId &&
          r.mascotaId === c.mascotaId &&
          r.estado === 'EMITIDA' &&
          dentro(r.emitidaEn, c),
      )
      .map((receta) => ({
        receta,
        cantidadDeItems: this.recetas_.items.get(receta.id)?.length ?? 0,
      }));
    return fuente(
      filas,
      c,
      (f) => f.receta.emitidaEn!,
      (f) => f.receta.id,
    );
  }

  async consentimientos(c: ConsultaDeFuente): Promise<FuenteDeHistoria<ResumenDeConsentimiento>> {
    this.lecturas.consentimientos += 1;
    this.limites.push(c.limite);
    const filas = this.consentimientos_.consentimientos
      .filter((k) => {
        const atencion = this.atenciones_.atenciones.get(k.atencionId);
        return (
          k.clinicaId === c.clinicaId &&
          atencion !== undefined &&
          atencion.clinicaId === c.clinicaId &&
          atencion.mascotaId === c.mascotaId &&
          atencion.estado === 'FINALIZADA' &&
          dentro(k.firmadoEn, c)
        );
      })
      .map(resumenDe);
    return fuente(
      filas,
      c,
      (k) => k.firmadoEn,
      (k) => k.id,
    );
  }

  async curvaDePeso(clinicaId: string, mascotaId: string): Promise<PuntoDePeso[]> {
    this.lecturas.curva += 1;
    return [...this.atenciones_.atenciones.values()]
      .filter(
        (a) => a.clinicaId === clinicaId && a.mascotaId === mascotaId && a.estado === 'FINALIZADA',
      )
      .sort(
        (a, b) => a.finalizadaEn!.getTime() - b.finalizadaEn!.getTime() || (a.id < b.id ? -1 : 1),
      )
      .flatMap((a) => {
        const punto = puntoDePeso(a.id, a.finalizadaEn, a.examenFisico);
        return punto === null ? [] : [punto];
      });
  }
}
