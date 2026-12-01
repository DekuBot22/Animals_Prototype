// Feature M0-002
// Feature M0-003
// Feature M0-004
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

/** Una sede más (nueva o reactivada) cabe si las sedes activas actuales están por debajo del límite. */
export function haySedeDisponible(plan: PlanSuscripcion, sedesActivas: number): boolean {
  return sedesActivas < LIMITES_PLAN[plan].sedes;
}

/** FR-002: lanza `LIMITE_PLAN_ALCANZADO` si activar una sede más superaría el límite del plan. */
export function asegurarCupoDeSede(plan: PlanSuscripcion, sedesActivas: number): void {
  if (!haySedeDisponible(plan, sedesActivas)) throw new LimitePlanAlcanzadoError();
}

/** Un usuario más (nuevo o reactivado) cabe si los usuarios activos actuales están por debajo del límite. */
export function hayUsuarioDisponible(plan: PlanSuscripcion, usuariosActivos: number): boolean {
  return usuariosActivos < LIMITES_PLAN[plan].usuariosActivos;
}

/** FR-005 (M0-004): lanza `LIMITE_PLAN_ALCANZADO` si activar un usuario más superaría el límite del plan. */
export function asegurarCupoDeUsuario(plan: PlanSuscripcion, usuariosActivos: number): void {
  if (!hayUsuarioDisponible(plan, usuariosActivos)) throw new LimitePlanAlcanzadoError();
}
