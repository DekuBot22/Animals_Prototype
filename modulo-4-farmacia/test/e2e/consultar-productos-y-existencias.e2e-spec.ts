// Feature M4-006
// S-M4-01 «Consultar productos y existencias» de punta a punta: la app de M4 con los módulos REALES
// de catálogo e inventario (guards RS256, guard de sede, filtro de errores) y el acceso a datos en
// memoria, con reloj fijo (2026-12-04 10:30 en Bogotá). Cada escenario, caso límite, FR, BR y NFR de
// la spec lleva su nombre. Las entradas se registran por la API de M4-003; los lotes vencidos, en 0
// o negativos se siembran porque sus movimientos son de otras features.
import request from 'supertest';
import { crearAppInventario, type AppInventario } from '../support/app-inventario';
import { EscenarioProductos, lote } from '../support/escenario-s-m4-01';
import { claimsBase, firmarToken, SEDE_1, SEDE_2 } from '../support/tokens';

const MENSAJE_NO_EXISTE = 'El producto no existe en la clínica o está archivado.';
const MENSAJE_SEDE = 'No tiene acceso a la sede seleccionada.';
const MENSAJE_DATOS = 'Uno o más datos no cumplen las reglas; revise los campos marcados.';
const MENSAJE_PROHIBIDO =
  'El rol del usuario no permite esta operación o el recurso no le corresponde.';
const MENSAJE_NO_AUTENTICADO = 'Su sesión no es válida o venció; inicie sesión de nuevo.';
const UUID_INEXISTENTE = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const SEDE_AJENA = '99999999-9999-4999-8999-999999999999';

let m4: AppInventario;
beforeAll(async () => {
  m4 = await crearAppInventario();
});
afterAll(async () => {
  await m4.app.close();
});

const nuevo = () => EscenarioProductos.crear(m4);
type Item = { codigo: string; existenciaSede: string; lotes: Array<{ codigoLote: string }> };
const codigos = (cuerpo: { items: Item[] }) => cuerpo.items.map((i) => i.codigo);
const lotesDe = (i: Item) => i.lotes.map((l) => l.codigoLote);

describe('M4-006 · Escenarios de la historia 1 (e2e)', () => {
  it('Escenario «Búsqueda»: amoxicilina con dos lotes vigentes y uno vencido, M1 busca «amox» → el producto con su existencia disponible y los dos lotes vigentes en orden FEFO; el vencido no aparece', async () => {
    const e = await nuevo();
    await e.entrar(e.amoxicilina, lote('60', 'AMX-B', '2027-03-31')).expect(201);
    await e.entrar(e.amoxicilina, lote('20', 'AMX-A', '2026-12-31')).expect(201);
    e.sembrar(e.amoxicilina, 'AMX-VIEJO', '2026-12-03', '9.00');

    const r = await e.get('/api/productos?q=amox', e.token(['VETERINARIO'])).expect(200);
    expect(r.body).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 1 });
    expect(r.body.items).toEqual([
      {
        productoId: e.amoxicilina,
        codigo: 'AMX-250',
        nombre: 'Amoxicilina 250 mg',
        presentacion: 'Caja x 20 tabletas',
        categoria: 'MEDICAMENTO',
        unidad: 'TABLETA',
        requiereReceta: true,
        facturableEnAtencion: true,
        manejaLote: true,
        precioBase: '1500.50',
        categoriaImpuesto: 'GENERAL',
        existenciaSede: '80.00',
        lotes: [
          {
            loteId: expect.any(String),
            codigoLote: 'AMX-A',
            fechaVencimiento: '2026-12-31',
            cantidadDisponible: '20.00',
          },
          {
            loteId: expect.any(String),
            codigoLote: 'AMX-B',
            fechaVencimiento: '2027-03-31',
            cantidadDisponible: '60.00',
          },
        ],
      },
    ]);
    expect(JSON.stringify(r.body)).not.toContain('AMX-VIEJO');
    // El detalle del mismo producto responde lo mismo que su item de la lista.
    const d = await e.get(`/api/productos/${e.amoxicilina}`, e.token(['VETERINARIO'])).expect(200);
    expect(d.body).toEqual(r.body.items[0]);
  });

  it('Escenario «Lote agotado»: un lote vigente con 0 → aparece al final con cantidad 0', async () => {
    const e = await nuevo();
    await e.entrar(e.amoxicilina, lote('40', 'AMX-LATE', '2027-06-30')).expect(201);
    e.sembrar(e.amoxicilina, 'AMX-CERO', '2026-12-10', '0.00'); // vence antes, pero está agotado

    const d = await e.get(`/api/productos/${e.amoxicilina}`, e.token(['VETERINARIO'])).expect(200);
    expect(d.body.existenciaSede).toBe('40.00');
    expect(d.body.lotes.map((l: { codigoLote: string }) => l.codigoLote)).toEqual([
      'AMX-LATE',
      'AMX-CERO',
    ]);
    expect(d.body.lotes[1]).toMatchObject({
      codigoLote: 'AMX-CERO',
      cantidadDisponible: '0.00',
      fechaVencimiento: '2026-12-10',
    });
  });

  it('Escenario «Otra sede»: una sede que no está entre las sedes del usuario → 403 SEDE_NO_PERMITIDA (lista y detalle)', async () => {
    const e = await nuevo();
    const token = e.token(['VETERINARIO'], [SEDE_1]);
    for (const ruta of ['/api/productos', `/api/productos/${e.amoxicilina}`]) {
      const r = await e.get(ruta, token, SEDE_AJENA).expect(403);
      expect(r.body).toMatchObject({ codigoError: 'SEDE_NO_PERMITIDA', mensaje: MENSAJE_SEDE });
    }
    // Sin la cabecera de sede tampoco se informa existencia.
    await e.get('/api/productos', token, null).expect(403);
  });

  it('Escenario «No existe»: un producto del catálogo de otra clínica → 404 PRODUCTO_NO_ENCONTRADO (y el listado no lo muestra)', async () => {
    const e = await nuevo();
    const otra = await nuevo();
    await otra.entrar(otra.amoxicilina, lote('777', 'AMX-OTRA', '2027-02-28')).expect(201);
    const r = await e
      .get(`/api/productos/${otra.amoxicilina}`, e.token(['VETERINARIO']))
      .expect(404);
    expect(r.body).toMatchObject({
      codigoError: 'PRODUCTO_NO_ENCONTRADO',
      mensaje: MENSAJE_NO_EXISTE,
    });
    const lista = await e.get('/api/productos?q=amox', e.token(['VETERINARIO'])).expect(200);
    expect(lista.body.items.map((i: Item) => i.codigo)).toEqual(['AMX-250']);
    expect(JSON.stringify(lista.body)).not.toContain('AMX-OTRA');
    // Un inexistente y un identificador mal formado responden igual.
    await e.get(`/api/productos/${UUID_INEXISTENTE}`, e.token(['VETERINARIO'])).expect(404);
    const malo = await e.get('/api/productos/abc', e.token(['VETERINARIO'])).expect(404);
    expect(malo.body.codigoError).toBe('PRODUCTO_NO_ENCONTRADO');
  });
});

describe('M4-006 · Casos límite (e2e)', () => {
  it('Caso límite «Los productos archivados no aparecen» (y M4-002 T026): un producto archivado deja de ofrecerse en GET /api/productos, aun buscándolo por nombre, y su detalle es 404; su kardex y sus lotes se conservan', async () => {
    const e = await nuevo();
    const entrada = await e.entrar(e.amoxicilina, lote('50', 'AMX-A', '2027-02-28')).expect(201);
    const antes = await e.get('/api/productos', e.token(['VETERINARIO'])).expect(200);
    expect(codigos(antes.body)).toEqual(['AMX-250', 'GAS-01', 'VAC-RAB']);

    await e.archivar(e.amoxicilina).expect(200);

    const despues = await e.get('/api/productos', e.token(['VETERINARIO'])).expect(200);
    expect(codigos(despues.body)).toEqual(['GAS-01', 'VAC-RAB']);
    expect(despues.body.total).toBe(2);
    const buscado = await e.get('/api/productos?q=amox', e.token(['VETERINARIO'])).expect(200);
    expect(buscado.body).toMatchObject({ items: [], total: 0 });
    const porCategoria = await e
      .get('/api/productos?categoria=MEDICAMENTO', e.token(['VETERINARIO']))
      .expect(200);
    expect(porCategoria.body.items).toEqual([]);
    const conExistencia = await e
      .get('/api/productos?soloConExistencia=true', e.token(['VETERINARIO']))
      .expect(200);
    expect(conExistencia.body.items).toEqual([]);
    const detalle = await e
      .get(`/api/productos/${e.amoxicilina}`, e.token(['VETERINARIO']))
      .expect(404);
    expect(detalle.body).toMatchObject({ codigoError: 'PRODUCTO_NO_ENCONTRADO' });
    // Archivar no borra: el lote y el kardex siguen en el almacén y la entrada sigue consultable.
    const loteId = entrada.body.lotes[0].loteId as string;
    expect(m4.inventario.lotes.get(loteId)?.cantidadDisponible).toBe('50.00');
    expect(m4.inventario.movimientos.some((m) => m.loteId === loteId)).toBe(true);
    await request(m4.url)
      .get(`/api/entradas/${entrada.body.entradaId}`)
      .set('Authorization', `Bearer ${e.token(['AUX_FARMACIA'])}`)
      .expect(200);
  });

  it('Caso límite «Máximo 100 resultados por página»: 100 es válido y devuelve hasta 100; 101, 0 o un texto es 400 DATOS_INVALIDOS con el campo tamanoPagina; pagina 0 también', async () => {
    const e = await nuevo();
    const admin = e.token(['ADMIN_CLINICA']);
    for (let n = 1; n <= 102; n += 1) {
      await request(m4.url)
        .post('/admin/productos')
        .set('Authorization', `Bearer ${admin}`)
        .send({
          codigo: `BULK-${String(n).padStart(3, '0')}`,
          nombre: `Producto masivo ${String(n).padStart(3, '0')}`,
          presentacion: 'Unidad',
          categoria: 'ACCESORIO',
          unidad: 'UNIDAD',
          facturableEnAtencion: false,
          precioBase: '10',
          categoriaImpuesto: 'GENERAL',
        })
        .expect(201);
    }
    const token = e.token(['CAJERO']);
    const cien = await e.get('/api/productos?tamanoPagina=100', token).expect(200);
    expect(cien.body.items).toHaveLength(100);
    expect(cien.body).toMatchObject({ pagina: 1, tamanoPagina: 100, total: 105 });
    const resto = await e.get('/api/productos?tamanoPagina=100&pagina=2', token).expect(200);
    expect(resto.body.items).toHaveLength(5);
    // Sin tamanoPagina el valor por defecto es 20, nunca más de 100.
    const porDefecto = await e.get('/api/productos', token).expect(200);
    expect(porDefecto.body).toMatchObject({ pagina: 1, tamanoPagina: 20 });
    expect(porDefecto.body.items).toHaveLength(20);

    for (const mala of ['tamanoPagina=101', 'tamanoPagina=0', 'tamanoPagina=abc', 'pagina=0']) {
      const r = await e.get(`/api/productos?${mala}`, token).expect(400);
      expect(r.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', mensaje: MENSAJE_DATOS });
      expect(r.body.detalles[0].campo).toBe(mala.split('=')[0]);
    }
  }, 60_000);
});

describe('M4-006 · Requisitos funcionales (e2e)', () => {
  it('FR-001: veterinario, cajero, auxiliar de farmacia y administrador consultan la lista y el detalle; otro rol recibe 403 PROHIBIDO y sin token 401 NO_AUTENTICADO', async () => {
    const e = await nuevo();
    for (const rol of ['VETERINARIO', 'CAJERO', 'AUX_FARMACIA', 'ADMIN_CLINICA']) {
      await e.get('/api/productos', e.token([rol])).expect(200);
      await e.get(`/api/productos/${e.gasas}`, e.token([rol])).expect(200);
    }
    for (const rol of ['RECEPCIONISTA', 'SUPERADMIN']) {
      for (const ruta of ['/api/productos', `/api/productos/${e.gasas}`]) {
        const r = await e.get(ruta, e.token([rol])).expect(403);
        expect(r.body).toMatchObject({ codigoError: 'PROHIBIDO', mensaje: MENSAJE_PROHIBIDO });
      }
    }
    for (const ruta of ['/api/productos', `/api/productos/${e.gasas}`]) {
      const r = await request(m4.url).get(ruta).set('X-Sede-Id', SEDE_1).expect(401);
      expect(r.body).toMatchObject({
        codigoError: 'NO_AUTENTICADO',
        mensaje: MENSAJE_NO_AUTENTICADO,
      });
    }
    const vencido = firmarToken(m4.par, claimsBase({ roles: ['VETERINARIO'] }), { expiraEn: -60 });
    await e.get('/api/productos', vencido).expect(401);
  });

  it('FR-002: la existencia de la sede indicada es la suma de los lotes no vencidos (con negativos y SIN-LOTE); los vencidos no suman ni se listan; el que vence hoy todavía suma; los agotados y negativos van al final', async () => {
    const e = await nuevo();
    await e.entrar(e.gasas, {}).expect(201); // SIN-LOTE: 100
    e.sembrar(e.amoxicilina, 'VENCE-HOY', '2026-12-04', '10.00');
    e.sembrar(e.amoxicilina, 'VENCIO-AYER', '2026-12-03', '7.00');
    e.sembrar(e.amoxicilina, 'NEG', '2026-12-20', '-4.00');
    e.sembrar(e.amoxicilina, 'CERO', '2026-12-05', '0.00');
    e.sembrar(e.amoxicilina, 'TARDE', '2027-05-31', '3.00');
    e.sembrar(e.amoxicilina, 'OTRA-SEDE', '2026-12-30', '999.00', SEDE_2);

    const r = await e.get('/api/productos', e.token(['AUX_FARMACIA'])).expect(200);
    const por = (c: string) => r.body.items.find((i: Item) => i.codigo === c) as Item;
    expect(por('AMX-250').existenciaSede).toBe('9.00'); // 10 - 4 + 3 (el vencido y otra sede no cuentan)
    expect(lotesDe(por('AMX-250'))).toEqual(['VENCE-HOY', 'TARDE', 'CERO', 'NEG']);
    expect(por('GAS-01').existenciaSede).toBe('100.00'); // incluye el lote técnico
    expect(por('GAS-01').lotes).toEqual([]); // SIN-LOTE no se ofrece como lote (no tiene vencimiento)
    expect(por('VAC-RAB')).toMatchObject({ existenciaSede: '0.00', lotes: [] });
    // La otra sede ve su propia existencia.
    const s2 = await e.get('/api/productos?q=amox', e.token(['AUX_FARMACIA']), SEDE_2).expect(200);
    expect(s2.body.items[0]).toMatchObject({ existenciaSede: '999.00' });
    // Todos los lotes en negativo: la existencia es negativa y se informa.
    const solo = await e.get(`/api/productos/${e.vacuna}`, e.token(['AUX_FARMACIA'])).expect(200);
    expect(solo.body.existenciaSede).toBe('0.00');
    e.sembrar(e.vacuna, 'VAC-NEG', '2027-01-31', '-2.00');
    const neg = await e.get(`/api/productos/${e.vacuna}`, e.token(['AUX_FARMACIA'])).expect(200);
    expect(neg.body).toMatchObject({
      existenciaSede: '-2.00',
      lotes: [{ codigoLote: 'VAC-NEG', cantidadDisponible: '-2.00' }],
    });
  });

  it('FR-002 (coherencia con M4-004): la existenciaSede de S-M4-01 es la misma «existencia disponible» que informa GET /api/existencias', async () => {
    const e = await nuevo();
    await e.entrar(e.amoxicilina, lote('50', 'AMX-A', '2027-02-28')).expect(201);
    await e.entrar(e.gasas, {}).expect(201);
    e.sembrar(e.amoxicilina, 'AMX-VIEJO', '2026-12-03', '9.00');
    e.sembrar(e.amoxicilina, 'AMX-NEG', '2027-01-31', '-3.00');
    const s = await e.get('/api/productos', e.token(['AUX_FARMACIA'])).expect(200);
    const x = await e.get('/api/existencias', e.token(['AUX_FARMACIA'])).expect(200);
    const comoMapa = (items: Array<{ codigo: string }>, campo: string) =>
      Object.fromEntries(items.map((i) => [i.codigo, (i as never)[campo]]));
    expect(comoMapa(s.body.items, 'existenciaSede')).toEqual(comoMapa(x.body.items, 'existencia'));
  });

  it('FR-003: filtra por texto (código, nombre o presentación), por categoría y solo con existencia; el filtro «solo con existencia» pagina sobre lo filtrado', async () => {
    const e = await nuevo();
    await e.entrar(e.amoxicilina, lote('50', 'AMX-A', '2027-02-28')).expect(201);
    await e.entrar(e.gasas, {}).expect(201);
    e.sembrar(e.vacuna, 'VAC-VIEJA', '2026-11-30', '25.00'); // vencida: no cuenta como existencia
    const token = e.token(['VETERINARIO']);

    const q = async (consulta: string) =>
      codigos((await e.get(`/api/productos?${consulta}`, token).expect(200)).body);
    expect(await q('q=amox')).toEqual(['AMX-250']);
    expect(await q('q=AMX-2')).toEqual(['AMX-250']); // por código
    expect(await q('q=tabletas')).toEqual(['AMX-250']); // por presentación
    expect(await q('q=GASAS')).toEqual(['GAS-01']); // sin distinguir mayúsculas
    expect(await q('categoria=VACUNA')).toEqual(['VAC-RAB']);
    expect(await q('categoria=INSUMO&q=gas')).toEqual(['GAS-01']);
    expect(await q('soloConExistencia=false')).toEqual(['AMX-250', 'GAS-01', 'VAC-RAB']);
    expect(await q('soloConExistencia=true')).toEqual(['AMX-250', 'GAS-01']);
    expect(await q('soloConExistencia=true&categoria=VACUNA')).toEqual([]);
    const pagina2 = await e
      .get('/api/productos?soloConExistencia=true&tamanoPagina=1&pagina=2', token)
      .expect(200);
    expect(pagina2.body).toMatchObject({ pagina: 2, tamanoPagina: 1, total: 2 });
    expect(codigos(pagina2.body)).toEqual(['GAS-01']);

    const mala = await e
      .get('/api/productos?categoria=ZZZ&soloConExistencia=tal', token)
      .expect(400);
    expect(mala.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', mensaje: MENSAJE_DATOS });
    expect(mala.body.detalles.map((d: { campo: string }) => d.campo).sort()).toEqual([
      'categoria',
      'soloConExistencia',
    ]);
    const larga = await e.get(`/api/productos?q=${'x'.repeat(101)}`, token).expect(400);
    expect(larga.body.detalles[0].campo).toBe('q');
  });

  it('FR-004: el precio base y las existencias viajan como texto decimal, nunca como número (también el de un producto de precio entero y el de un lote negativo)', async () => {
    const e = await nuevo();
    await e.entrar(e.gasas, {}).expect(201);
    e.sembrar(e.amoxicilina, 'AMX-NEG', '2027-01-31', '-3');
    const r = await e.get('/api/productos', e.token(['CAJERO'])).expect(200);
    for (const i of r.body.items) {
      expect(typeof i.precioBase).toBe('string');
      expect(i.precioBase).toMatch(/^\d+\.\d{2}$/);
      expect(i.existenciaSede).toMatch(/^-?\d+\.\d{2}$/);
      for (const l of i.lotes) expect(l.cantidadDisponible).toMatch(/^-?\d+\.\d{2}$/);
    }
    expect(
      r.body.items.find((i: Item & { precioBase: string }) => i.codigo === 'GAS-01').precioBase,
    ).toBe('800.00');
  });
});

describe('M4-006 · Reglas de negocio y no funcionales (e2e)', () => {
  it('BR-001: el servicio es de solo lectura: consultar no cambia lotes, kardex ni productos, y /api/productos no tiene rutas de escritura', async () => {
    const e = await nuevo();
    await e.entrar(e.amoxicilina, lote('50', 'AMX-A', '2027-02-28')).expect(201);
    const foto = () =>
      JSON.stringify([
        [...m4.inventario.lotes.values()],
        m4.inventario.movimientos,
        [...m4.productos.productos.values()],
        m4.productos.historial,
      ]);
    const antes = foto();
    const token = e.token(['AUX_FARMACIA']);
    await e.get('/api/productos', token).expect(200);
    await e.get(`/api/productos/${e.amoxicilina}`, token).expect(200);
    await e.get('/api/productos?soloConExistencia=true&q=amox', token).expect(200);
    expect(foto()).toBe(antes);

    const cuerpo = { nombre: 'X' };
    for (const metodo of ['post', 'put', 'patch', 'delete'] as const) {
      for (const ruta of ['/api/productos', `/api/productos/${e.amoxicilina}`]) {
        const r = await request(m4.url)
          [metodo](ruta)
          .set('Authorization', `Bearer ${e.token(['ADMIN_CLINICA'])}`)
          .set('X-Sede-Id', SEDE_1)
          .send(cuerpo);
        expect(r.status).toBe(404);
      }
    }
    expect(foto()).toBe(antes);
  });

  it('NFR-002: la respuesta trae exactamente los campos del contrato (agregar campos al contrato es aditivo: ningún campo interno como versión, estado o costo se filtra hoy)', async () => {
    const e = await nuevo();
    await e.entrar(e.amoxicilina, lote('5', 'AMX-A', '2027-02-28')).expect(201);
    const d = await e.get(`/api/productos/${e.amoxicilina}`, e.token(['VETERINARIO'])).expect(200);
    expect(Object.keys(d.body).sort()).toEqual(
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
    expect(Object.keys(d.body.lotes[0]).sort()).toEqual([
      'cantidadDisponible',
      'codigoLote',
      'fechaVencimiento',
      'loteId',
    ]);
  });

  it('T017: /docs-json documenta las 2 rutas con roles, cabecera de sede, parámetros y errores', async () => {
    const docs = (await request(m4.url).get('/docs-json').expect(200)).body;
    expect(Object.keys(docs.paths['/api/productos'])).toEqual(['get']);
    const lista = docs.paths['/api/productos'].get;
    for (const rol of ['VETERINARIO', 'CAJERO', 'AUX_FARMACIA', 'ADMIN_CLINICA'])
      expect(lista.description).toContain(rol);
    expect(lista.description).toContain('FEFO');
    expect(lista.description).toContain('GET /api/productos?q=amox');
    expect(lista.parameters.map((p: { name: string }) => p.name)).toEqual(
      expect.arrayContaining(['X-Sede-Id', 'q', 'categoria', 'soloConExistencia']),
    );
    expect(lista.responses['400'].description).toContain('DATOS_INVALIDOS');
    expect(lista.responses['403'].description).toContain('SEDE_NO_PERMITIDA');
    const detalle = docs.paths['/api/productos/{productoId}'].get;
    expect(Object.keys(docs.paths['/api/productos/{productoId}'])).toEqual(['get']);
    expect(detalle.parameters.map((p: { name: string }) => p.name)).toEqual(
      expect.arrayContaining(['X-Sede-Id', 'productoId']),
    );
    expect(detalle.responses['404'].description).toContain('PRODUCTO_NO_ENCONTRADO');
  });
});
