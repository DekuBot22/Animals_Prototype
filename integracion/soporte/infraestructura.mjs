// Feature ARRANQUE
// Feature INTEGRACION
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { consultarArranque, esperarHasta } from './http.mjs';

export async function comprobarPuerto(puerto) {
  await new Promise((resolver, rechazar) => {
    const servidor = createServer();
    servidor.once('error', error => rechazar(new Error(`Puerto ${puerto} ocupado o inaccesible (${error.code})`)));
    servidor.listen(puerto, () => servidor.close(resolver));
  });
}

export async function gestionRabbit(senal) {
  const api = 'http://localhost:15672/api/';
  const headers = { Authorization: 'Basic ' + Buffer.from('vet:vet').toString('base64'), 'Content-Type': 'application/json' };
  // El ping del contenedor puede preceder a la disponibilidad de la API de gestión.
  await esperarHasta(limite => consultarArranque(api + 'overview', limite, { headers }),
    { maxMs: 30_000, descripcion: 'Se esperaba la API de gestión de RabbitMQ', senal });
  return async function gestionar(method, ruta, datos) {
    const respuesta = await fetch(api + ruta, {
      method, headers, body: JSON.stringify(datos), signal: AbortSignal.any([senal, AbortSignal.timeout(15_000)]),
    });
    if (method === 'GET' && respuesta.status === 404) return false;
    if (!respuesta.ok && !(method === 'DELETE' && respuesta.status === 404)) {
      throw new Error(`RabbitMQ ${method} ${ruta}: HTTP ${respuesta.status} ${await respuesta.text()}`);
    }
    return true;
  };
}

export function claves() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return {
    JWT_PRIVATE_KEY_PEM: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    PLATAFORMA_PUBLIC_KEY_PEM: publicKey.export({ type: 'spki', format: 'pem' }),
    JWT_KID: randomUUID(),
  };
}
