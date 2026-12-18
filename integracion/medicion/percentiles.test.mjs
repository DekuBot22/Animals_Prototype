// Feature M2-005
import comprobar from 'node:assert/strict';
import prueba from 'node:test';
import { percentiles } from './percentiles.mjs';

prueba('NFR-002 ordena numéricamente las 200 muestras y cuenta los rangos desde 1', () => {
  const muestras = Array.from({ length: 200 }, (_, i) => 200 - i);
  comprobar.deepEqual(percentiles(muestras), { p50: 100, p95: 190, p99: 198, max: 200 });
});

prueba('NFR-002 redondea el rango hacia arriba y conserva los milisegundos fraccionarios', () => {
  const muestras = Array.from({ length: 11 }, (_, i) => i + 1.25);
  comprobar.deepEqual(percentiles(muestras), { p50: 6.25, p95: 11.25, p99: 11.25, max: 11.25 });
});

prueba('NFR-002 descarta un conjunto sin muestras', () => {
  comprobar.throws(() => percentiles([]), RangeError);
});
