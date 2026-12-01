// Feature M1-008
// Prueba de contrato de S-M4-01 «Consultar productos y existencias» del lado del CONSUMIDOR (M1):
// el cliente real (`FarmaciaHttpClient` sobre el cliente HTTP de la base, con axios) contra un
// servidor HTTP simulado de M4 (`test/support/farmacia-simulada.ts`) que responde lo que dice
// `docs/contratos-integracion.md` de la raíz (que manda sobre la copia de la feature). Los campos,
// roles, cabeceras y la tabla de traducción se LEEN del documento: si el contrato cambia y el
// cliente no, esta prueba falla. Se llama `.client.contract.spec.ts` (y no `.client.contract-spec.ts`,
// como dice el plan) porque Jest solo recoge `*.spec.ts`. La espera del timeout es de 50 ms contra
// un servidor que nunca responde, y el circuito (5 fallos y 30 s) se prueba con reloj simulado en
// `test/unit/clinica/farmacia-circuito.spec.ts`.
import { HttpService } from '@nestjs/axios';
import axios from 'axios';
import { readFileSync } from 'node:fs';
import { ERRORES_GLOBALES } from '../../src/domain/errors/errores-globales';
import { DependenciaNoDisponibleError } from '../../src/domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../src/domain/errors/producto-no-encontrado.error';
import type { ConsultaDeProductos } from '../../src/domain/model/clinica/consulta-de-productos';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaClientesHttp } from '../../src/infrastructure/adapters/out/http/fabrica-clientes-http';
import { FarmaciaHttpClient } from '../../src/infrastructure/adapters/out/http/farmacia-http.client';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import {
  colgarse,
  FarmaciaSimulada,
  PRODUCTO_ANTIBIOTICO_ID,
  PRODUCTO_INEXISTENTE_ID,
  PRODUCTO_VACUNA_ID,
  productoVacuna,
  responderEstado,
  responderJson,
  type ProductoM4,
} from '../support/farmacia-simulada';
import {
  DETALLE,
  LISTA,
  leerContrato,
  leerContratoDeRaiz,
  problemasDeProducto,
  RUTA_CONTRATO_MODULO,
  RUTA_CONTRATO_RAIZ,
} from '../support/contrato-s-m4-01';
import { claimsBase, CLINICA_A, firmarToken, generarParRsa, SEDE_1 } from '../support/tokens';

const contrato = leerContratoDeRaiz();
const CORRELACION = 'c0ffee00-0000-4000-8000-000000000008';
const TOKEN = `Bearer ${firmarToken(generarParRsa(), claimsBase({ roles: ['VETERINARIO'], sedes: [SEDE_1] }))}`;
const MENSAJE_424 = ERRORES_GLOBALES.FARMACIA_NO_DISPONIBLE.mensaje;
const CONSULTA: ConsultaDeProductos = { q: 'vacuna', pagina: 1, tamanoPagina: 20 };

let m4: FarmaciaSimulada;
const fabricas: FabricaClientesHttp[] = [];
const contexto = new ContextoPeticionService();

beforeAll(async () => {
  m4 = await FarmaciaSimulada.iniciar();
});
afterAll(async () => {
  await m4.cerrar();
});
beforeEach(() => m4.reiniciar());
afterEach(() => fabricas.splice(0).forEach((f) => f.onModuleDestroy()));

/** Cliente real hacia el simulador; `timeoutMs` y `baseUrl` solo cambian en las pruebas de falla. */
function cliente(timeoutMs = 1000, baseUrl = m4.url): FarmaciaHttpClient {
  const fabrica = new FabricaClientesHttp(
    new HttpService(axios.create()),
    contexto,
    {
      puerto: 3001,
      databaseUrl: 'postgresql://x',
      rabbitmqUrl: '',
      corsOrigenes: [],
      clientes: [{ prefijoEnv: 'FARMACIA', baseUrl, timeoutMs }],
    },
    MODULO,
  );
  fabricas.push(fabrica);
  return new FarmaciaHttpClient(fabrica.para('FARMACIA'));
}

/** Ejecuta `accion` como si fuera una petición del veterinario en la sede 1. */
function enPeticion<T>(accion: () => Promise<T>): Promise<T> {
  return contexto.iniciar(
    {
      clinicaId: CLINICA_A,
      usuarioId: 'u-1',
      roles: ['VETERINARIO'],
      sedes: [SEDE_1],
      sedeActiva: SEDE_1,
      zonaHoraria: 'America/Bogota',
      correlacionId: CORRELACION,
      authorization: TOKEN,
    },
    accion,
  );
}

const buscar = (c = cliente(), consulta = CONSULTA) =>
  enPeticion(() => c.buscarProductos(consulta));
const obtener = (id = PRODUCTO_VACUNA_ID, c = cliente()) => enPeticion(() => c.obtenerProducto(id));
const falla = async (accion: Promise<unknown>) => (await accion.catch((e: unknown) => e)) as Error;

function esNoDisponible(error: unknown): void {
  expect(error).toBeInstanceOf(DependenciaNoDisponibleError);
  expect(error).toMatchObject({
    codigo: 'FARMACIA_NO_DISPONIBLE',
    http: 424,
    message: MENSAJE_424,
  });
}

describe('el contrato S-M4-01 que usa el cliente', () => {
  it('la copia del contrato en la feature es igual a la de docs/contratos-integracion.md de la raíz', () => {
    expect(leerContrato(readFileSync(RUTA_CONTRATO_MODULO, 'utf8'))).toEqual(contrato);
  });

  it('el contrato dice lo que el cliente asume: rutas, rol del veterinario, cabeceras y traducción', () => {
    expect([...contrato.endpoints.keys()]).toEqual([LISTA, DETALLE]);
    for (const endpoint of contrato.endpoints.values())
      expect(endpoint.roles).toContain('VETERINARIO');
    for (const cabecera of ['Authorization', 'X-Modulo-Cliente', 'X-Correlacion-Id', 'X-Sede-Id'])
      expect(contrato.cabeceras).toContain(cabecera);
    expect(contrato.endpoints.get(LISTA)!.parametros).toMatch(
      /`q`.*`categoria`.*`pagina`.*`tamanoPagina`/,
    );
    expect(
      contrato.endpoints.get(DETALLE)!.errores.get('404 PRODUCTO_NO_ENCONTRADO'),
    ).toBeDefined();
    expect(contrato.traduccion).toEqual([
      { proveedor: '200 con cuerpo válido', consumidor: 'Usa los datos' },
      { proveedor: '404 con `ErrorApi`', consumidor: 'Error de negocio con el mismo código' },
      {
        proveedor: 'Timeout (500 ms), 5xx, error de red, cuerpo malformado u otro 4xx',
        consumidor: '`424 FARMACIA_NO_DISPONIBLE`',
      },
    ]);
  });

  it('el simulador de M4 responde lo que dice el contrato (campos y tipos exactos, en la lista y en el detalle)', async () => {
    const campos = (endpoint: string) => contrato.endpoints.get(endpoint)!.campos;
    const sesion = { Authorization: TOKEN, 'X-Sede-Id': SEDE_1 };
    const lista = (await (
      await fetch(`${m4.url}/api/productos?q=a`, { headers: sesion })
    ).json()) as { items: ProductoM4[] };
    expect(lista.items.length).toBe(3);
    for (const item of lista.items)
      expect({
        item: item.codigo,
        problemas: problemasDeProducto(campos(LISTA), item, 'items[].'),
      }).toEqual({
        item: item.codigo,
        problemas: [],
      });
    const detalle = await (
      await fetch(`${m4.url}/api/productos/${PRODUCTO_ANTIBIOTICO_ID}`, { headers: sesion })
    ).json();
    expect(problemasDeProducto(campos(DETALLE), detalle)).toEqual([]);
  });

  it('el comprobador del contrato detecta un campo que falta, uno que sobra y un tipo equivocado', () => {
    const campos = contrato.endpoints.get(DETALLE)!.campos;
    const { precioBase: _quitado, ...sinPrecio } = productoVacuna();
    expect(problemasDeProducto(campos, sinPrecio)).toEqual(['falta precioBase']);
    expect(problemasDeProducto(campos, { ...productoVacuna(), extra: 1 })).toEqual(['sobra extra']);
    expect(
      problemasDeProducto(campos, { ...productoVacuna(), precioBase: 45000 } as unknown),
    ).toEqual(['precioBase: 45000 no es decimal']);
  });
});

describe('S-M4-01 · Historia 1: M1 consulta productos y lotes a M4', () => {
  it('Consulta exitosa: M4 responde con el producto y dos lotes → recibe precio base, categoría de impuesto, si es facturable y los lotes en orden FEFO', async () => {
    m4.productos = [
      productoVacuna({
        lotes: [
          {
            loteId: 'b1111111-1111-4111-8111-111111111111',
            codigoLote: 'L-A',
            fechaVencimiento: '2027-03-31',
            cantidadDisponible: '4.00',
          },
          {
            loteId: 'b2222222-2222-4222-8222-222222222222',
            codigoLote: 'L-B',
            fechaVencimiento: '2027-09-30',
            cantidadDisponible: '20.00',
          },
        ],
      }),
    ];
    const producto = await obtener();
    expect(producto).toMatchObject({
      productoId: PRODUCTO_VACUNA_ID,
      precioBase: '45000.00',
      categoriaImpuesto: 'EXENTO',
      facturableEnAtencion: true,
    });
    expect(producto.lotes.map((l) => l.codigoLote)).toEqual(['L-A', 'L-B']);
    expect(producto.lotes.map((l) => l.fechaVencimiento)).toEqual(['2027-03-31', '2027-09-30']);
    // Lo que devuelve M1 cumple, campo por campo, la tabla del contrato.
    expect(problemasDeProducto(contrato.endpoints.get(DETALLE)!.campos, producto)).toEqual([]);

    const lista = await buscar();
    expect(lista).toMatchObject({ pagina: 1, tamanoPagina: 20 });
    expect(lista.items).toEqual([producto]);
  });

  it('los lotes llegan en el orden de M4 (FEFO) y los de cantidad 0 o negativa se conservan al final', async () => {
    const producto = await obtener();
    expect(producto.lotes.map((l) => [l.codigoLote, l.cantidadDisponible])).toEqual([
      ['L-2027-003', '4.00'],
      ['L-2027-009', '20.00'],
      ['L-2027-001', '0.00'],
    ]);
    const negativo = await obtener(PRODUCTO_ANTIBIOTICO_ID);
    expect(negativo.existenciaSede).toBe('-2.00');
    expect(negativo.lotes[0].cantidadDisponible).toBe('-2.00');
  });

  it('Producto inexistente: M4 responde 404 PRODUCTO_NO_ENCONTRADO → informa «El producto no existe en Farmacia.» sin reintentar', async () => {
    const error = await falla(obtener(PRODUCTO_INEXISTENTE_ID));
    expect(error).toBeInstanceOf(ProductoNoEncontradoError);
    expect(error).toMatchObject({
      codigo: 'PRODUCTO_NO_ENCONTRADO',
      http: 404,
      message: 'El producto no existe en Farmacia.',
    });
    expect(m4.llamadas).toHaveLength(1);
  });

  it('M4 caído: M4 no responde a tiempo → 424 FARMACIA_NO_DISPONIBLE «Farmacia no respondió a tiempo. Intente de nuevo en unos segundos.»', async () => {
    m4.forzar = colgarse;
    const inicio = Date.now();
    esNoDisponible(await falla(obtener(PRODUCTO_VACUNA_ID, cliente(50))));
    esNoDisponible(await falla(buscar(cliente(50))));
    expect(Date.now() - inicio).toBeLessThan(3000); // cortó por timeout, no esperó a M4
    expect(MENSAJE_424).toBe('Farmacia no respondió a tiempo. Intente de nuevo en unos segundos.');
  });
});

describe('S-M4-01 · cabeceras y parámetros que envía el cliente', () => {
  it('reenvía el token del usuario, X-Sede-Id, X-Modulo-Cliente: PACIENTES y X-Correlacion-Id', async () => {
    await obtener();
    expect(m4.llamadas[0].cabeceras).toMatchObject({
      authorization: TOKEN,
      'x-sede-id': SEDE_1,
      'x-modulo-cliente': 'PACIENTES',
      'x-correlacion-id': CORRELACION,
    });
  });

  it('la búsqueda llama a GET /api/productos con q, categoria, pagina y tamanoPagina (y sin soloConExistencia)', async () => {
    await buscar(cliente(), { q: 'vac', categoria: 'VACUNA', pagina: 2, tamanoPagina: 5 });
    expect(m4.llamadas).toHaveLength(1);
    expect(m4.llamadas[0]).toMatchObject({
      metodo: 'GET',
      ruta: '/api/productos',
      query: { q: 'vac', categoria: 'VACUNA', pagina: '2', tamanoPagina: '5' },
    });
    expect(m4.llamadas[0].query).not.toHaveProperty('soloConExistencia');
  });

  it('el detalle llama a GET /api/productos/{productoId}', async () => {
    await obtener(PRODUCTO_ANTIBIOTICO_ID);
    expect(m4.llamadas[0]).toMatchObject({
      metodo: 'GET',
      ruta: `/api/productos/${PRODUCTO_ANTIBIOTICO_ID}`,
    });
  });

  it('con el rol o la sede mal, M4 responde 403 y el usuario ve FARMACIA_NO_DISPONIBLE (otro 4xx)', async () => {
    const otraSede = '99999999-9999-4999-8999-999999999999';
    const error = await falla(
      contexto.iniciar(
        {
          clinicaId: CLINICA_A,
          roles: ['VETERINARIO'],
          sedes: [SEDE_1],
          sedeActiva: otraSede,
          zonaHoraria: 'America/Bogota',
          correlacionId: CORRELACION,
          authorization: TOKEN,
        },
        () => cliente().obtenerProducto(PRODUCTO_VACUNA_ID),
      ),
    );
    esNoDisponible(error);
    expect(m4.llamadas[0].cabeceras['x-sede-id']).toBe(otraSede);
  });
});

describe('S-M4-01 · tabla «Traducción en el cliente»: todo lo que no sea 200 válido o 404 PRODUCTO_NO_ENCONTRADO es FARMACIA_NO_DISPONIBLE', () => {
  const errorApi = (codigoError: string, mensaje = 'x') => ({ codigoError, mensaje });
  const casos: Array<[string, () => void]> = [
    ['500 sin cuerpo', () => (m4.forzar = responderEstado(500))],
    ['503 con ErrorApi', () => (m4.forzar = responderJson(errorApi('ERROR_INESPERADO'), 503))],
    ['502', () => (m4.forzar = responderEstado(502, '<html>bad gateway</html>'))],
    ['400 DATOS_INVALIDOS', () => (m4.forzar = responderJson(errorApi('DATOS_INVALIDOS'), 400))],
    ['401 NO_AUTENTICADO', () => (m4.forzar = responderJson(errorApi('NO_AUTENTICADO'), 401))],
    ['403 PROHIBIDO', () => (m4.forzar = responderJson(errorApi('PROHIBIDO'), 403))],
    [
      '403 SEDE_NO_PERMITIDA',
      () => (m4.forzar = responderJson(errorApi('SEDE_NO_PERMITIDA'), 403)),
    ],
    ['409', () => (m4.forzar = responderJson(errorApi('VERSION_EN_CONFLICTO'), 409))],
    [
      '404 con otro código de error',
      () => (m4.forzar = responderJson(errorApi('RUTA_NO_ENCONTRADA'), 404)),
    ],
    ['404 sin ErrorApi', () => (m4.forzar = responderEstado(404, 'no encontrado'))],
    ['200 con JSON malformado', () => (m4.forzar = responderEstado(200, '{"items": ['))],
    ['200 sin cuerpo', () => (m4.forzar = responderEstado(200, ''))],
    ['200 con un texto que no es JSON', () => (m4.forzar = responderEstado(200, 'OK'))],
    ['200 con null', () => (m4.forzar = responderEstado(200, 'null'))],
  ];

  it.each(casos)('detalle: %s → 424 FARMACIA_NO_DISPONIBLE', async (_nombre, preparar) => {
    preparar();
    esNoDisponible(await falla(obtener()));
  });

  it.each(casos)('búsqueda: %s → 424 FARMACIA_NO_DISPONIBLE', async (_nombre, preparar) => {
    preparar();
    esNoDisponible(await falla(buscar()));
  });

  it('un 404 PRODUCTO_NO_ENCONTRADO en la búsqueda (que no tiene «no existe») también es FARMACIA_NO_DISPONIBLE', async () => {
    m4.forzar = responderJson(errorApi('PRODUCTO_NO_ENCONTRADO'), 404);
    esNoDisponible(await falla(buscar()));
  });

  it('error de red (nadie escucha) → 424 FARMACIA_NO_DISPONIBLE', async () => {
    esNoDisponible(await falla(obtener(PRODUCTO_VACUNA_ID, cliente(1000, 'http://127.0.0.1:1'))));
    esNoDisponible(await falla(buscar(cliente(1000, 'http://127.0.0.1:1'))));
  });

  it('un mensaje técnico de la falla no llega al usuario (solo el mensaje estándar)', async () => {
    m4.forzar = responderEstado(500, 'Traceback: NullPointerException en FarmaciaService');
    const error = await falla(obtener());
    expect(error.message).toBe(MENSAJE_424);
    expect(error.message).not.toMatch(/NullPointer|Traceback|http|axios/i);
  });
});

describe('S-M4-01 · casos límite: respuesta mal formada o con importes en un formato no admitido', () => {
  const con = (cambios: Record<string, unknown>) => ({ ...productoVacuna(), ...cambios });
  const sin = (campo: keyof ProductoM4) => {
    const { [campo]: _, ...resto } = productoVacuna();
    return resto;
  };
  const lote = (cambios: Record<string, unknown>) =>
    con({ lotes: [{ ...productoVacuna().lotes[0], ...cambios }] });

  const malos: Array<[string, unknown]> = [
    ['precioBase como número JSON', con({ precioBase: 45000 })],
    ['precioBase con coma decimal', con({ precioBase: '45000,00' })],
    ['precioBase con más de 2 decimales', con({ precioBase: '45000.999' })],
    ['precioBase negativo', con({ precioBase: '-1.00' })],
    ['precioBase con notación científica', con({ precioBase: '4.5e4' })],
    ['precioBase vacío', con({ precioBase: '' })],
    ['precioBase null', con({ precioBase: null })],
    ['sin precioBase', sin('precioBase')],
    ['existenciaSede como número JSON', con({ existenciaSede: 24 })],
    ['sin existenciaSede', sin('existenciaSede')],
    ['cantidadDisponible del lote como número JSON', lote({ cantidadDisponible: 4 })],
    ['fechaVencimiento imposible', lote({ fechaVencimiento: '2027-02-30' })],
    ['fechaVencimiento con hora', lote({ fechaVencimiento: '2027-03-31T00:00:00Z' })],
    ['loteId que no es uuid', lote({ loteId: '123' })],
    ['lote sin codigoLote', lote({ codigoLote: undefined })],
    ['lotes que no es una lista', con({ lotes: null })],
    ['sin lotes', sin('lotes')],
    ['productoId que no es uuid', con({ productoId: 'abc' })],
    ['categoria desconocida', con({ categoria: 'JUGUETE' })],
    ['categoriaImpuesto desconocida', con({ categoriaImpuesto: 'GRAVADO' })],
    ['facturableEnAtencion como texto', con({ facturableEnAtencion: 'true' })],
    ['sin facturableEnAtencion', sin('facturableEnAtencion')],
    ['requiereReceta null', con({ requiereReceta: null })],
    ['manejaLote como número', con({ manejaLote: 1 })],
    ['nombre vacío', con({ nombre: '' })],
    ['sin presentacion', sin('presentacion')],
    ['sin unidad', sin('unidad')],
  ];

  it.each(malos)(
    'detalle: %s → FARMACIA_NO_DISPONIBLE (nunca un valor supuesto)',
    async (_n, cuerpo) => {
      m4.forzar = responderJson(cuerpo);
      esNoDisponible(await falla(obtener()));
    },
  );

  it.each(malos)(
    'búsqueda: un elemento con %s → FARMACIA_NO_DISPONIBLE (no devuelve la lista a medias)',
    async (_n, cuerpo) => {
      m4.forzar = responderJson({
        items: [productoVacuna({ productoId: PRODUCTO_ANTIBIOTICO_ID }), cuerpo],
      });
      esNoDisponible(await falla(buscar()));
    },
  );

  it.each([
    ['sin items', {}],
    ['items que no es una lista', { items: {} }],
    ['la respuesta es una lista suelta', [productoVacuna()]],
    ['total que no es entero', { items: [], total: '3' }],
  ])('búsqueda: %s → FARMACIA_NO_DISPONIBLE', async (_n, cuerpo) => {
    m4.forzar = responderJson(cuerpo);
    esNoDisponible(await falla(buscar()));
  });

  it('una búsqueda sin coincidencias es una lista vacía, no una falla', async () => {
    m4.forzar = responderJson({ items: [] });
    expect(await buscar()).toEqual({ items: [], pagina: 1, tamanoPagina: 20 });
  });

  it('un campo de más que M4 agregue se ignora (el resultado trae solo los campos del contrato)', async () => {
    m4.forzar = responderJson({ ...productoVacuna(), costoInterno: '1.00' });
    const producto = await obtener();
    expect(producto).not.toHaveProperty('costoInterno');
    expect(problemasDeProducto(contrato.endpoints.get(DETALLE)!.campos, producto)).toEqual([]);
  });

  it('M1 no guarda copia del catálogo: cada consulta va a M4 (no hay caché)', async () => {
    await obtener();
    await obtener();
    expect(m4.llamadas).toHaveLength(2);
    m4.productos = [productoVacuna({ precioBase: '50000.00' })];
    expect((await obtener()).precioBase).toBe('50000.00'); // el precio nuevo de M4, sin copia vieja
  });
});

it('el contrato se lee del documento común de la raíz', () => {
  expect(RUTA_CONTRATO_RAIZ).toMatch(/docs[\\/]contratos-integracion\.md$/);
});
