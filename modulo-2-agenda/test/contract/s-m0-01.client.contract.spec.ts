// Feature M2-001
import { HttpService } from '@nestjs/axios';
import axios from 'axios';
import { readFileSync } from 'node:fs';
import {
  createServer,
  type IncomingHttpHeaders,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaClientesHttp } from '../../src/infrastructure/adapters/out/http/fabrica-clientes-http';
import { PlataformaHttpClient } from '../../src/infrastructure/adapters/out/http/plataforma-http.client';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { DATOS_M0, VET_M0 } from '../support/horarios';
import { CLINICA_A } from '../support/tokens';

const RUTAS = ['/api/usuarios', '/api/sedes', '/api/clinica'] as const;
const contexto = new ContextoPeticionService();
const fabricas: FabricaClientesHttp[] = [];
const usuario = {
  usuarioId: VET_M0.veterinarioId,
  nombre: VET_M0.nombre,
  email: 'ana@example.test',
  roles: ['VETERINARIO'],
  sedes: VET_M0.sedes,
  tarjetaProfesional: '12345',
  activo: true,
};
const sedes = DATOS_M0.sedes.map((sede) => ({ ...sede, ciudad: 'Bogotá' }));
const clinica = {
  clinicaId: CLINICA_A,
  ...DATOS_M0.clinica,
  razonSocial: 'Patitas SAS',
  nit: '123456',
  plan: 'PRO',
};

let servidor: Server;
let baseUrl: string;
let resolver: (url: URL, res: ServerResponse) => void;
const peticiones: { url: URL; headers: IncomingHttpHeaders }[] = [];

function responder(res: ServerResponse, estado: number, datos: object) {
  res.writeHead(estado, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(datos));
}

function cliente(timeoutMs = 500, url = baseUrl) {
  const fabrica = new FabricaClientesHttp(
    new HttpService(axios.create({ proxy: false })),
    contexto,
    {
      puerto: 3002,
      databaseUrl: 'postgresql://u:p@localhost:5432/x',
      rabbitmqUrl: '',
      corsOrigenes: [],
      clientes: [{ prefijoEnv: 'PLATAFORMA', baseUrl: url, timeoutMs }],
    },
    MODULO,
  );
  fabricas.push(fabrica);
  return new PlataformaHttpClient(fabrica.para('PLATAFORMA'));
}

function enPeticion<T>(accion: () => Promise<T>) {
  return contexto.iniciar(
    {
      clinicaId: CLINICA_A,
      roles: ['ADMIN_CLINICA'],
      sedes: [],
      zonaHoraria: 'America/Bogota',
      correlacionId: CLINICA_A,
      authorization: 'Bearer token-del-administrador',
    },
    accion,
  );
}

beforeAll(async () => {
  servidor = createServer((req, res) => {
    const url = new URL(req.url ?? '/', baseUrl);
    peticiones.push({ url, headers: req.headers });
    resolver(url, res);
  });
  await new Promise<void>((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});

beforeEach(() => {
  peticiones.length = 0;
  resolver = (url, res) => {
    if (url.pathname === RUTAS[0]) responder(res, 200, { items: [usuario] });
    else if (url.pathname === RUTAS[1]) responder(res, 200, { items: sedes });
    else if (url.pathname === RUTAS[2]) responder(res, 200, clinica);
    else responder(res, 404, { codigoError: 'RUTA_NO_ENCONTRADA', mensaje: 'La ruta no existe.' });
  };
});

afterEach(() => fabricas.splice(0).forEach((fabrica) => fabrica.onModuleDestroy()));
afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    servidor.close((error) => (error ? reject(error) : resolve())),
  );
});

it('S-M0-01 usa las tres rutas publicadas, valida las respuestas y reenvía el contexto del administrador', async () => {
  const documento = readFileSync(
    resolve(__dirname, '../../../docs/contratos-integracion.md'),
    'utf8',
  )
    .split('### `S-M0-01`')[1]
    .split(/\n### /)[0];
  for (const ruta of RUTAS) expect(documento).toContain(`GET ${ruta}`);

  const http = cliente();
  const resultado = await enPeticion(() =>
    Promise.all([http.veterinariosActivos(), http.sedes(), http.clinica(CLINICA_A)]),
  );
  expect(resultado).toEqual([[VET_M0], DATOS_M0.sedes, DATOS_M0.clinica]);
  expect(peticiones.map(({ url }) => url.pathname)).toEqual([...RUTAS]);
  expect(Object.fromEntries(peticiones[0].url.searchParams)).toEqual({
    rol: 'VETERINARIO',
    activo: 'true',
  });
  for (const { headers } of peticiones) {
    expect(headers).toMatchObject({
      authorization: 'Bearer token-del-administrador',
      'x-modulo-cliente': 'AGENDA',
      'x-correlacion-id': CLINICA_A,
    });
  }
});

it('conserva un 404 estructurado como error de negocio y no abre el circuito', async () => {
  resolver = (_, res) =>
    responder(res, 404, { codigoError: 'CLINICA_NO_ENCONTRADA', mensaje: 'La clínica no existe.' });
  const http = cliente();
  for (let i = 0; i < 6; i++) {
    await expect(enPeticion(() => http.clinica(CLINICA_A))).rejects.toMatchObject({
      http: 404,
      codigo: 'CLINICA_NO_ENCONTRADA',
      message: 'La clínica no existe.',
    });
  }
  expect(peticiones).toHaveLength(6);
});

it.each([500, 403])('traduce HTTP %d a PLATAFORMA_NO_DISPONIBLE', async (estado) => {
  resolver = (_, res) =>
    responder(res, estado, { codigoError: 'FALLO', mensaje: 'Mensaje interno' });
  await expect(enPeticion(() => cliente().sedes())).rejects.toMatchObject({
    http: 424,
    codigo: 'PLATAFORMA_NO_DISPONIBLE',
    message: 'Plataforma no respondió a tiempo. Intente de nuevo en unos segundos.',
  });
});

it('traduce un timeout a 424', async () => {
  resolver = () => undefined;
  await expect(enPeticion(() => cliente(45).veterinariosActivos())).rejects.toMatchObject({
    http: 424,
    codigo: 'PLATAFORMA_NO_DISPONIBLE',
  });
});

it('traduce 200 malformado o datos de otra clínica a 424', async () => {
  const http = cliente();
  resolver = (_, res) => {
    res.writeHead(200);
    res.end('{ incompleto ');
  };
  await expect(enPeticion(() => http.veterinariosActivos())).rejects.toMatchObject({ http: 424 });
  resolver = (_, res) => responder(res, 200, { items: [{ ...sedes[0], direccion: null }] });
  await expect(enPeticion(() => http.sedes())).rejects.toMatchObject({ http: 424 });
  resolver = (_, res) => responder(res, 200, { ...clinica, clinicaId: VET_M0.veterinarioId });
  await expect(enPeticion(() => http.clinica(CLINICA_A))).rejects.toMatchObject({ http: 424 });
});

it('tras cinco fallos, el circuito bloquea la siguiente llamada sin consultar M0', async () => {
  resolver = (_, res) => responder(res, 503, {});
  const http = cliente();
  for (let i = 0; i < 6; i++) {
    await expect(enPeticion(() => http.sedes())).rejects.toMatchObject({
      http: 424,
      codigo: 'PLATAFORMA_NO_DISPONIBLE',
    });
  }
  expect(peticiones).toHaveLength(5);
});
