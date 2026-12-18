// Feature M2-005
import comprobar from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import prueba from 'node:test';
import { contexto } from '../soporte/operaciones.mjs';
import { percentiles } from './percentiles.mjs';

const calentamiento = 20;
const cantidad = 200;
const { consultaId: servicioId, veterinarioId, hoy: fecha, urls, tokens, sedeId } = contexto;
const parametros = new URLSearchParams({ servicioId, veterinarioId, fecha });
const url = urls[2] + '/api/disponibilidad?' + parametros;

async function consultar(paso, correlacion) {
  const opciones = {
    headers: {
      Authorization: 'Bearer ' + tokens.RECEPCIONISTA,
      'X-Sede-Id': sedeId,
      'X-Correlacion-Id': correlacion,
    },
    signal: AbortSignal.timeout(10_000),
    redirect: 'manual',
  };
  let estado = 'sin respuesta HTTP';
  try {
    const inicio = performance.now();
    const respuesta = await fetch(url, opciones);
    estado = 'HTTP ' + respuesta.status;
    const texto = await respuesta.text();
    const duracion = performance.now() - inicio;
    comprobar.equal(respuesta.status, 200, 'se esperaba HTTP 200');
    const espacios = JSON.parse(texto)?.espacios;
    comprobar.ok(Array.isArray(espacios) && espacios.length > 0, 'se esperaban espacios libres');
    return duracion;
  } catch (error) {
    throw new Error(`NFR-002 M2-005, ${paso} (${correlacion}), ${estado}: ${error.message}`, { cause: error });
  }
}

prueba('NFR-002 M2-005 disponibilidad con consulta a M1', async () => {
  for (let i = 1; i <= calentamiento; i++) {
    await consultar('calentamiento ' + i, randomUUID());
  }
  const muestras = [];
  const correlaciones = [];
  for (let i = 1; i <= cantidad; i++) {
    const correlacion = randomUUID();
    correlaciones.push(correlacion);
    muestras.push(await consultar('medición ' + i, correlacion));
  }

  const { p50, p95, p99, max } = percentiles(muestras);
  console.log(`NFR-002 M2-005: n=${muestras.length} p50=${p50.toFixed(3)} p95=${p95.toFixed(3)}` +
    ` p99=${p99.toFixed(3)} max=${max.toFixed(3)} ms`);

  // Una correlación por muestra evita contar el calentamiento o los reintentos de otra petición.
  const registro = new Set(readFileSync(contexto.registroPacientes, 'utf8').split(/\r?\n/));
  const recibidas = correlaciones.filter(id => registro.has(`NFR-002 M1 ${servicioId} ${id}`)).length;
  comprobar.equal(recibidas, cantidad, `M1 recibió ${recibidas} de ${cantidad} consultas medidas de S-M1-02`);
  comprobar.ok(p95 < 400, `NFR-002 M2-005: se esperaba p95 < 400 ms, se obtuvo ${p95} ms`);
});
