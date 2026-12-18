// Feature M2-005
export function percentiles(muestras) {
  if (!muestras.length) throw new RangeError('Se necesita al menos una muestra');
  const ordenadas = muestras.toSorted((a, b) => a - b);
  const rango = porcentaje => ordenadas[Math.ceil(porcentaje * ordenadas.length / 100) - 1];
  return { p50: rango(50), p95: rango(95), p99: rango(99), max: ordenadas.at(-1) };
}
