// Feature M1-008
// T010 y T021 (NFR-001, FR-002): el timeout de 500 ms y el circuit breaker del cliente de Farmacia,
// con la configuración REAL (`FARMACIA_TIMEOUT_MS` = 500 por defecto, 5 fallos seguidos, 30 s) y
// SIN esperas reales: el transporte HTTP es un doble y el tiempo lo mueve el reloj simulado de
// Jest. Así la prueba comprueba lo mismo a cualquier hora y en cualquier máquina (lección 4).
import { HttpService } from '@nestjs/axios';
import type { AxiosRequestConfig, AxiosResponse } from 'axios';
import { Observable, of, throwError } from 'rxjs';
import { DependenciaNoDisponibleError } from '../../../src/domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaClientesHttp } from '../../../src/infrastructure/adapters/out/http/fabrica-clientes-http';
import { FarmaciaHttpClient } from '../../../src/infrastructure/adapters/out/http/farmacia-http.client';
import { parsearEntorno } from '../../../src/infrastructure/config/entorno';
import { MODULO } from '../../../src/infrastructure/config/modulo.config';
import { PRODUCTO_VACUNA_ID, productoVacuna } from '../../support/farmacia-simulada';
import { claimsBase, CLINICA_A, firmarToken, generarParRsa, SEDE_1 } from '../../support/tokens';

const entorno = parsearEntorno(
  {
    DATABASE_URL: 'postgresql://x:x@localhost:5432/x',
    PLATAFORMA_JWKS_URL: 'http://localhost:1/jwks.json',
    FARMACIA_BASE_URL: 'http://farmacia.invalida:3004/',
  },
  MODULO,
);

type Respuesta = { status: number; data: string };
const ok = (cuerpo: unknown): Respuesta => ({ status: 200, data: JSON.stringify(cuerpo) });
const caida: Respuesta = { status: 503, data: '' };
const noExiste: Respuesta = {
  status: 404,
  data: JSON.stringify({ codigoError: 'PRODUCTO_NO_ENCONTRADO', mensaje: 'x' }),
};

let respuestas: Array<Respuesta | Error>;
let peticiones: AxiosRequestConfig[];
let fabrica: FabricaClientesHttp;
let cliente: FarmaciaHttpClient;

const http = {
  request: (config: AxiosRequestConfig): Observable<AxiosResponse> => {
    peticiones.push(config);
    const siguiente = respuestas.shift() ?? caida;
    return siguiente instanceof Error
      ? throwError(() => siguiente)
      : of({ ...siguiente, headers: {}, statusText: '', config: {} } as AxiosResponse);
  },
} as unknown as HttpService;

beforeEach(() => {
  jest.useFakeTimers();
  respuestas = [];
  peticiones = [];
  fabrica = new FabricaClientesHttp(http, new ContextoPeticionService(), entorno, MODULO);
  cliente = new FarmaciaHttpClient(fabrica.para('FARMACIA'));
});
afterEach(() => {
  fabrica.onModuleDestroy();
  jest.useRealTimers();
});

const consultar = () => cliente.obtenerProducto(PRODUCTO_VACUNA_ID);
const falla = async (p: Promise<unknown>) => (await p.catch((e: unknown) => e)) as Error;

async function fallarVeces(n: number): Promise<void> {
  for (let i = 0; i < n; i += 1) {
    respuestas.push(caida);
    await falla(consultar());
  }
}

describe('configuración del cliente de Farmacia', () => {
  it('sin FARMACIA_TIMEOUT_MS el tiempo de espera es de 500 ms y la URL no lleva barra final', () => {
    expect(entorno.clientes).toEqual([
      { prefijoEnv: 'FARMACIA', baseUrl: 'http://farmacia.invalida:3004', timeoutMs: 500 },
    ]);
  });

  it('FARMACIA_TIMEOUT_MS cambia el tiempo de espera; un valor inválido hace fallar el arranque', () => {
    const base = {
      DATABASE_URL: 'postgresql://x:x@localhost:5432/x',
      PLATAFORMA_JWKS_URL: 'http://localhost:1/jwks.json',
      FARMACIA_BASE_URL: 'http://localhost:3004',
    };
    expect(
      parsearEntorno({ ...base, FARMACIA_TIMEOUT_MS: '300' }, MODULO).clientes[0].timeoutMs,
    ).toBe(300);
    expect(() => parsearEntorno({ ...base, FARMACIA_TIMEOUT_MS: 'lento' }, MODULO)).toThrow(
      /FARMACIA_TIMEOUT_MS/,
    );
    expect(() => parsearEntorno({ ...base, FARMACIA_BASE_URL: '' }, MODULO)).toThrow(
      /FARMACIA_BASE_URL/,
    );
  });

  it('cada petición a M4 lleva timeout de 500 ms, el método y la URL del contrato', async () => {
    respuestas.push(ok(productoVacuna()));
    await consultar();
    expect(peticiones).toHaveLength(1);
    expect(peticiones[0]).toMatchObject({
      method: 'GET',
      url: `http://farmacia.invalida:3004/api/productos/${PRODUCTO_VACUNA_ID}`,
      timeout: 500,
    });
  });

  it('el token, la sede, el módulo y la correlación del usuario viajan en la petición', async () => {
    const contexto = new ContextoPeticionService();
    const propia = new FabricaClientesHttp(http, contexto, entorno, MODULO);
    const token = `Bearer ${firmarToken(generarParRsa(), claimsBase({ roles: ['VETERINARIO'] }))}`;
    respuestas.push(ok(productoVacuna()));
    await contexto.iniciar(
      {
        clinicaId: CLINICA_A,
        roles: ['VETERINARIO'],
        sedes: [SEDE_1],
        sedeActiva: SEDE_1,
        zonaHoraria: 'America/Bogota',
        correlacionId: 'c0ffee00-0000-4000-8000-000000000008',
        authorization: token,
      },
      () => new FarmaciaHttpClient(propia.para('FARMACIA')).obtenerProducto(PRODUCTO_VACUNA_ID),
    );
    expect(peticiones[0].headers).toMatchObject({
      Authorization: token,
      'X-Sede-Id': SEDE_1,
      'X-Modulo-Cliente': 'PACIENTES',
      'X-Correlacion-Id': 'c0ffee00-0000-4000-8000-000000000008',
    });
    propia.onModuleDestroy();
  });
});

describe('timeout de M4 (T010)', () => {
  it('un error de timeout del transporte (axios ECONNABORTED a los 500 ms) es FARMACIA_NO_DISPONIBLE', async () => {
    respuestas.push(
      Object.assign(new Error('timeout of 500ms exceeded'), { code: 'ECONNABORTED' }),
    );
    const error = await falla(consultar());
    expect(error).toBeInstanceOf(DependenciaNoDisponibleError);
    expect(error).toMatchObject({ codigo: 'FARMACIA_NO_DISPONIBLE', http: 424 });
  });

  it('si el transporte nunca responde, el breaker corta a los 750 ms (500 ms + 250 ms de margen) y no se queda esperando', async () => {
    const colgado = {
      request: () => new Observable<AxiosResponse>(() => undefined),
    } as unknown as HttpService;
    const propia = new FabricaClientesHttp(colgado, new ContextoPeticionService(), entorno, MODULO);
    const sinRespuesta = new FarmaciaHttpClient(propia.para('FARMACIA'));
    const resultado = falla(sinRespuesta.obtenerProducto(PRODUCTO_VACUNA_ID));
    await jest.advanceTimersByTimeAsync(749);
    let terminada = false;
    void resultado.then(() => (terminada = true));
    await Promise.resolve();
    expect(terminada).toBe(false);
    await jest.advanceTimersByTimeAsync(2);
    expect(await resultado).toMatchObject({ codigo: 'FARMACIA_NO_DISPONIBLE', http: 424 });
    propia.onModuleDestroy();
  });
});

describe('circuit breaker de M4 (T021, NFR-001)', () => {
  it('con 4 fallos seguidos sigue llamando a M4; al quinto el circuito se abre', async () => {
    await fallarVeces(4);
    expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(false);
    await fallarVeces(1);
    expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(true);
    expect(peticiones).toHaveLength(5);
  });

  it('con el circuito abierto responde 424 FARMACIA_NO_DISPONIBLE sin llamar a M4', async () => {
    await fallarVeces(5);
    respuestas.push(ok(productoVacuna())); // aunque M4 ya se haya recuperado, todavía no se le pregunta
    const error = await falla(consultar());
    expect(error).toMatchObject({ codigo: 'FARMACIA_NO_DISPONIBLE', http: 424 });
    expect(peticiones).toHaveLength(5);
  });

  it('a los 30 s prueba de nuevo: si M4 responde, el circuito se cierra y vuelve a consultar con normalidad', async () => {
    await fallarVeces(5);
    await jest.advanceTimersByTimeAsync(29_999);
    expect((await falla(consultar())) as Error).toMatchObject({ codigo: 'FARMACIA_NO_DISPONIBLE' });
    expect(peticiones).toHaveLength(5); // a los 29,999 s sigue cerrado el paso

    await jest.advanceTimersByTimeAsync(1);
    respuestas.push(ok(productoVacuna()), ok(productoVacuna()));
    expect((await consultar()).productoId).toBe(PRODUCTO_VACUNA_ID);
    expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(false);
    await consultar();
    expect(peticiones).toHaveLength(7);
  });

  it('si la prueba de los 30 s falla, el circuito vuelve a abrirse otros 30 s', async () => {
    await fallarVeces(5);
    await jest.advanceTimersByTimeAsync(30_000);
    respuestas.push(caida);
    await falla(consultar());
    expect(peticiones).toHaveLength(6);
    expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(true);
    await falla(consultar());
    expect(peticiones).toHaveLength(6);
    await jest.advanceTimersByTimeAsync(30_000);
    respuestas.push(ok(productoVacuna()));
    await consultar();
    expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(false);
  });

  it('un éxito reinicia la cuenta: 4 fallos + éxito + 4 fallos no abren el circuito', async () => {
    await fallarVeces(4);
    respuestas.push(ok(productoVacuna()));
    await consultar();
    await fallarVeces(4);
    expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(false);
  });

  it('un producto inexistente (404 PRODUCTO_NO_ENCONTRADO) no cuenta para el circuito', async () => {
    for (let i = 0; i < 10; i += 1) {
      respuestas.push(noExiste);
      expect(await falla(consultar())).toBeInstanceOf(ProductoNoEncontradoError);
    }
    expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(false);
    expect(peticiones).toHaveLength(10);
  });

  it('una respuesta mal formada sí cuenta como fallo (un 200 fuera del contrato no es un éxito)', async () => {
    for (let i = 0; i < 5; i += 1) {
      respuestas.push(ok({ ...productoVacuna(), precioBase: 45000 }));
      await falla(consultar());
    }
    expect(fabrica.para('FARMACIA').circuitoAbierto).toBe(true);
  });

  it('el circuito es uno por módulo destino: lo comparten la búsqueda y el detalle', async () => {
    await fallarVeces(5);
    const error = await falla(cliente.buscarProductos({ q: 'va', pagina: 1, tamanoPagina: 20 }));
    expect(error).toMatchObject({ codigo: 'FARMACIA_NO_DISPONIBLE' });
    expect(peticiones).toHaveLength(5);
  });
});
