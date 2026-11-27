// Feature M0-002
// Plan de suscripción y sus límites (FR-005). Los límites se validan al cambiar de plan (esta
// feature) y al crear sedes o usuarios (M0-003 y M0-004, BR-002).
import { LimitePlanAlcanzadoError } from '../../errors/limite-plan-alcanzado.error';

export const PLANES = ['BASICO', 'PRO'] as const;
export type PlanSuscripcion = (typeof PLANES)[number];

export interface LimitesPlan {
  /** Sedes activas permitidas. */
  sedes: number;
  /** Usuarios activos permitidos. */
  usuariosActivos: number;
}

export const LIMITES_PLAN: Readonly<Record<PlanSuscripcion, LimitesPlan>> = {
  BASICO: { sedes: 2, usuariosActivos: 10 },
  PRO: { sedes: 10, usuariosActivos: 50 },
};

export interface UsoDelPlan {
  sedesActivas: number;
  usuariosActivos: number;
}

export function esPlan(valor: unknown): valor is PlanSuscripcion {
  return typeof valor === 'string' && (PLANES as readonly string[]).includes(valor);
}

/** Un uso que alcanza el límite todavía cabe; solo lo que lo supera no cabe. */
export function cabeEnPlan(plan: PlanSuscripcion, uso: UsoDelPlan): boolean {
  const limites = LIMITES_PLAN[plan];
  return uso.sedesActivas <= limites.sedes && uso.usuariosActivos <= limites.usuariosActivos;
}

/** Lanza `LIMITE_PLAN_ALCANZADO` si la clínica supera los límites del plan. */
export function asegurarQueCabeEnPlan(plan: PlanSuscripcion, uso: UsoDelPlan): void {
  if (!cabeEnPlan(plan, uso)) throw new LimitePlanAlcanzadoError();
}
