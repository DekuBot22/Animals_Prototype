// Feature BASE
// El cliente base se prueba contra un servidor HTTP real en localhost (sin red externa).
import { HttpService } from '@nestjs/axios';
import axios from 'axios';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  DependenciaNoDisponibleError,
  ErrorDominio,
} from '../../../../src/domain/errors/error-dominio';
import type { ContextoPeticionPort } from '../../../../src/domain/ports/out/contexto-peticion.port';
import { ClienteHttpBase } from '../../../../src/infrastructure/adapters/out/http/cliente-http-base';
import { FabricaClientesHttp } from '../../../../src/infrastructure/adapters/out/http/fabrica-clientes-http';
import { ContextoPeticionService } from '../../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { MODULO_PRUEBA as MODULO } from '../../../support/modulo-prueba';
import { CLINICA_A, SEDE_1 } from '../../../support/tokens';

type Manejador = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;

let servidor: Server;
let baseUrl: string;
let manejador: Manejador;
let llamadas = 0;
let ultimasCabeceras: IncomingMessage['headers'] = {};
let ultimoCuerpo = '';

beforeAll(async () => {
  servidor = createServer((req, res) => {
    llamadas += 1;
    ultimasCabeceras = req.headers;
    const trozos: Buffer[] = [];
    req.on('data', (t) => trozos.push(t));
    req.on('end', () => {
      ultimoCuerpo = Buffer.concat(trozos).toString();
      void manejador(req, res);
    });
  });
  await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});

afterAll(async () => {
  servidor.closeAllConnections();
  await new Promise((r) => servidor.close(r));
});

beforeEach(() => {
  llamadas = 0;
  ultimoCuerpo = '';
  manejador = (_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
  };
});

const contextoCompleto: ContextoPeticionPort = {
  obtener: () => ({
    clinicaId: CLINICA_A,
    roles: [],
    sedes: [],
    zonaHoraria: 'America/Bogota',
    correlacionId: 'c0ffee00-0000-4000-8000-000000000000',
  }),
  obtenerOpcional: () => ({
    clinicaId: CLINICA_A,
    roles: ['RECEPCIONISTA'],
    sedes: [SEDE_1],
    sedeActiva: SEDE_1,
    zonaHoraria: 'America/Bogota',
    correlacionId: 'c0ffee00-0000-4000-8000-000000000000',
    authorization: 'Bearer token-del-usuario',
  }),
  clinicaId: () => CLINICA_A,
};

function crear(
  opciones: Partial<ConstructorParameters<typeof ClienteHttpBase>[2]> = {},
  contexto = contextoCompleto,
) {
  return new ClienteHttpBase(new HttpService(axios.create()), contexto, {
    baseUrl,
    timeoutMs: 300,
    codigoNoDisponible: 'PACIENTES_NO_DISPONIBLE',
    moduloCliente: 'AGENDA',
    esperaReintentoMs: 150,
    ...opciones,
  });
}

const clientes: ClienteHttpBase[] = [];
const nuevo = (...args: Parameters<typeof crear>) => {
  const c = crear(...args);
  clientes.push(c);
  return c;
};
afterEach(() => {
  clientes.splice(0).forEach((c) => c.cerrar());
});

describe('ClienteHttpBase', () => {
  it('200 válido → devuelve los datos y reenvía Authorization, X-Modulo-Cliente, X-Correlacion-Id y X-Sede-Id', async () => {
    const datos = await nuevo().get<{ ok: boolean }>('/api/mascotas/1', { query: { pagina: 2 } });

    expect(datos).toEqual({ ok: true });
    expect(ultimasCabeceras).toMatchObject({
      authorization: 'Bearer token-del-usuario',
      'x-modulo-cliente': 'AGENDA',
      'x-correlacion-id': 'c0ffee00-0000-4000-8000-000000000000',
      'x-sede-id': SEDE_1,
    });
  });

  it('no inventa cabeceras que no existen en el contexto (sin sede ni token)', async () => {
    const vacio = new ContextoPeticionService();
    await nuevo({}, vacio as unknown as ContextoPeticionPort).get('/x');
    expect(ultimasCabeceras['authorization']).toBeUndefined();
    expect(ultimasCabeceras['x-sede-id']).toBeUndefined();
    expect(ultimasCabeceras['x-modulo-cliente']).toBe('AGENDA');
  });

  it('POST envía el cuerpo JSON', async () => {
    await nuevo().post('/api/x', { a: 1 });
    expect(JSON.parse(ultimoCuerpo)).toEqual({ a: 1 });
  });

  it('valida el cuerpo con la función dada y la convierte', async () => {
    const datos = await nuevo().get('/x', { validar: (c) => (c as { ok: boolean }).ok });
    expect(datos).toBe(true);
  });

  it('404 con ErrorApi → ErrorDominio con el MISMO código (resultado de negocio)', async () => {
    manejador = (_r, res) => {
      res.writeHead(404, { 'content-type': 'application/json' }).end(
        JSON.stringify({
          codigoError: 'MASCOTA_NO_ENCONTRADA',
          mensaje: 'No existe',
          fecha: 'x',
          ruta: '/x',
          correlacionId: 'c',
        }),
      );
    };
    const error = await nuevo()
      .get('/x')
      .catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDominio);
    expect(error).not.toBeInstanceOf(DependenciaNoDisponibleError);
    expect(error).toMatchObject({
      codigo: 'MASCOTA_NO_ENCONTRADA',
      http: 404,
      message: 'No existe',
    });
  });

  it('el 404 de negocio no cuenta para el circuito', async () => {
    manejador = (_r, res) => {
      res
        .writeHead(404)
        .end(JSON.stringify({ codigoError: 'MASCOTA_NO_ENCONTRADA', mensaje: 'No existe' }));
    };
    const cliente = nuevo();
    for (let i = 0; i < 8; i += 1) await cliente.get('/x').catch(() => undefined);
    expect(cliente.circuitoAbierto).toBe(false);
    expect(llamadas).toBe(8);
  });

  it.each([
    ['5xx', (_r: IncomingMessage, res: ServerResponse) => void res.writeHead(500).end('boom')],
    [
      '503 con ErrorApi',
      (_r: IncomingMessage, res: ServerResponse) =>
        void res.writeHead(503).end('{"codigoError":"X","mensaje":"y"}'),
    ],
    [
      '404 sin ErrorApi (ruta mal puesta)',
      (_r: IncomingMessage, res: ServerResponse) =>
        void res.writeHead(404).end('<html>Not found</html>'),
    ],
    ['404 vacío', (_r: IncomingMessage, res: ServerResponse) => void res.writeHead(404).end()],
    [
      'otro 4xx (401)',
      (_r: IncomingMessage, res: ServerResponse) =>
        void res.writeHead(401).end('{"codigoError":"NO_AUTENTICADO","mensaje":"x"}'),
    ],
    [
      'otro 4xx (400)',
      (_r: IncomingMessage, res: ServerResponse) => void res.writeHead(400).end('{}'),
    ],
    [
      '200 con cuerpo malformado',
      (_r: IncomingMessage, res: ServerResponse) => void res.writeHead(200).end('{no es json'),
    ],
    [
      '200 con cuerpo vacío y validador',
      (_r: IncomingMessage, res: ServerResponse) => void res.writeHead(200).end(),
    ],
  ])('%s → 424 PACIENTES_NO_DISPONIBLE', async (_n, respuesta) => {
    manejador = respuesta;
    const error = await nuevo()
      .get('/x', {
        validar: (c) => {
          if (c === undefined) throw new Error('vacío');
          return c;
        },
      })
      .catch((e) => e);
    expect(error).toBeInstanceOf(DependenciaNoDisponibleError);
    expect(error).toMatchObject({ codigo: 'PACIENTES_NO_DISPONIBLE', http: 424 });
  });

  it('200 que no cumple el contrato (validar lanza) → 424', async () => {
    const error = await nuevo()
      .get('/x', {
        validar: () => {
          throw new Error('falta campo nombre');
        },
      })
      .catch((e) => e);
    expect(error).toMatchObject({ codigo: 'PACIENTES_NO_DISPONIBLE', http: 424 });
  });

  it('timeout → 424 (el servidor tarda más que PACIENTES_TIMEOUT_MS)', async () => {
    manejador = (_r, res) => void setTimeout(() => res.writeHead(200).end('{}'), 1000).unref();
    const inicio = Date.now();
    const error = await nuevo({ timeoutMs: 100 })
      .get('/lento')
      .catch((e) => e);
    expect(error).toMatchObject({ codigo: 'PACIENTES_NO_DISPONIBLE', http: 424 });
    expect(Date.now() - inicio).toBeLessThan(900);
  });

  it('error de red (nadie escucha) → 424', async () => {
    const error = await nuevo({ baseUrl: 'http://127.0.0.1:1' })
      .get('/x')
      .catch((e) => e);
    expect(error).toMatchObject({ codigo: 'PACIENTES_NO_DISPONIBLE', http: 424 });
  });

  it('usa el código de no disponible del módulo destino', async () => {
    manejador = (_r, res) => void res.writeHead(500).end();
    const error = (await nuevo({ codigoNoDisponible: 'FARMACIA_NO_DISPONIBLE' })
      .get('/x')
      .catch((e) => e)) as DependenciaNoDisponibleError;
    expect(error.codigo).toBe('FARMACIA_NO_DISPONIBLE');
  });

  it('el circuito se abre tras 5 fallos seguidos y deja de llamar; a los 30 s (aquí 150 ms) prueba otra vez y se cierra', async () => {
    manejador = (_r, res) => void res.writeHead(500).end();
    const cliente = nuevo();
    for (let i = 0; i < 5; i += 1) await cliente.get('/x').catch(() => undefined);
    expect(llamadas).toBe(5);
    expect(cliente.circuitoAbierto).toBe(true);

    const rechazado = await cliente.get('/x').catch((e) => e);
    expect(rechazado).toMatchObject({ codigo: 'PACIENTES_NO_DISPONIBLE', http: 424 });
    expect(llamadas).toBe(5); // no llegó al servidor

    manejador = (_r, res) => void res.writeHead(200).end('{"ok":true}');
    await new Promise((r) => setTimeout(r, 200));
    expect(await cliente.get('/x')).toEqual({ ok: true });
    expect(cliente.circuitoAbierto).toBe(false);
    expect(llamadas).toBe(6);
  });

  it('un éxito intermedio reinicia la cuenta: 4 fallos + éxito + 4 fallos no abren el circuito', async () => {
    const cliente = nuevo();
    const falla = (_r: IncomingMessage, res: ServerResponse) => void res.writeHead(500).end();
    const bien = (_r: IncomingMessage, res: ServerResponse) => void res.writeHead(200).end('{}');
    manejador = falla;
    for (let i = 0; i < 4; i += 1) await cliente.get('/x').catch(() => undefined);
    manejador = bien;
    await cliente.get('/x');
    manejador = falla;
    for (let i = 0; i < 4; i += 1) await cliente.get('/x').catch(() => undefined);
    expect(cliente.circuitoAbierto).toBe(false);
  });

  it('si la prueba de recuperación falla, el circuito vuelve a abrirse', async () => {
    manejador = (_r, res) => void res.writeHead(500).end();
    const cliente = nuevo();
    for (let i = 0; i < 5; i += 1) await cliente.get('/x').catch(() => undefined);
    await new Promise((r) => setTimeout(r, 200));
    await cliente.get('/x').catch(() => undefined);
    expect(cliente.circuitoAbierto).toBe(true);
  });
});

describe('FabricaClientesHttp', () => {
  const entorno = {
    puerto: 3002,
    databaseUrl: 'postgresql://x',
    rabbitmqUrl: '',
    corsOrigenes: [],
    clientes: [
      { prefijoEnv: 'PLATAFORMA', baseUrl: 'http://localhost:3000', timeoutMs: 500 },
      { prefijoEnv: 'PACIENTES', baseUrl: baseUrlPlaceholder(), timeoutMs: 250 },
    ],
  };
  function baseUrlPlaceholder(): string {
    return 'http://127.0.0.1:1';
  }

  it('crea un cliente por módulo destino declarado, con X-Modulo-Cliente del servicio, y lo reutiliza', async () => {
    const fabrica = new FabricaClientesHttp(
      new HttpService(axios.create()),
      new ContextoPeticionService(),
      entorno,
      MODULO,
    );
    const a = fabrica.para('PACIENTES');
    expect(fabrica.para('PACIENTES')).toBe(a);
    expect(fabrica.para('PLATAFORMA')).not.toBe(a);
    const error = await a.get('/x').catch((e) => e);
    expect(error).toMatchObject({ codigo: 'PACIENTES_NO_DISPONIBLE' });
    fabrica.onModuleDestroy();
  });

  it('un prefijo que el servicio no declara es un error de programación', () => {
    const fabrica = new FabricaClientesHttp(
      new HttpService(axios.create()),
      new ContextoPeticionService(),
      entorno,
      MODULO,
    );
    expect(() => fabrica.para('FARMACIA')).toThrow('no declara un cliente REST');
  });
});
