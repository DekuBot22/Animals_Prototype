// Feature M4-006
// Prueba de contrato de S-M4-01 «Consultar productos y existencias», del lado del PROVEEDOR (M4): la
// app de M4 con los módulos REALES de catálogo e inventario (guards RS256, guard de sede, filtro de
// errores, casos de uso) y el acceso a datos en memoria. Es solo de consulta. Los campos, tipos,
// roles, errores y cabeceras esperados se LEEN de `docs/contratos-integracion.md` (raíz del
// monorrepo, que manda sobre la copia de la feature): si el contrato cambia y el servicio no, esta
// prueba falla. Se llama `.contract.spec.ts` (y no `.contract-spec.ts`, como dice el plan) porque
// Jest solo recoge `*.spec.ts`. El último bloque reproduce las reglas con que el consumidor real
// (M1-008, `producto-disponible.ts` de M1) valida lo que recibe, para que M4 no responda algo que M1
// rechazaría.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { crearAppInventario, type AppInventario } from '../support/app-inventario';
import { EscenarioProductos, lote } from '../support/escenario-s-m4-01';
import { RAIZ } from '../support/fuentes';
import { SEDE_1 } from '../support/tokens';

// ---------------------------------------------------------------------------------------------
// El contrato, leído del documento
// ---------------------------------------------------------------------------------------------
const RUTA_CONTRATO_RAIZ = join(RAIZ, '..', 'docs', 'contratos-integracion.md');
const RUTA_CONTRATO_MODULO = join(
  RAIZ,
  'features/006-consultar-productos-y-existencias/2-technical/contracts/S-M4-01-consultar-productos-y-existencias.md',
);
const LISTA = 'GET /api/productos';
const DETALLE = 'GET /api/productos/{productoId}';

interface ContratoEndpoint {
  roles: string[];
  parametros: string;
  /** `items[].codigo` en la lista; en el detalle, `codigo` (se completa con «mismos campos de un item»). */
  campos: Map<string, string>;
  errores: Map<string, { http: number; codigoError: string; cuando: string }>;
}
interface Contrato {
  cabeceras: string;
  endpoints: Map<string, ContratoEndpoint>;
}

function seccionDelServicio(texto: string): string {
  // En el documento común es un encabezado `###`; en la copia del módulo, un `##`.
  const encabezado = /^(#{2,3}) `S-M4-01` Consultar productos y existencias$/m.exec(texto);
  expect(encabezado).not.toBeNull();
  const inicio = encabezado!.index;
  const nivel = encabezado![1].length;
  const resto = texto.slice(inicio + encabezado![0].length);
  const fin = resto.search(new RegExp(`\\n#{2,${nivel}} (?!#)`));
  return texto.slice(inicio, fin >= 0 ? inicio + encabezado![0].length + fin : texto.length);
}

function leerContrato(texto: string): Contrato {
  const seccion = seccionDelServicio(texto);
  const endpoints = new Map<string, ContratoEndpoint>();
  for (const bloque of seccion.split(/\n#{3,4} (?=`GET )/).slice(1)) {
    const titulo = bloque.split('\n', 1)[0].replace(/`/g, '').trim();
    const endpoint: ContratoEndpoint = {
      roles: [...(/- \*\*Roles\*\*: (.+)/.exec(bloque)?.[1] ?? '').matchAll(/`([^`]+)`/g)].map(
        (m) => m[1],
      ),
      parametros: /- \*\*Parámetros\*\*: (.+)/.exec(bloque)?.[1] ?? '',
      campos: new Map(),
      errores: new Map(),
    };
    const [respuesta, errores] = bloque.split('**Errores**');
    for (const fila of respuesta.split('\n')) {
      const m = /^\| ([\w[\]., ]+) \| (.+?) \|$/.exec(fila);
      if (m && m[1] !== 'Campo')
        endpoint.campos.set(m[1].trim(), m[2].replace(/\\\|/g, '|').trim());
    }
    for (const fila of (errores ?? '').split('\n')) {
      const m = /^\| (\d{3}) \| `(\w+)` \| (.+) \|$/.exec(fila);
      if (m)
        endpoint.errores.set(`${m[1]} ${m[2]}`, {
          http: Number(m[1]),
          codigoError: m[2],
          cuando: m[3].trim(),
        });
    }
    endpoints.set(titulo, endpoint);
  }
  // «(mismos campos de un item)»: el detalle trae los campos de `items[]` sin el prefijo.
  const lista = endpoints.get(LISTA);
  const detalle = endpoints.get(DETALLE);
  if (lista && detalle && /mismos campos de un item/.test(seccion)) {
    detalle.campos.clear();
    for (const [campo, tipo] of lista.campos)
      if (campo.startsWith('items[].')) detalle.campos.set(campo.slice('items[].'.length), tipo);
  }
  return { cabeceras: /- \*\*Cabeceras\*\*: (.+)/.exec(seccion)?.[1] ?? '', endpoints };
}

const contrato = leerContrato(readFileSync(RUTA_CONTRATO_RAIZ, 'utf8'));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL = /^-?\d+\.\d{2}$/;

function cumpleTipo(tipo: string, valor: unknown): boolean {
  if (tipo === 'uuid') return typeof valor === 'string' && UUID.test(valor);
  if (tipo === 'string') return typeof valor === 'string';
  if (tipo === 'boolean') return typeof valor === 'boolean';
  if (tipo.startsWith('decimal')) return typeof valor === 'string' && DECIMAL.test(valor);
  if (tipo.startsWith('enum')) {
    const valores = [...tipo.matchAll(/`(\w+)`/g)].map((m) => m[1]);
    return (
      typeof valor === 'string' &&
      (valores.length > 0 ? valores.includes(valor) : /^[A-Z_]+$/.test(valor))
    );
  }
  if (tipo.startsWith('{')) {
    // `{loteId, codigoLote, fechaVencimiento, cantidadDisponible} de la sede...`: lista de objetos.
    const claves = /^\{([^}]*)\}/.exec(tipo)![1].split(/,\s*/);
    return (
      Array.isArray(valor) &&
      valor.every((l) => {
        const o = l as Record<string, unknown>;
        return (
          l !== null &&
          typeof l === 'object' &&
          Object.keys(o).sort().join() === [...claves].sort().join() &&
          cumpleTipo('uuid', o.loteId) &&
          typeof o.codigoLote === 'string' &&
          typeof o.fechaVencimiento === 'string' &&
          FECHA.test(o.fechaVencimiento) &&
          cumpleTipo('decimal', o.cantidadDisponible)
        );
      })
    );
  }
  throw new Error(`Tipo de contrato sin regla en la prueba: ${tipo}`);
}

/** Problemas de un producto (item o detalle) frente a los campos del contrato: exactos, con su tipo. */
function problemasDeProducto(
  campos: Map<string, string>,
  producto: unknown,
  prefijo = '',
): string[] {
  if (producto === null || typeof producto !== 'object') return ['no es un objeto'];
  const cuerpo = producto as Record<string, unknown>;
  const esperados = new Map(
    [...campos]
      .filter(([c]) => (prefijo ? c.startsWith(prefijo) : !c.startsWith('items[]')))
      // `lotes[]` en el contrato es la lista `lotes` del cuerpo.
      .map(([c, t]) => [(prefijo ? c.slice(prefijo.length) : c).replace(/\[\]$/, ''), t] as const),
  );
  const problemas: string[] = [];
  for (const [campo, tipo] of esperados) {
    if (!(campo in cuerpo)) problemas.push(`falta ${campo}`);
    else if (!cumpleTipo(tipo, cuerpo[campo]))
      problemas.push(`${campo}: ${JSON.stringify(cuerpo[campo])} no es ${tipo}`);
  }
  for (const campo of Object.keys(cuerpo))
    if (!esperados.has(campo)) problemas.push(`sobra ${campo}`);
  return problemas;
}

// ---------------------------------------------------------------------------------------------
let m4: AppInventario;
let e: EscenarioProductos;
beforeAll(async () => {
  m4 = await crearAppInventario();
  e = await EscenarioProductos.crear(m4);
  await e.entrar(e.amoxicilina, lote('60', 'AMX-B', '2027-03-31')).expect(201);
  await e.entrar(e.amoxicilina, lote('20', 'AMX-A', '2026-12-31')).expect(201);
  e.sembrar(e.amoxicilina, 'AMX-CERO', '2026-12-10', '0.00');
  e.sembrar(e.amoxicilina, 'AMX-VIEJO', '2026-12-03', '9.00');
  await e.entrar(e.gasas, {}).expect(201); // sin lote: SIN-LOTE
  e.sembrar(e.vacuna, 'VAC-NEG', '2027-01-31', '-2.00'); // existencia negativa
});
afterAll(async () => {
  await m4.app.close();
});

const token = (rol = 'VETERINARIO') => e.token([rol]);
const vacio = new Map<string, string>();
const camposDe = (endpoint: string) => contrato.endpoints.get(endpoint)?.campos ?? vacio;

describe('Contrato S-M4-01: el documento de integración y la copia del módulo coinciden', () => {
  it('la copia de features/006/.../contracts tiene los mismos endpoints, campos, roles, parámetros y errores', () => {
    expect(leerContrato(readFileSync(RUTA_CONTRATO_MODULO, 'utf8'))).toEqual(contrato);
  });

  it('el documento define los dos endpoints con los roles, parámetros, campos y errores que el servicio implementa', () => {
    expect([...contrato.endpoints.keys()]).toEqual([LISTA, DETALLE]);
    for (const endpoint of contrato.endpoints.values())
      expect(endpoint.roles).toEqual(['VETERINARIO', 'CAJERO', 'AUX_FARMACIA', 'ADMIN_CLINICA']);
    for (const cabecera of ['Authorization', 'X-Modulo-Cliente', 'X-Correlacion-Id', 'X-Sede-Id'])
      expect(contrato.cabeceras).toContain(cabecera);
    expect(contrato.endpoints.get(LISTA)!.parametros).toMatch(
      /`q`.*`categoria`.*`soloConExistencia`.*`pagina`.*`tamanoPagina`/,
    );
    expect([...camposDe(LISTA).keys()]).toEqual([
      'items[].productoId',
      'items[].codigo',
      'items[].nombre',
      'items[].presentacion',
      'items[].categoria',
      'items[].unidad',
      'items[].requiereReceta',
      'items[].facturableEnAtencion',
      'items[].manejaLote',
      'items[].precioBase',
      'items[].categoriaImpuesto',
      'items[].existenciaSede',
      'items[].lotes[]',
    ]);
    expect([...camposDe(DETALLE).keys()]).toEqual(
      [...camposDe(LISTA).keys()].map((c) => c.replace('items[].', '')),
    );
    expect([...contrato.endpoints.get(LISTA)!.errores.keys()]).toEqual([
      '400 DATOS_INVALIDOS',
      '401 NO_AUTENTICADO',
      '403 PROHIBIDO',
      '403 SEDE_NO_PERMITIDA',
    ]);
    expect([...contrato.endpoints.get(DETALLE)!.errores.keys()]).toEqual([
      '404 PRODUCTO_NO_ENCONTRADO',
      '401 NO_AUTENTICADO',
      '403 PROHIBIDO',
      '403 SEDE_NO_PERMITIDA',
    ]);
  });

  it('la prueba detecta un campo que falta, uno que sobra y un tipo equivocado (no es vacía)', async () => {
    const d = (await e.get(`/api/productos/${e.amoxicilina}`, token()).expect(200)).body;
    expect(problemasDeProducto(camposDe(DETALLE), d)).toEqual([]);
    const { precioBase: _quitado, ...sinPrecio } = d;
    expect(problemasDeProducto(camposDe(DETALLE), sinPrecio)).toEqual(['falta precioBase']);
    expect(problemasDeProducto(camposDe(DETALLE), { ...d, extra: 1 })).toEqual(['sobra extra']);
    expect(problemasDeProducto(camposDe(DETALLE), { ...d, precioBase: 1500.5 })).toEqual([
      'precioBase: 1500.5 no es decimal',
    ]);
    const sinFecha = { ...d, lotes: [{ ...d.lotes[0], fechaVencimiento: null }] };
    expect(problemasDeProducto(camposDe(DETALLE), sinFecha)).toHaveLength(1);
    const conExtra = { ...d, lotes: [{ ...d.lotes[0], vencido: false }] };
    expect(problemasDeProducto(camposDe(DETALLE), conExtra)).toHaveLength(1);
  });
});

describe('Contrato S-M4-01: cada endpoint responde los campos, tipos y errores del contrato (SC-001)', () => {
  it('GET /api/productos: exactamente los campos y tipos del contrato en cada item (con lotes, sin lote, existencia negativa, lote en 0) y la paginación estándar', async () => {
    const r = await e.get('/api/productos', token()).expect(200);
    expect(Object.keys(r.body).sort()).toEqual(['items', 'pagina', 'tamanoPagina', 'total']);
    expect(r.body).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 3 });
    expect(r.body.items).toHaveLength(3);
    for (const item of r.body.items)
      expect({
        item: item.codigo,
        problemas: problemasDeProducto(camposDe(LISTA), item, 'items[].'),
      }).toEqual({
        item: item.codigo,
        problemas: [],
      });
    const por = (c: string) => r.body.items.find((i: { codigo: string }) => i.codigo === c);
    expect(por('AMX-250').lotes.map((l: { codigoLote: string }) => l.codigoLote)).toEqual([
      'AMX-A',
      'AMX-B',
      'AMX-CERO',
    ]);
    expect(por('GAS-01')).toMatchObject({ existenciaSede: '100.00', lotes: [] });
    expect(por('VAC-RAB')).toMatchObject({ existenciaSede: '-2.00' });
    expect(por('VAC-RAB').lotes[0].cantidadDisponible).toBe('-2.00');
  });

  it('GET /api/productos/{productoId}: exactamente los campos y tipos (con lotes, sin lote, existencia negativa)', async () => {
    for (const id of [e.amoxicilina, e.gasas, e.vacuna]) {
      const r = await e.get(`/api/productos/${id}`, token()).expect(200);
      expect(problemasDeProducto(camposDe(DETALLE), r.body)).toEqual([]);
      expect(r.body.productoId).toBe(id);
    }
  });

  it('el detalle responde lo mismo que el item de la lista, y los importes y cantidades son texto decimal', async () => {
    const lista = (await e.get('/api/productos', token()).expect(200)).body.items;
    for (const item of lista) {
      const d = await e.get(`/api/productos/${item.productoId}`, token()).expect(200);
      expect(d.body).toEqual(item);
      expect(typeof item.precioBase).toBe('string');
      expect(typeof item.existenciaSede).toBe('string');
    }
  });

  it('lotes: nunca incluye vencidos; los de cantidad 0 o negativa van al final', async () => {
    const d = (await e.get(`/api/productos/${e.amoxicilina}`, token()).expect(200)).body;
    expect(d.lotes.map((l: { codigoLote: string }) => l.codigoLote)).not.toContain('AMX-VIEJO');
    expect(d.lotes.map((l: { cantidadDisponible: string }) => l.cantidadDisponible)).toEqual([
      '20.00',
      '60.00',
      '0.00',
    ]);
    expect(d.existenciaSede).toBe('80.00');
  });

  it('errores: 401 NO_AUTENTICADO en los dos endpoints, con el mensaje del contrato', async () => {
    for (const [endpoint, ruta] of [
      [LISTA, '/api/productos'],
      [DETALLE, `/api/productos/${e.amoxicilina}`],
    ]) {
      const esperado = contrato.endpoints.get(endpoint)!.errores.get('401 NO_AUTENTICADO')!;
      const r = await request(m4.url).get(ruta).set('X-Sede-Id', SEDE_1).expect(401);
      expect(r.body).toMatchObject({ codigoError: 'NO_AUTENTICADO', mensaje: esperado.cuando });
    }
  });

  it('errores: 403 PROHIBIDO a quien no tiene un rol del contrato, con el mensaje del contrato', async () => {
    for (const [endpoint, ruta] of [
      [LISTA, '/api/productos'],
      [DETALLE, `/api/productos/${e.amoxicilina}`],
    ]) {
      const esperado = contrato.endpoints.get(endpoint)!.errores.get('403 PROHIBIDO')!;
      const r = await e.get(ruta, token('RECEPCIONISTA')).expect(403);
      expect(r.body).toMatchObject({ codigoError: 'PROHIBIDO', mensaje: esperado.cuando });
    }
  });

  it('errores: 403 SEDE_NO_PERMITIDA con una sede que no está en el token (o sin sede), con el mensaje del contrato', async () => {
    for (const [endpoint, ruta] of [
      [LISTA, '/api/productos'],
      [DETALLE, `/api/productos/${e.amoxicilina}`],
    ]) {
      const esperado = contrato.endpoints.get(endpoint)!.errores.get('403 SEDE_NO_PERMITIDA')!;
      const ajena = await e.get(ruta, token(), '99999999-9999-4999-8999-999999999999').expect(403);
      expect(ajena.body).toMatchObject({
        codigoError: 'SEDE_NO_PERMITIDA',
        mensaje: esperado.cuando,
      });
      await e.get(ruta, token(), null).expect(403);
    }
  });

  it('errores: 404 PRODUCTO_NO_ENCONTRADO con el mensaje del contrato (inexistente, de otra clínica, archivado o id mal formado)', async () => {
    const esperado = contrato.endpoints.get(DETALLE)!.errores.get('404 PRODUCTO_NO_ENCONTRADO')!;
    const otra = await EscenarioProductos.crear(m4);
    const archivado = await EscenarioProductos.crear(m4);
    await archivado.archivar(archivado.gasas).expect(200);
    const casos: Array<[string, string]> = [
      ['inexistente', 'ffffffff-ffff-4fff-8fff-ffffffffffff'],
      ['de otra clínica', otra.amoxicilina],
      ['mal formado', 'abc'],
    ];
    for (const [, id] of casos) {
      const r = await e.get(`/api/productos/${id}`, token()).expect(404);
      expect(r.body).toMatchObject({
        codigoError: 'PRODUCTO_NO_ENCONTRADO',
        mensaje: esperado.cuando,
      });
    }
    const r = await archivado
      .get(`/api/productos/${archivado.gasas}`, archivado.token(['CAJERO']))
      .expect(404);
    expect(r.body).toMatchObject({
      codigoError: 'PRODUCTO_NO_ENCONTRADO',
      mensaje: esperado.cuando,
    });
  });

  it('errores: 400 DATOS_INVALIDOS con parámetros mal formados, con el mensaje del contrato', async () => {
    const esperado = contrato.endpoints.get(LISTA)!.errores.get('400 DATOS_INVALIDOS')!;
    for (const mala of [
      'tamanoPagina=101',
      'pagina=0',
      'categoria=JUGUETE',
      'soloConExistencia=quizas',
    ]) {
      const r = await e.get(`/api/productos?${mala}`, token()).expect(400);
      expect(r.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', mensaje: esperado.cuando });
      expect(r.body.detalles[0].campo).toBe(mala.split('=')[0]);
    }
  });

  it('todo ErrorApi lleva codigoError, mensaje, fecha, ruta y correlacionId, y conserva la correlación que envía el cliente', async () => {
    const r = await e
      .get(`/api/productos/ffffffff-ffff-4fff-8fff-ffffffffffff`, token())
      .set('X-Correlacion-Id', 'c0ffee00-0000-4000-8000-000000000006')
      .set('X-Modulo-Cliente', 'PACIENTES')
      .expect(404);
    expect(r.body).toMatchObject({
      codigoError: 'PRODUCTO_NO_ENCONTRADO',
      ruta: '/api/productos/ffffffff-ffff-4fff-8fff-ffffffffffff',
      correlacionId: 'c0ffee00-0000-4000-8000-000000000006',
    });
    expect(Object.keys(r.body)).toEqual(
      expect.arrayContaining(['codigoError', 'mensaje', 'fecha', 'ruta', 'correlacionId']),
    );
  });

  it('roles: veterinario, cajero, auxiliar de farmacia y administrador consultan los dos endpoints; cada rol sale del contrato', async () => {
    for (const rol of contrato.endpoints.get(LISTA)!.roles) {
      await e.get('/api/productos', token(rol)).expect(200);
      await e.get(`/api/productos/${e.amoxicilina}`, token(rol)).expect(200);
    }
  });

  it('las cabeceras del contrato (Authorization, X-Modulo-Cliente, X-Correlacion-Id, X-Sede-Id) se aceptan desde M1 y M3', async () => {
    for (const modulo of ['PACIENTES', 'FACTURACION']) {
      await e
        .get('/api/productos?q=amox', token())
        .set('X-Modulo-Cliente', modulo)
        .set('X-Correlacion-Id', 'c0ffee00-0000-4000-8000-000000000007')
        .expect(200);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Lo que el consumidor real (M1-008) exige. Reglas copiadas de modulo-1-pacientes
// `src/domain/model/clinica/producto-disponible.ts` (productoDisponibleDesde, loteDesde,
// resultadoDeBusquedaDesde): si M1 rechaza la respuesta, el usuario ve «424 FARMACIA_NO_DISPONIBLE».
// ---------------------------------------------------------------------------------------------
describe('Contrato S-M4-01: lo que M1-008 acepta de lo que responde M4', () => {
  const CATEGORIAS = ['MEDICAMENTO', 'VACUNA', 'INSUMO', 'ALIMENTO', 'ACCESORIO'];
  const IMPUESTOS = ['GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO'];
  const importe = (v: unknown) => typeof v === 'string' && /^\d+(\.\d{1,2})?$/.test(v);
  const cantidad = (v: unknown) => typeof v === 'string' && /^-?\d+(\.\d{1,2})?$/.test(v);

  function problemasParaM1(p: Record<string, unknown>): string[] {
    const m: string[] = [];
    if (!CATEGORIAS.includes(p.categoria as string)) m.push('categoria');
    if (!importe(p.precioBase)) m.push('precioBase');
    if (!IMPUESTOS.includes(p.categoriaImpuesto as string)) m.push('categoriaImpuesto');
    if (!cantidad(p.existenciaSede)) m.push('existenciaSede');
    for (const campo of ['codigo', 'nombre', 'unidad'])
      if (typeof p[campo] !== 'string' || (p[campo] as string).trim() === '') m.push(campo);
    if (typeof p.presentacion !== 'string') m.push('presentacion');
    for (const campo of ['requiereReceta', 'facturableEnAtencion', 'manejaLote'])
      if (typeof p[campo] !== 'boolean') m.push(campo);
    if (typeof p.productoId !== 'string' || !UUID.test(p.productoId)) m.push('productoId');
    if (!Array.isArray(p.lotes)) return [...m, 'lotes'];
    (p.lotes as Array<Record<string, unknown>>).forEach((l, i) => {
      if (typeof l.fechaVencimiento !== 'string' || !FECHA.test(l.fechaVencimiento))
        m.push(`lotes[${i}].fechaVencimiento`);
      if (!cantidad(l.cantidadDisponible)) m.push(`lotes[${i}].cantidadDisponible`);
      if (typeof l.loteId !== 'string' || !UUID.test(l.loteId)) m.push(`lotes[${i}].loteId`);
      if (typeof l.codigoLote !== 'string' || l.codigoLote.trim() === '')
        m.push(`lotes[${i}].codigoLote`);
    });
    return m;
  }

  it('cada producto de la lista y del detalle pasa la validación de M1 (incluidos el producto sin lote, el de existencia negativa y el lote en 0)', async () => {
    const lista = (await e.get('/api/productos', token()).expect(200)).body;
    expect(Array.isArray(lista.items)).toBe(true);
    for (const item of lista.items)
      expect({ item: item.codigo, problemas: problemasParaM1(item) }).toEqual({
        item: item.codigo,
        problemas: [],
      });
    for (const id of [e.amoxicilina, e.gasas, e.vacuna])
      expect(
        problemasParaM1((await e.get(`/api/productos/${id}`, token()).expect(200)).body),
      ).toEqual([]);
  });

  it('M1 no filtra «soloConExistencia» y pide q, categoria, pagina y tamanoPagina: la consulta de M1 (q=vac, categoria=VACUNA, página 1 de 5) se atiende', async () => {
    const r = await e
      .get('/api/productos?q=vac&categoria=VACUNA&pagina=1&tamanoPagina=5', token())
      .expect(200);
    expect(r.body).toMatchObject({ pagina: 1, tamanoPagina: 5, total: 1 });
    expect(r.body.items[0].codigo).toBe('VAC-RAB');
  });

  it('total, si se informa, es un entero (M1 lo rechaza si no)', async () => {
    const r = await e.get('/api/productos', token()).expect(200);
    expect(Number.isInteger(r.body.total)).toBe(true);
  });
});
