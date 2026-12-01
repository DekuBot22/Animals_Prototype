// Feature M1-008
// E2E del proxy de productos de Farmacia: la app de M1 (guards RS256, roles, sede, validación,
// filtro de errores, caso de uso y cliente HTTP reales) contra un servidor HTTP que simula a M4
// según `docs/contratos-integracion.md`. Sin PostgreSQL ni RabbitMQ.
import request from 'supertest';
import { ERRORES_GLOBALES } from '../../src/domain/errors/errores-globales';
import { crearAppClinica, type AppClinica } from '../support/app-clinica';
import {
  colgarse,
  PRODUCTO_ANTIBIOTICO_ID,
  PRODUCTO_INEXISTENTE_ID,
  PRODUCTO_VACUNA_ID,
  responderEstado,
} from '../support/farmacia-simulada';
import { claimsBase, firmarToken, SEDE_1, SEDE_2 } from '../support/tokens';

const CORRELACION = 'c0ffee00-0000-4000-8000-000000000008';
let m1: AppClinica;

beforeAll(async () => {
  m1 = await crearAppClinica(80); // 80 ms: solo lo usan las pruebas de «M4 caído» (el servidor nunca responde)
});
afterAll(async () => {
  await m1.app.close();
  await m1.farmacia.cerrar();
});
beforeEach(() => m1.farmacia.reiniciar());

const token = (roles: string[] = ['VETERINARIO'], extra: Record<string, unknown> = {}) =>
  firmarToken(m1.par, claimsBase({ roles, sedes: [SEDE_1], ...extra }));
const get = (ruta: string, roles = ['VETERINARIO'], sede: string | null = SEDE_1) => {
  const r = request(m1.url)
    .get(ruta)
    .set('Authorization', `Bearer ${token(roles)}`);
  return sede ? r.set('X-Sede-Id', sede) : r;
};

describe('GET /api/farmacia/productos', () => {
  it('busca en Farmacia y devuelve los campos de S-M4-01 con los lotes en orden FEFO', async () => {
    const r = await get('/api/farmacia/productos?q=vacuna').expect(200);
    expect(r.body).toMatchObject({ pagina: 1, tamanoPagina: 20 });
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0]).toMatchObject({
      productoId: PRODUCTO_VACUNA_ID,
      precioBase: '45000.00',
      categoriaImpuesto: 'EXENTO',
      facturableEnAtencion: true,
      existenciaSede: '24.00',
    });
    expect(r.body.items[0].lotes.map((l: { codigoLote: string }) => l.codigoLote)).toEqual([
      'L-2027-003',
      'L-2027-009',
      'L-2027-001',
    ]);
  });

  it('reenvía a Farmacia el token del veterinario, su sede, X-Modulo-Cliente y la correlación', async () => {
    const bearer = `Bearer ${token()}`;
    await request(m1.url)
      .get('/api/farmacia/productos?q=amox&categoria=MEDICAMENTO&pagina=1&tamanoPagina=10')
      .set('Authorization', bearer)
      .set('X-Sede-Id', SEDE_1)
      .set('X-Correlacion-Id', CORRELACION)
      .expect(200);
    expect(m1.farmacia.llamadas).toHaveLength(1);
    expect(m1.farmacia.llamadas[0]).toMatchObject({
      ruta: '/api/productos',
      query: { q: 'amox', categoria: 'MEDICAMENTO', pagina: '1', tamanoPagina: '10' },
      cabeceras: {
        authorization: bearer,
        'x-sede-id': SEDE_1,
        'x-modulo-cliente': 'PACIENTES',
        'x-correlacion-id': CORRELACION,
      },
    });
  });

  it('el filtro por categoría llega a Farmacia y la lista puede venir vacía', async () => {
    const r = await get('/api/farmacia/productos?q=jeringa&categoria=VACUNA').expect(200);
    expect(r.body.items).toEqual([]);
  });

  it.each([
    ['sin q', '/api/farmacia/productos'],
    ['q de un carácter', '/api/farmacia/productos?q=a'],
    ['q en blanco', '/api/farmacia/productos?q=%20%20'],
    [
      'categoría que no se usa en la atención',
      '/api/farmacia/productos?q=pienso&categoria=ALIMENTO',
    ],
    ['página 0', '/api/farmacia/productos?q=va&pagina=0'],
    ['tamaño de página mayor que 100', '/api/farmacia/productos?q=va&tamanoPagina=101'],
    ['un parámetro que no existe', '/api/farmacia/productos?q=va&soloConExistencia=true'],
  ])('%s → 400 DATOS_INVALIDOS y no se llama a Farmacia', async (_n, ruta) => {
    const r = await get(ruta).expect(400);
    expect(r.body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      mensaje: ERRORES_GLOBALES.DATOS_INVALIDOS.mensaje,
    });
    expect(m1.farmacia.llamadas).toEqual([]);
  });
});

describe('GET /api/farmacia/productos/{productoId}', () => {
  it('Consulta exitosa: el producto con precio base, categoría de impuesto, facturable y lotes FEFO', async () => {
    const r = await get(`/api/farmacia/productos/${PRODUCTO_VACUNA_ID}`).expect(200);
    expect(r.body).toMatchObject({
      productoId: PRODUCTO_VACUNA_ID,
      precioBase: '45000.00',
      categoriaImpuesto: 'EXENTO',
      facturableEnAtencion: true,
    });
    expect(r.body.lotes).toHaveLength(3);
    expect(Object.keys(r.body).sort()).toEqual(
      [
        'productoId',
        'codigo',
        'nombre',
        'presentacion',
        'categoria',
        'unidad',
        'requiereReceta',
        'facturableEnAtencion',
        'manejaLote',
        'precioBase',
        'categoriaImpuesto',
        'existenciaSede',
        'lotes',
      ].sort(),
    );
  });

  it('existencia negativa y lote con cantidad negativa se informan tal cual (con advertencia en la pantalla)', async () => {
    const r = await get(`/api/farmacia/productos/${PRODUCTO_ANTIBIOTICO_ID}`).expect(200);
    expect(r.body.existenciaSede).toBe('-2.00');
    expect(r.body.lotes[0].cantidadDisponible).toBe('-2.00');
  });

  it('Producto inexistente: 404 PRODUCTO_NO_ENCONTRADO «El producto no existe en Farmacia.» y una sola llamada', async () => {
    const r = await get(`/api/farmacia/productos/${PRODUCTO_INEXISTENTE_ID}`).expect(404);
    expect(r.body).toMatchObject({
      codigoError: 'PRODUCTO_NO_ENCONTRADO',
      mensaje: 'El producto no existe en Farmacia.',
    });
    expect(m1.farmacia.llamadas).toHaveLength(1);
  });

  it('un identificador que no es UUID es PRODUCTO_NO_ENCONTRADO sin molestar a Farmacia', async () => {
    const r = await get('/api/farmacia/productos/no-es-un-uuid').expect(404);
    expect(r.body.codigoError).toBe('PRODUCTO_NO_ENCONTRADO');
    expect(m1.farmacia.llamadas).toEqual([]);
  });
});

describe('roles y sede', () => {
  it.each(['/api/farmacia/productos?q=vacuna', `/api/farmacia/productos/${PRODUCTO_VACUNA_ID}`])(
    '%s: sin token → 401 NO_AUTENTICADO',
    async (ruta) => {
      const r = await request(m1.url).get(ruta).set('X-Sede-Id', SEDE_1).expect(401);
      expect(r.body.codigoError).toBe('NO_AUTENTICADO');
    },
  );

  it.each([['RECEPCIONISTA'], ['CAJERO'], ['AUX_FARMACIA'], ['ADMIN_CLINICA']])(
    'solo el VETERINARIO usa el proxy: %s → 403 PROHIBIDO y no se llama a Farmacia',
    async (rol) => {
      for (const ruta of [
        '/api/farmacia/productos?q=vacuna',
        `/api/farmacia/productos/${PRODUCTO_VACUNA_ID}`,
      ]) {
        const r = await get(ruta, [rol]).expect(403);
        expect(r.body.codigoError).toBe('PROHIBIDO');
      }
      expect(m1.farmacia.llamadas).toEqual([]);
    },
  );

  it('sin X-Sede-Id → 403 SEDE_NO_PERMITIDA', async () => {
    const r = await get('/api/farmacia/productos?q=vacuna', ['VETERINARIO'], null).expect(403);
    expect(r.body.codigoError).toBe('SEDE_NO_PERMITIDA');
    expect(m1.farmacia.llamadas).toEqual([]);
  });

  it('una sede que no es del usuario → 403 SEDE_NO_PERMITIDA', async () => {
    const r = await get(
      `/api/farmacia/productos/${PRODUCTO_VACUNA_ID}`,
      ['VETERINARIO'],
      SEDE_2,
    ).expect(403);
    expect(r.body.codigoError).toBe('SEDE_NO_PERMITIDA');
    expect(m1.farmacia.llamadas).toEqual([]);
  });
});

describe('M4 caído (FARMACIA_NO_DISPONIBLE)', () => {
  const MENSAJE = 'Farmacia no respondió a tiempo. Intente de nuevo en unos segundos.';

  // Una consulta buena reinicia la cuenta de fallos seguidos: las pruebas no se heredan fallos
  // (el circuito es uno por app) y ninguna llega a abrirlo.
  afterEach(async () => {
    m1.farmacia.reiniciar();
    await get(`/api/farmacia/productos/${PRODUCTO_VACUNA_ID}`).expect(200);
  });

  it('M4 no responde a tiempo → 424 con el mensaje de la spec (la pantalla puede seguir con los servicios)', async () => {
    m1.farmacia.forzar = colgarse;
    const r = await get(`/api/farmacia/productos/${PRODUCTO_VACUNA_ID}`).expect(424);
    expect(r.body).toMatchObject({ codigoError: 'FARMACIA_NO_DISPONIBLE', mensaje: MENSAJE });
    expect(r.body.correlacionId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('M4 con error 5xx → 424 en la búsqueda y en el detalle, con el mensaje estándar y sin datos técnicos', async () => {
    m1.farmacia.forzar = responderEstado(500, 'java.lang.NullPointerException at Farmacia.java:77');
    for (const ruta of [
      '/api/farmacia/productos?q=vacuna',
      `/api/farmacia/productos/${PRODUCTO_VACUNA_ID}`,
    ]) {
      const r = await get(ruta).expect(424);
      expect(r.body).toMatchObject({ codigoError: 'FARMACIA_NO_DISPONIBLE', mensaje: MENSAJE });
      expect(JSON.stringify(r.body)).not.toMatch(/NullPointer|Farmacia\.java|stack/i);
    }
  });

  it('respuesta mal formada de M4 (precio como número) → 424, nunca un precio supuesto', async () => {
    m1.farmacia.productos = [
      { ...m1.farmacia.productos[0], precioBase: 45000 as unknown as string },
    ];
    const r = await get('/api/farmacia/productos?q=vacuna').expect(424);
    expect(r.body.codigoError).toBe('FARMACIA_NO_DISPONIBLE');
    expect(JSON.stringify(r.body)).not.toContain('45000');
  });
});

// El circuito es del cliente (uno por app): esta prueba arranca su propia app para no heredar los
// fallos de las anteriores.
describe('circuit breaker de M4 (NFR-001)', () => {
  let propia: AppClinica;
  beforeAll(async () => {
    propia = await crearAppClinica(80);
  });
  afterAll(async () => {
    await propia.app.close();
    await propia.farmacia.cerrar();
  });

  it('con 5 fallos seguidos el circuito se abre: la 6.ª consulta responde 424 sin llamar a M4', async () => {
    const consultar = () =>
      request(propia.url)
        .get('/api/farmacia/productos?q=vacuna')
        .set(
          'Authorization',
          `Bearer ${firmarToken(propia.par, claimsBase({ roles: ['VETERINARIO'], sedes: [SEDE_1] }))}`,
        )
        .set('X-Sede-Id', SEDE_1);
    propia.farmacia.forzar = responderEstado(503);
    for (let i = 0; i < 5; i += 1) await consultar().expect(424);
    expect(propia.farmacia.llamadas).toHaveLength(5);
    propia.farmacia.forzar = undefined; // M4 se recupera, pero el circuito sigue abierto hasta los 30 s
    const r = await consultar().expect(424);
    expect(r.body.codigoError).toBe('FARMACIA_NO_DISPONIBLE');
    expect(propia.farmacia.llamadas).toHaveLength(5);
  });
});

describe('OpenAPI (T020)', () => {
  it('documenta los dos endpoints con rol, cabeceras y errores', async () => {
    const doc = (await request(m1.url).get('/docs-json').expect(200)).body;
    const lista = doc.paths['/api/farmacia/productos'].get;
    const detalle = doc.paths['/api/farmacia/productos/{productoId}'].get;
    expect(lista.description).toContain('VETERINARIO');
    expect(detalle.description).toContain('PRODUCTO_NO_ENCONTRADO');
    for (const operacion of [lista, detalle]) {
      expect(Object.keys(operacion.responses)).toEqual(
        expect.arrayContaining(['200', '401', '403', '424']),
      );
      expect(operacion.security).toBeDefined();
    }
    expect(lista.responses['400']).toBeDefined();
    expect(detalle.responses['404']).toBeDefined();
    const cabeceras = [...(lista.parameters ?? []), ...(detalle.parameters ?? [])].map(
      (p: { name: string }) => p.name,
    );
    expect(cabeceras).toEqual(expect.arrayContaining(['X-Sede-Id', 'X-Correlacion-Id']));
    expect(doc.components.schemas.ProductoDisponibleDto.properties).toHaveProperty('lotes');
  });
});
