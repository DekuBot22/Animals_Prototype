// Feature M1-009
// Feature M1-013
// Feature M1-015
export function p95(tiempos: number[]): number {
  const ordenados = [...tiempos].sort((a, b) => a - b);
  return ordenados[Math.ceil(0.95 * ordenados.length) - 1];
}
