// Feature M2-005
import { subscribe } from 'node:diagnostics_channel';

// Solo se precarga en M1 con --medir. La salida del proceso va a pacientes.log.
subscribe('http.server.request.start', ({ request }) => {
  if (request.method !== 'GET' || request.headers['x-modulo-cliente'] !== 'AGENDA') return;
  const servicioId = /^\/api\/servicios\/([a-f0-9-]{36})$/i.exec(request.url)?.[1];
  const correlacion = request.headers['x-correlacion-id'];
  if (servicioId && /^[a-f0-9-]{36}$/i.test(correlacion)) {
    console.log('NFR-002 M1', servicioId, correlacion);
  }
});
