// Feature M0-002
// Clínica (tenant) con su plan y su estado. Inmutable: cada cambio devuelve una clínica nueva.
// Las fechas de auditoría no viven aquí: las pone la base de datos (FR-007).
import { DatosInvalidosError } from '../../errors/error-dominio';
import type { Nit } from './nit';
import { asegurarQueCabeEnPlan, type PlanSuscripcion, type UsoDelPlan } from './plan-suscripcion';
import type { ZonaHoraria } from './zona-horaria';

export type EstadoClinica = 'ACTIVA' | 'SUSPENDIDA';
export const ESTADOS_CLINICA: readonly EstadoClinica[] = ['ACTIVA', 'SUSPENDIDA'];

export interface DatosClinica {
  id: string;
  razonSocial: string;
  nombreComercial: string;
  /** NIT ya normalizado. */
  nit: string;
  zonaHoraria: string;
  plan: PlanSuscripcion;
  estado: EstadoClinica;
  motivoSuspension: string | null;
  /** Versión leída; el acceso a datos la incrementa al guardar (control de concurrencia). */
  version: number;
}

export interface NuevaClinica {
  id: string;
  razonSocial: string;
  nombreComercial: string;
  nit: Nit;
  zonaHoraria: ZonaHoraria;
  plan: PlanSuscripcion;
}

export class Clinica {
  constructor(private readonly datos: DatosClinica) {}

  /** BR-001: toda clínica nace `ACTIVA`. */
  static registrar(nueva: NuevaClinica): Clinica {
    return new Clinica({
      id: nueva.id,
      razonSocial: nueva.razonSocial,
      nombreComercial: nueva.nombreComercial,
      nit: nueva.nit.valor,
      zonaHoraria: nueva.zonaHoraria.valor,
      plan: nueva.plan,
      estado: 'ACTIVA',
      motivoSuspension: null,
      version: 1,
    });
  }

  get id(): string {
    return this.datos.id;
  }
  get razonSocial(): string {
    return this.datos.razonSocial;
  }
  get nombreComercial(): string {
    return this.datos.nombreComercial;
  }
  get nit(): string {
    return this.datos.nit;
  }
  get zonaHoraria(): string {
    return this.datos.zonaHoraria;
  }
  get plan(): PlanSuscripcion {
    return this.datos.plan;
  }
  get estado(): EstadoClinica {
    return this.datos.estado;
  }
  get motivoSuspension(): string | null {
    return this.datos.motivoSuspension;
  }
  get version(): number {
    return this.datos.version;
  }
  get estaSuspendida(): boolean {
    return this.datos.estado === 'SUSPENDIDA';
  }

  /** FR-004: suspender exige un motivo. Los datos y las sesiones vigentes no se tocan. */
  suspender(motivo: string | undefined | null): Clinica {
    const limpio = motivo?.trim() ?? '';
    if (limpio === '') {
      throw new DatosInvalidosError([
        { campo: 'motivo', problema: 'El motivo es obligatorio al suspender la clínica' },
      ]);
    }
    return new Clinica({ ...this.datos, estado: 'SUSPENDIDA', motivoSuspension: limpio });
  }

  reactivar(): Clinica {
    return new Clinica({ ...this.datos, estado: 'ACTIVA', motivoSuspension: null });
  }

  /** FR-005: lanza `LIMITE_PLAN_ALCANZADO` si el uso actual supera los límites del plan nuevo. */
  conPlan(plan: PlanSuscripcion, uso: UsoDelPlan): Clinica {
    asegurarQueCabeEnPlan(plan, uso);
    return new Clinica({ ...this.datos, plan });
  }
}
