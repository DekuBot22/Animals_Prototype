// Feature M0-002
// Feature M0-003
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
  /** Contacto editable por el administrador (M0-003); ausente = sin dato. */
  telefono?: string | null;
  direccion?: string | null;
  ciudad?: string | null;
  /** Versión leída; el acceso a datos la incrementa al guardar (control de concurrencia). */
  version: number;
}

/** Lo que el administrador de la clínica puede cambiar (FR-004): no incluye razón social ni NIT. */
export interface CambiosClinica {
  nombreComercial: string;
  telefono?: string | null;
  direccion?: string | null;
  ciudad?: string | null;
  zonaHoraria: ZonaHoraria;
}

function textoONulo(valor: string | null | undefined): string | null {
  const limpio = valor?.trim() ?? '';
  return limpio === '' ? null : limpio;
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
  get telefono(): string | null {
    return this.datos.telefono ?? null;
  }
  get direccion(): string | null {
    return this.datos.direccion ?? null;
  }
  get ciudad(): string | null {
    return this.datos.ciudad ?? null;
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

  /**
   * FR-004: el administrador cambia nombre comercial, contacto y zona horaria (reemplazo completo:
   * el contacto que no llega queda en blanco). Razón social, NIT, plan y estado no se tocan.
   */
  conDatos(cambios: CambiosClinica): Clinica {
    const nombreComercial = cambios.nombreComercial?.trim() ?? '';
    if (nombreComercial === '') {
      throw new DatosInvalidosError([
        { campo: 'nombreComercial', problema: 'El nombre comercial es obligatorio' },
      ]);
    }
    return new Clinica({
      ...this.datos,
      nombreComercial,
      telefono: textoONulo(cambios.telefono),
      direccion: textoONulo(cambios.direccion),
      ciudad: textoONulo(cambios.ciudad),
      zonaHoraria: cambios.zonaHoraria.valor,
    });
  }
}
