// Feature M3-007
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { parsearEntorno } from '../../src/infrastructure/config/entorno';
import { CLINICA_A, SEDE_1 } from './tokens';

export const variables = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/x',
  PLATAFORMA_JWKS_URL: 'http://localhost:9/jwks',
  FARMACIA_BASE_URL: 'http://localhost:3004/',
  PACIENTES_BASE_URL: 'http://localhost:3001/',
};
export const autorizacion = 'Bearer token-del-cajero';
export const correlacionId = '0c7ec7db-4281-4caa-8017-f4d2b5424261';
export const contexto = new ContextoPeticionService();
export function conSede<T>(accion: () => T) {
  return contexto.iniciar(
    {
      clinicaId: CLINICA_A,
      roles: ['CAJERO'],
      sedes: [SEDE_1],
      sedeActiva: SEDE_1,
      zonaHoraria: 'America/Bogota',
      authorization: autorizacion,
      correlacionId,
    },
    accion,
  );
}

export function errorApi(codigoError: string, ruta: string) {
  return {
    codigoError,
    mensaje: 'Mensaje del proveedor.',
    ruta,
    fecha: '2026-12-15T12:00:00-05:00',
    correlacionId,
  };
}

export async function iniciarProveedor(prefijo: 'FARMACIA' | 'PACIENTES') {
  const llamadas: { metodo?: string; url: URL; cabeceras: IncomingHttpHeaders }[] = [];
  let estado = 200;
  let datos: unknown;
  const servidor = createServer((req, res) => {
    llamadas.push({
      metodo: req.method,
      url: new URL(req.url ?? '/', 'http://localhost'),
      cabeceras: req.headers,
    });
    if (estado === 0) return;
    if (estado === -1) return res.destroy();
    res
      .writeHead(estado, { 'Content-Type': 'application/json' })
      .end(typeof datos === 'string' ? datos : JSON.stringify(datos));
  });
  await new Promise<void>((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + (servidor.address() as AddressInfo).port;
  return {
    llamadas,
    url,
    entorno: parsearEntorno({ ...variables, [prefijo + '_BASE_URL']: url }),
    responder(codigo: number, cuerpo?: unknown) {
      estado = codigo;
      datos = cuerpo;
    },
    colgar() {
      estado = 0;
    },
    cortarConexion() {
      estado = -1;
    },
    async cerrar() {
      servidor.closeAllConnections();
      await new Promise<void>((resolve) => servidor.close(() => resolve()));
    },
  };
}
