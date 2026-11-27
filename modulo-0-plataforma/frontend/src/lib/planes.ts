// Feature M0-002
// Planes de suscripción y sus límites (spec M0-002, FR-005). Solo para informar al usuario:
// el backend valida los límites (LIMITE_PLAN_ALCANZADO).

export type Plan = 'BASICO' | 'PRO';

export const PLANES: Plan[] = ['BASICO', 'PRO'];

export const ETIQUETA_PLAN: Record<Plan, string> = { BASICO: 'Básico', PRO: 'Pro' };

export const LIMITES_PLAN: Record<Plan, { sedes: number; usuarios: number }> = {
  BASICO: { sedes: 2, usuarios: 10 },
  PRO: { sedes: 10, usuarios: 50 },
};

export function etiquetaPlan(plan: string): string {
  return ETIQUETA_PLAN[plan as Plan] ?? plan;
}
