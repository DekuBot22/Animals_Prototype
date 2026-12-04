// Feature M4-004
// Consultar existencias y kardex, de punta a punta: la app de M4 con los módulos REALES de catálogo e
// inventario (guards RS256, guard de sede) y el acceso a datos en memoria, con reloj fijo
// (2026-12-04 10:30 en Bogotá, es decir 15:30 UTC). Las entradas se registran por la API de M4-003;
// los lotes vencidos, los negativos y las salidas se siembran en el almacén porque otras features
// (M4-005, M4-007 a M4-010) todavía no existen. Cada escenario y caso límite de la spec lleva su nombre.
import request from 'supertest';
import { MovimientosInventarioMemoria } from '../support/inventario-memoria';
import { crearAppInventario, type AppInventario } from '../support/app-inventario';
import { claimsBase, firmarToken, SEDE_1, SEDE_2 } from '../support/tokens';

const MENSAJE_PRODUCTO_NO_EXISTE = 'El producto no existe en la clínica o está archivado.';
const MENSAJE_SEDE = 'No tiene acceso a la sede seleccionada.';
const MENSAJE_DATOS = 'Uno o más datos no cumplen las reglas; revise los campos marcados.';
const UUID_INEXISTENTE = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

let m4: AppInventario;

const nuevaClinica = (() => {
  let n = 0;
  return () => `d7d7d7d7-0000-4000-8000-${String(++n).padStart(12, '0')}`;
})();
let contador = 0;
const nuevoUuid = () => `ee000000-0000-4000-8000-${String(++contador).padStart(12, '0')}`;

const tokenDe = (roles: string[], clinicaId: string, sedes = [SEDE_1]) =>
  firmarToken(m4.par, claimsBase({ roles, clinicaId, sedes }));
const como = (token: string, r: request.Test, sede: string | null = SEDE_1) => {
  r.set('Authorization', `Bearer ${token}`);
  return sede ? r.set('X-Sede-Id', sede) : r;
};
const existencias = (token: string, consulta = '', sede: string | null = SEDE_1) =>
  como(token, request(m4.url).get(`/api/existencias${consulta}`), sede);
const kardex = (token: string, consulta: string, sede: string | null = SEDE_1) =>
  como(token, request(m4.url).get(`/api/kardex${consulta}`), sede);

interface Escenario {
  clinicaId: string;
  auxiliar: string;
  administrador: string;
  proveedorId: string;
  amoxicilina: string;
  gasas: string;
}

/** Una clínica nueva con un proveedor activo y dos productos: amoxicilina (lote) y gasas (sin lote). */
async function escenario(): Promise<Escenario> {
  const clinicaId = nuevaClinica();
  const administrador = tokenDe(['ADMIN_CLINICA'], clinicaId, [SEDE_1, SEDE_2]);
  const prov = await como(administrador, request(m4.url).post('/admin/proveedores'), null)
    .send({
      nit: '900123456',
      digitoVerificacion: '8',
      razonSocial: 'Distribuidora Veterinaria del Caribe S.A.S.',
      email: 'pedidos@proveedor.example',
    })
    .expect(201);
  const crear = async (cuerpo: object) =>
    (
      await como(administrador, request(m4.url).post('/admin/productos'), null)
        .send(cuerpo)
        .expect(201)
    ).body.productoId as string;
  const comun = {
    presentacion: 'Caja',
    facturableEnAtencion: true,
    precioBase: '1200.00',
    categoriaImpuesto: 'EXCLUIDO',
  };
  return {
    clinicaId,
    auxiliar: tokenDe(['AUX_FARMACIA'], clinicaId, [SEDE_1, SEDE_2]),
    administrador,
    proveedorId: prov.body.proveedorId,
    amoxicilina: await crear({
      ...comun,
      codigo: 'AMX-250',
      nombre: 'Amoxicilina 250 mg',
      categoria: 'MEDICAMENTO',
      unidad: 'TABLETA',
    }),
    gasas: await crear({
      ...comun,
      codigo: 'GAS-01',
      nombre: 'Gasas estériles',
      categoria: 'INSUMO',
      unidad: 'UNIDAD',
      facturableEnAtencion: false,
    }),
  };
}

const entrar = (e: Escenario, productoId: string, extra: object, sede = SEDE_1) =>
  como(e.auxiliar, request(m4.url).post('/api/entradas'), sede)
    .send({
      proveedorId: e.proveedorId,
      documentoProveedor: 'FV-10234',
      items: [{ productoId, cantidad: '100', costoUnitario: '850.00', ...extra }],
    })
    .expect(201);
const amx = (cantidad: string, codigoLote: string, fechaVencimiento: string) => ({
  cantidad,
  codigoLote,
  fechaVencimiento,
});
const sembrar = (
  e: Escenario,
  productoId: string,
  codigoLote: string,
  fechaVencimiento: string | null,
  cantidadDisponible: string,
  sedeId = SEDE_1,
) =>
  m4.inventario.sembrarLote({
    id: nuevoUuid(),
    clinicaId: e.clinicaId,
    sedeId,
    productoId,
    codigoLote,
    fechaVencimiento,
    cantidadDisponible,
  });
const minimo = (e: Escenario, productoId: string, stockMinimo: string, version: number) =>
  como(e.administrador, request(m4.url).put(`/admin/productos/${productoId}/stock-minimo`), null)
    .send({ items: [{ sedeId: SEDE_1, stockMinimo }], version })
    .expect(200);
const salida = (
  e: Escenario,
  productoId: string,
  loteId: string,
  cantidad: string,
  ref: string,
  cuando: string,
) =>
  new MovimientosInventarioMemoria(m4.inventario).mover(
    e.clinicaId,
    SEDE_1,
    productoId,
    loteId,
    cantidad,
    {
      tipo: 'SALIDA_DISPENSACION',
      origenTipo: 'DISPENSACION',
      origenId: nuevoUuid(),
      origenLineaId: nuevoUuid(),
      referencia: ref,
      costoUnitario: null,
      ocurridoEn: new Date(cuando),
      registradoPor: null,
    },
  );

beforeAll(async () => {
  m4 = await crearAppInventario();
});
afterAll(async () => {
  await m4.app.close();
});

describe('M4-004 · Consultar existencias y kardex (e2e)', () => {
  it('Existencias: amoxicilina con dos lotes → existencia = suma de los no vencidos, el mínimo y cada lote con su vencimiento en orden FEFO', async () => {
    const e = await escenario();
    await entrar(e, e.amoxicilina, amx('60', 'AMX-B', '2027-03-31'));
    await entrar(e, e.amoxicilina, amx('20', 'AMX-A', '2026-12-31'));
    await minimo(e, e.amoxicilina, '50', 1);

    const r = await existencias(e.auxiliar).expect(200);
    expect(r.body).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 2 });
    const fila = r.body.items.find((i: { codigo: string }) => i.codigo === 'AMX-250');
    expect(fila).toEqual({
      productoId: e.amoxicilina,
      codigo: 'AMX-250',
      nombre: 'Amoxicilina 250 mg',
      unidad: 'TABLETA',
      stockMinimo: '50.00',
      existencia: '80.00',
      bajoMinimo: false,
      lotes: [
        {
          loteId: expect.any(String),
          codigoLote: 'AMX-A',
          fechaVencimiento: '2026-12-31',
          cantidadDisponible: '20.00',
          vencido: false,
          negativo: false,
        },
        {
          loteId: expect.any(String),
          codigoLote: 'AMX-B',
          fechaVencimiento: '2027-03-31',
          cantidadDisponible: '60.00',
          vencido: false,
          negativo: false,
        },
      ],
    });
    // La entrada recién registrada se refleja de inmediato (prueba independiente de la historia).
    await entrar(e, e.amoxicilina, amx('5', 'AMX-A', '2026-12-31'));
    const otra = await existencias(e.auxiliar).expect(200);
    expect(otra.body.items.find((i: { codigo: string }) => i.codigo === 'AMX-250').existencia).toBe(
      '85.00',
    );
  });

  it('Negativa: un lote con −3 aparece marcado como negativo y resta de la existencia disponible', async () => {
    const e = await escenario();
    await entrar(e, e.amoxicilina, amx('50', 'AMX-A', '2027-02-28'));
    sembrar(e, e.amoxicilina, 'AMX-NEG', '2027-01-31', '-3.00');
    const r = await existencias(e.auxiliar, '?q=amox').expect(200);
    const fila = r.body.items[0];
    expect(fila.existencia).toBe('47.00');
    expect(fila.lotes.map((l: { codigoLote: string }) => l.codigoLote)).toEqual([
      'AMX-NEG',
      'AMX-A',
    ]);
    expect(fila.lotes[0]).toMatchObject({
      cantidadDisponible: '-3.00',
      negativo: true,
      vencido: false,
    });
  });

  it('Vencido: un lote vencido con existencia se lista aparte (al final), señalado, y no suma', async () => {
    const e = await escenario();
    await entrar(e, e.amoxicilina, amx('50', 'AMX-A', '2027-02-28'));
    sembrar(e, e.amoxicilina, 'AMX-VIEJO', '2026-12-03', '9.00');
    const fila = (await existencias(e.auxiliar, '?q=amox').expect(200)).body.items[0];
    expect(fila.existencia).toBe('50.00');
    expect(
      fila.lotes.map((l: { codigoLote: string; vencido: boolean }) => [l.codigoLote, l.vencido]),
    ).toEqual([
      ['AMX-A', false],
      ['AMX-VIEJO', true],
    ]);
  });

  it('Existencia (caso límite): suma no vencidos con negativos y SIN-LOTE; el lote que vence hoy todavía suma; mañana ya no', async () => {
    const e = await escenario();
    await entrar(e, e.gasas, {});
    sembrar(e, e.amoxicilina, 'VENCE-HOY', '2026-12-04', '10.00');
    sembrar(e, e.amoxicilina, 'VENCIO-AYER', '2026-12-03', '7.00');
    sembrar(e, e.amoxicilina, 'NEG', '2027-01-31', '-4.00');
    const r = await existencias(e.auxiliar).expect(200);
    const porCodigo = (c: string) => r.body.items.find((i: { codigo: string }) => i.codigo === c);
    expect(porCodigo('GAS-01').existencia).toBe('100.00');
    expect(porCodigo('GAS-01').lotes).toMatchObject([
      { codigoLote: 'SIN-LOTE', fechaVencimiento: null, vencido: false },
    ]);
    expect(porCodigo('AMX-250').existencia).toBe('6.00');
    expect(porCodigo('AMX-250').lotes.map((l: { codigoLote: string }) => l.codigoLote)).toEqual([
      'VENCE-HOY',
      'NEG',
      'VENCIO-AYER',
    ]);
  });

  it('filtros: texto, categoría y bajo mínimo (un lote vencido no sube la existencia); paginación', async () => {
    const e = await escenario();
    await entrar(e, e.amoxicilina, amx('20', 'AMX-A', '2027-02-28'));
    sembrar(e, e.amoxicilina, 'AMX-VIEJO', '2026-11-01', '500.00');
    await minimo(e, e.amoxicilina, '30', 1);
    await entrar(e, e.gasas, {});
    await minimo(e, e.gasas, '30', 1);

    const bajos = await existencias(e.auxiliar, '?soloBajoMinimo=true').expect(200);
    expect(bajos.body.items.map((i: { codigo: string }) => i.codigo)).toEqual(['AMX-250']);
    expect(bajos.body.items[0]).toMatchObject({ existencia: '20.00', bajoMinimo: true });
    expect(bajos.body.total).toBe(1);

    const insumos = await existencias(e.auxiliar, '?categoria=INSUMO').expect(200);
    expect(insumos.body.items.map((i: { codigo: string }) => i.codigo)).toEqual(['GAS-01']);
    const pagina2 = await existencias(e.auxiliar, '?tamanoPagina=1&pagina=2').expect(200);
    expect(pagina2.body).toMatchObject({ pagina: 2, tamanoPagina: 1, total: 2 });
    expect(pagina2.body.items.map((i: { codigo: string }) => i.codigo)).toEqual(['GAS-01']);

    const mala = await existencias(e.auxiliar, '?categoria=ZZZ&soloBajoMinimo=tal&pagina=0').expect(
      400,
    );
    expect(mala.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', mensaje: MENSAJE_DATOS });
  });

  it('solo se ven los lotes de la sede activa y solo los productos de la clínica', async () => {
    const e = await escenario();
    await entrar(e, e.amoxicilina, amx('10', 'AMX-S1', '2027-02-28'), SEDE_1);
    await entrar(e, e.amoxicilina, amx('99', 'AMX-S2', '2027-02-28'), SEDE_2);
    const otra = await escenario();
    await entrar(otra, otra.amoxicilina, amx('777', 'AMX-OTRA', '2027-02-28'));

    const s1 = (await existencias(e.auxiliar, '?q=amox', SEDE_1).expect(200)).body.items[0];
    const s2 = (await existencias(e.auxiliar, '?q=amox', SEDE_2).expect(200)).body.items[0];
    expect([s1.existencia, s2.existencia]).toEqual(['10.00', '99.00']);
    const vista = await existencias(e.auxiliar).expect(200);
    expect(JSON.stringify(vista.body)).not.toContain('AMX-OTRA');
  });

  it('Kardex: entradas y una dispensación del mes → movimientos en orden con tipo, origen (RX-000045), cantidad y saldo del lote', async () => {
    const e = await escenario();
    const entrada = await entrar(e, e.amoxicilina, amx('100', 'AMX-A', '2027-02-28'));
    const loteId = entrada.body.lotes[0].loteId as string;
    await salida(e, e.amoxicilina, loteId, '-10.00', 'RX-000045', '2026-12-04T16:00:00Z');
    await salida(e, e.amoxicilina, loteId, '-5.00', 'Atención 38', '2026-12-04T17:00:00Z');

    const r = await kardex(
      e.auxiliar,
      `?productoId=${e.amoxicilina}&desde=2026-12-01&hasta=2026-12-31`,
    ).expect(200);
    expect(r.body).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 3 });
    expect(
      r.body.items.map(
        (m: { tipo: string; referencia: string; cantidad: string; saldoLote: string }) => [
          m.tipo,
          m.referencia,
          m.cantidad,
          m.saldoLote,
        ],
      ),
    ).toEqual([
      ['ENTRADA', 'Entrada FV-10234', '100.00', '100.00'],
      ['SALIDA_DISPENSACION', 'RX-000045', '-10.00', '90.00'],
      ['SALIDA_DISPENSACION', 'Atención 38', '-5.00', '85.00'],
    ]);
    expect(r.body.items[0]).toMatchObject({
      ocurridoEn: '2026-12-04T10:30:00-05:00',
      origenTipo: 'ENTRADA',
      codigoLote: 'AMX-A',
      loteId,
      costoUnitario: '850.00',
      registradoPor: expect.any(String),
    });
    expect(r.body.items[1].origenTipo).toBe('DISPENSACION');
  });

  it('Kardex filtrado por fechas y por lote; paginado', async () => {
    const e = await escenario();
    const a = (await entrar(e, e.amoxicilina, amx('100', 'AMX-A', '2027-02-28'))).body.lotes[0]
      .loteId as string;
    const b = (await entrar(e, e.amoxicilina, amx('30', 'AMX-B', '2027-03-31'))).body.lotes[0]
      .loteId as string;
    await salida(e, e.amoxicilina, a, '-10.00', 'RX-000045', '2026-12-10T16:00:00Z');
    const base = `?productoId=${e.amoxicilina}`;

    const delLote = await kardex(
      e.auxiliar,
      `${base}&desde=2026-12-01&hasta=2026-12-31&loteId=${b}`,
    ).expect(200);
    expect(delLote.body.items.map((m: { codigoLote: string }) => m.codigoLote)).toEqual(['AMX-B']);
    const soloDia10 = await kardex(e.auxiliar, `${base}&desde=2026-12-10&hasta=2026-12-10`).expect(
      200,
    );
    expect(soloDia10.body.items.map((m: { referencia: string }) => m.referencia)).toEqual([
      'RX-000045',
    ]);
    const sinNada = await kardex(e.auxiliar, `${base}&desde=2026-11-01&hasta=2026-11-30`).expect(
      200,
    );
    expect(sinNada.body).toMatchObject({ items: [], total: 0 });
    const p2 = await kardex(
      e.auxiliar,
      `${base}&desde=2026-12-01&hasta=2026-12-31&tamanoPagina=1&pagina=2`,
    ).expect(200);
    expect(p2.body).toMatchObject({ pagina: 2, total: 3 });
    expect(p2.body.items).toHaveLength(1);
  });

  it('Un año (caso límite): 365 días de diferencia se aceptan y 366 → 400 DATOS_INVALIDOS; desde y hasta son obligatorios', async () => {
    const e = await escenario();
    const base = `?productoId=${e.amoxicilina}`;
    await kardex(e.auxiliar, `${base}&desde=2025-12-04&hasta=2026-12-04`).expect(200);
    const largo = await kardex(e.auxiliar, `${base}&desde=2025-12-03&hasta=2026-12-04`).expect(400);
    expect(largo.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', mensaje: MENSAJE_DATOS });
    expect(largo.body.detalles).toEqual([
      { campo: 'hasta', problema: 'El rango del kardex no puede pasar de un año' },
    ]);
    const faltan = await kardex(e.auxiliar, '').expect(400);
    expect(faltan.body.detalles.map((d: { campo: string }) => d.campo)).toEqual([
      'productoId',
      'desde',
      'hasta',
    ]);
    await kardex(e.auxiliar, `${base}&desde=2026-12-05&hasta=2026-12-04`).expect(400);
    await kardex(e.auxiliar, `${base}&desde=2026-12-01&hasta=2026-12-31&loteId=no-es-uuid`).expect(
      400,
    );
  });

  it('Kardex de un producto inexistente, de otra clínica o archivado → 404 PRODUCTO_NO_ENCONTRADO', async () => {
    const e = await escenario();
    const otra = await escenario();
    const rango = '&desde=2026-12-01&hasta=2026-12-31';
    for (const id of [UUID_INEXISTENTE, otra.amoxicilina]) {
      const r = await kardex(e.auxiliar, `?productoId=${id}${rango}`).expect(404);
      expect(r.body).toMatchObject({
        codigoError: 'PRODUCTO_NO_ENCONTRADO',
        mensaje: MENSAJE_PRODUCTO_NO_EXISTE,
      });
    }
    await como(e.administrador, request(m4.url).patch(`/admin/productos/${e.gasas}/archivar`), null)
      .send({ version: 1 })
      .expect(200);
    await kardex(e.auxiliar, `?productoId=${e.gasas}${rango}`).expect(404);
    expect(
      (await existencias(e.auxiliar).expect(200)).body.items.map(
        (i: { codigo: string }) => i.codigo,
      ),
    ).toEqual(['AMX-250']);
  });

  it('SC-001: el saldo de cada lote es la suma de sus movimientos', async () => {
    const e = await escenario();
    const a = (await entrar(e, e.amoxicilina, amx('100', 'AMX-A', '2027-02-28'))).body.lotes[0]
      .loteId as string;
    await entrar(e, e.amoxicilina, amx('25', 'AMX-A', '2027-02-28'));
    await salida(e, e.amoxicilina, a, '-130.00', 'RX-000050', '2026-12-04T18:00:00Z');
    const lotes = (await existencias(e.auxiliar, '?q=amox').expect(200)).body.items[0].lotes;
    const movs = (
      await kardex(
        e.auxiliar,
        `?productoId=${e.amoxicilina}&desde=2026-12-01&hasta=2026-12-31`,
      ).expect(200)
    ).body.items as Array<{ cantidad: string }>;
    const suma = movs.reduce((s, m) => s + Math.round(Number(m.cantidad) * 100), 0);
    expect(lotes[0].cantidadDisponible).toBe('-5.00');
    expect(suma).toBe(-500);
  });

  it('roles y sede: AUX_FARMACIA y ADMIN_CLINICA pueden; otros roles → 403 PROHIBIDO; sin X-Sede-Id o sede ajena → 403; sin token → 401', async () => {
    const e = await escenario();
    const rango = `?productoId=${e.amoxicilina}&desde=2026-12-01&hasta=2026-12-31`;
    await existencias(e.administrador).expect(200);
    await kardex(e.administrador, rango).expect(200);
    for (const rol of ['CAJERO', 'VETERINARIO', 'RECEPCIONISTA']) {
      const t = tokenDe([rol], e.clinicaId);
      expect((await existencias(t).expect(403)).body.codigoError).toBe('PROHIBIDO');
      expect((await kardex(t, rango).expect(403)).body.codigoError).toBe('PROHIBIDO');
    }
    const ajena = tokenDe(['AUX_FARMACIA'], e.clinicaId, [SEDE_1]);
    const r = await existencias(ajena, '', SEDE_2).expect(403);
    expect(r.body).toMatchObject({ codigoError: 'SEDE_NO_PERMITIDA', mensaje: MENSAJE_SEDE });
    await kardex(ajena, rango, SEDE_2).expect(403);
    await existencias(e.auxiliar, '', null).expect(403);
    await request(m4.url).get('/api/existencias').set('X-Sede-Id', SEDE_1).expect(401);
    await request(m4.url).get('/api/kardex').expect(401);
  });

  it('/docs-json documenta las 2 rutas con roles, cabecera de sede y errores', async () => {
    const docs = (await request(m4.url).get('/docs-json').expect(200)).body;
    const ex = docs.paths['/api/existencias'].get;
    expect(Object.keys(docs.paths['/api/existencias'])).toEqual(['get']);
    expect(ex.description).toContain('AUX_FARMACIA');
    expect(ex.description).toContain('FEFO');
    expect(ex.parameters.map((p: { name: string }) => p.name)).toEqual(
      expect.arrayContaining(['X-Sede-Id', 'q', 'categoria', 'soloBajoMinimo']),
    );
    const k = docs.paths['/api/kardex'].get;
    expect(k.description).toContain('365');
    expect(k.parameters.map((p: { name: string }) => p.name)).toEqual(
      expect.arrayContaining(['X-Sede-Id', 'productoId', 'desde', 'hasta', 'loteId']),
    );
    expect(k.responses['404'].description).toContain('PRODUCTO_NO_ENCONTRADO');
    expect(k.responses['400'].description).toContain('DATOS_INVALIDOS');
  });
});
