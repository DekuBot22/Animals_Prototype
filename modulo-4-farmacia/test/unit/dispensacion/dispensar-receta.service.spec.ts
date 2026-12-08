// Feature M4-009
// Dominio (`leerPedidoDeDispensacion`, `recetaVencida`, `exigirDentroDePendiente`, `estadoTrasEntrega`,
// `datosDeProductosDispensados`) y caso de uso «Dispensar receta» con el acceso a datos en memoria. Cubre
// el orden de los candados, la doble entrega a la vez (`TransaccionConCandados`) y el rollback completo.
import { DispensarRecetaService } from '../../../src/application/services/dispensacion/dispensar-receta.service';
import { CantidadExcedePendienteError } from '../../../src/domain/errors/cantidad-excede-pendiente.error';
import { CantidadInvalidaError } from '../../../src/domain/errors/cantidad-invalida.error';
import {
  DatosInvalidosError,
  ProhibidoError,
  SedeNoPermitidaError,
} from '../../../src/domain/errors/error-dominio';
import { ItemNoDispensableError } from '../../../src/domain/errors/item-no-dispensable.error';
import { ItemNoEncontradoError } from '../../../src/domain/errors/item-no-encontrado.error';
import { LoteNoValidoError } from '../../../src/domain/errors/lote-no-valido.error';
import { RecetaCompletaError } from '../../../src/domain/errors/receta-completa.error';
import { RecetaNoEncontradaError } from '../../../src/domain/errors/receta-no-encontrada.error';
import { RecetaVencidaError } from '../../../src/domain/errors/receta-vencida.error';
import { Producto } from '../../../src/domain/model/catalogo/producto';
import {
  estadoTrasEntrega,
  exigirDentroDePendiente,
  leerPedidoDeDispensacion,
  recetaVencida,
  totalesPorItem,
} from '../../../src/domain/model/dispensacion/dispensacion';
import { RegistrarRecetaPorDispensarService } from '../../../src/application/services/dispensacion/registrar-receta-por-dispensar.service';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { TransaccionMemoria } from '../../support/dobles';
import {
  CandadosMemoria,
  AlmacenDispensaciones,
  DispensacionEventosMemoria,
  DispensacionesMemoria,
  DispensacionItemsMemoria,
  RecetasParaDispensarMemoria,
  TransaccionConCandados,
} from '../../support/dispensaciones-memoria';
import { LotesDeSedeMemoria } from '../../support/consultas-inventario-memoria';
import {
  AjustesInventarioMemoria,
  AlmacenInventario,
  LotesMemoria,
  MovimientosInventarioMemoria,
} from '../../support/inventario-memoria';
import { AlmacenProductos, ProductosMemoria } from '../../support/productos-memoria';
import { datosDeReceta, generadorSecuencial, itemDeReceta } from '../../support/receta-emitida';
import {
  AlmacenRecetas,
  RecetaItemsPorDispensarMemoria,
  RecetasPorDispensarMemoria,
} from '../../support/recetas-memoria';
import { SalidaAtencionMemoria } from '../../support/salida-atencion-memoria';

const AHORA = new Date('2026-12-04T15:30:00.000Z');
const CLINICA = 'c0000000-0000-4000-8000-00000000000a';
const OTRA_CLINICA = 'c0000000-0000-4000-8000-00000000000b';
const SEDE = '5d2c1b0a-9f8e-4d7c-8b5a-4f3e2d1c0b01';
const OTRA_SEDE = '5d2c1b0a-9f8e-4d7c-8b5a-4f3e2d1c0b02';
const USUARIO = '7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2911';
const AMOX = 'ff66aa77-bb88-4c99-8d00-e3f4a5b6c7d8';
const GASAS = 'ff66aa77-bb88-4c99-8d00-e3f4a5b6c7e1';
const RECETA = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e';
const ITEM_A = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
const ITEM_B = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e10';
const LOTE_1 = 'aa000000-0000-4000-8000-000000000001';
const LOTE_2 = 'aa000000-0000-4000-8000-000000000002';
const LOTE_3 = 'aa000000-0000-4000-8000-000000000003';

const actor = (cambios: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
  usuarioId: USUARIO,
  clinicaId: CLINICA,
  nombre: 'Ana',
  roles: ['AUX_FARMACIA'],
  sedes: [SEDE],
  zonaHoraria: 'America/Bogota',
  ...cambios,
});

const producto = (id: string, categoria: 'MEDICAMENTO' | 'INSUMO', clinicaId = CLINICA) =>
  Producto.crear(
    {
      id,
      clinicaId,
      codigo: `P-${id.slice(-3)}`,
      nombre: categoria === 'MEDICAMENTO' ? 'Amoxicilina' : 'Gasas',
      presentacion: 'Caja',
      categoria,
      unidad: categoria === 'MEDICAMENTO' ? 'TABLETA' : 'UNIDAD',
      facturableEnAtencion: true,
      precioBase: '1200',
      categoriaImpuesto: 'EXCLUIDO',
    },
    AHORA,
  );

/** Registra los candados de lote que toma el servicio, en el orden en que los pide. */
class AjustesEspia extends AjustesInventarioMemoria {
  pedidos: string[] = [];
  override async bloquearLote(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    loteId: string,
  ) {
    this.pedidos.push(loteId);
    return super.bloquearLote(clinicaId, sedeId, productoId, loteId);
  }
}

function crear(concurrente = false) {
  const productos = new AlmacenProductos();
  const recetas = new AlmacenRecetas();
  const inventario = new AlmacenInventario();
  const dispensaciones = new AlmacenDispensaciones();
  const candados = new CandadosMemoria();
  const transaccion = concurrente ? new TransaccionConCandados(candados) : new TransaccionMemoria();
  for (const a of [recetas, inventario, dispensaciones]) transaccion.registrar(a);
  productos.productos.set(AMOX, producto(AMOX, 'MEDICAMENTO'));
  productos.productos.set(GASAS, producto(GASAS, 'INSUMO'));
  const eventos = new DispensacionEventosMemoria();
  transaccion.registrar(eventos);
  const ajustes = new AjustesEspia(inventario);
  const ids = generadorSecuencial('bb900000');
  const servicio = new DispensarRecetaService(
    new RecetasParaDispensarMemoria(recetas, dispensaciones, candados),
    new ProductosMemoria(productos),
    new DispensacionesMemoria(dispensaciones),
    new DispensacionItemsMemoria(dispensaciones),
    ajustes,
    new MovimientosInventarioMemoria(inventario),
    new LotesMemoria(inventario),
    new SalidaAtencionMemoria(inventario),
    new LotesDeSedeMemoria(inventario),
    eventos,
    ids,
    { ahora: () => AHORA },
    transaccion,
  );
  const registrador = new RegistrarRecetaPorDispensarService(
    new ProductosMemoria(productos),
    new RecetasPorDispensarMemoria(recetas),
    new RecetaItemsPorDispensarMemoria(recetas),
    { ahora: () => AHORA },
    generadorSecuencial('aa800000'),
  );
  const receta = async (
    items: Array<Record<string, unknown>>,
    cambios: Record<string, unknown> = {},
  ) =>
    new TransaccionMemoria().ejecutar((tx) =>
      registrador.registrar(CLINICA, datosDeReceta({ items, ...cambios }), tx),
    );
  const lote = (
    id: string,
    codigo: string,
    vence: string | null,
    cant: string,
    productoId = AMOX,
  ) =>
    inventario.sembrarLote({
      id,
      clinicaId: CLINICA,
      sedeId: SEDE,
      productoId,
      codigoLote: codigo,
      fechaVencimiento: vence,
      cantidadDisponible: cant,
    });
  return {
    servicio,
    recetas,
    inventario,
    dispensaciones,
    eventos,
    ajustes,
    receta,
    lote,
    productos,
  };
}

const linea = (itemId: string, loteId: string | null, cantidad: string) => ({
  itemId,
  loteId,
  cantidad,
});
const pedir = (...items: unknown[]) => ({ items });

describe('M4-009 · Dominio: leerPedidoDeDispensacion', () => {
  it('lee las líneas, normaliza uuid a minúsculas y la cantidad a 2 decimales; el loteId vacío es nulo', () => {
    expect(
      leerPedidoDeDispensacion({
        items: [
          { itemId: ITEM_A.toUpperCase(), loteId: LOTE_1.toUpperCase(), cantidad: '1.5' },
          { itemId: ITEM_B, cantidad: '2' },
          { itemId: ITEM_B, loteId: '  ', cantidad: '3.00' },
        ],
      }),
    ).toEqual([
      { itemId: ITEM_A, loteId: LOTE_1, cantidad: '1.50' },
      { itemId: ITEM_B, loteId: null, cantidad: '2.00' },
      { itemId: ITEM_B, loteId: null, cantidad: '3.00' },
    ]);
  });

  it('DATOS_INVALIDOS: sin ítems, vacío, no es lista, más de 200 líneas, línea no objeto, uuid malos (todos juntos)', () => {
    for (const cuerpo of [
      undefined,
      null,
      {},
      { items: [] },
      { items: 'x' },
      { items: ['x'] },
      { items: null },
    ]) {
      expect(() => leerPedidoDeDispensacion(cuerpo)).toThrow(DatosInvalidosError);
    }
    const muchas = Array.from({ length: 201 }, () => ({
      itemId: ITEM_A,
      loteId: LOTE_1,
      cantidad: '1',
    }));
    expect(() => leerPedidoDeDispensacion({ items: muchas })).toThrow(DatosInvalidosError);
    expect(() => leerPedidoDeDispensacion({ items: muchas.slice(0, 200) })).not.toThrow();
    try {
      leerPedidoDeDispensacion({
        items: [
          { itemId: 'x', loteId: 5, cantidad: '1' },
          { loteId: 'y', cantidad: '1' },
        ],
      });
      fail('debió fallar');
    } catch (e) {
      expect((e as DatosInvalidosError).detalles!.map((d) => d.campo)).toEqual([
        'items[0].itemId',
        'items[0].loteId',
        'items[1].itemId',
        'items[1].loteId',
      ]);
    }
  });

  it('CANTIDAD_INVALIDA: cero, negativa, más de 2 decimales, no texto o ausente; la forma se revisa antes', () => {
    for (const cantidad of ['0', '0.00', '-1', '1.234', 1, null, undefined, '', 'abc', '1e3']) {
      expect(() =>
        leerPedidoDeDispensacion({ items: [{ itemId: ITEM_A, loteId: LOTE_1, cantidad }] }),
      ).toThrow(CantidadInvalidaError);
    }
    expect(() => leerPedidoDeDispensacion({ items: [{ itemId: 'x', cantidad: '0' }] })).toThrow(
      DatosInvalidosError,
    );
  });
});

describe('M4-009 · Dominio: vencimiento, pendiente y estado', () => {
  it('recetaVencida: el día del vencimiento todavía vale; un día después, no', () => {
    expect(recetaVencida({ venceEn: '2026-12-04' }, '2026-12-04')).toBe(false);
    expect(recetaVencida({ venceEn: '2026-12-03' }, '2026-12-04')).toBe(true);
    expect(recetaVencida({ venceEn: '2026-12-05' }, '2026-12-04')).toBe(false);
  });

  it('totalesPorItem suma las líneas del mismo ítem (2 decimales)', () => {
    const totales = totalesPorItem([
      { itemId: ITEM_A, loteId: LOTE_1, cantidad: '6.10' },
      { itemId: ITEM_A, loteId: LOTE_2, cantidad: '7.95' },
      { itemId: ITEM_B, loteId: null, cantidad: '1.00' },
    ]);
    expect(totales.get(ITEM_A)).toBe('14.05');
    expect(totales.get(ITEM_B)).toBe('1.00');
  });

  it('exigirDentroDePendiente y estadoTrasEntrega con ítems dispensables y «se compra afuera»', async () => {
    const t = crear();
    await t.receta([
      itemDeReceta({ itemId: ITEM_A, productoId: AMOX, cantidad: '14' }),
      itemDeReceta({ itemId: ITEM_B, productoId: null, cantidad: '2' }),
    ]);
    const r = (await new RecetasParaDispensarMemoria(t.recetas, t.dispensaciones).bloquear(
      CLINICA,
      RECETA,
      { __tipo: 'ContextoTransaccion' },
    ))!;
    expect(() => exigirDentroDePendiente(r, new Map([[ITEM_A, '14.00']]))).not.toThrow();
    expect(() => exigirDentroDePendiente(r, new Map([[ITEM_A, '14.01']]))).toThrow(
      CantidadExcedePendienteError,
    );
    expect(estadoTrasEntrega(r, new Map([[ITEM_A, '14.00']]))).toBe('DISPENSADA');
    expect(estadoTrasEntrega(r, new Map([[ITEM_A, '13.99']]))).toBe('PARCIAL');
    expect(estadoTrasEntrega(r, new Map())).toBe('PARCIAL');
  });
});

describe('M4-009 · Servicio: dispensar', () => {
  it('entrega completa: descuenta el lote, deja la receta «Dispensada», crea la dispensación y avisa una vez', async () => {
    const t = crear();
    t.lote(LOTE_1, 'AMX0925', '2027-03-31', '20');
    await t.receta([itemDeReceta({ itemId: ITEM_A, cantidad: '14' })]);
    const r = await t.servicio.dispensar(actor(), SEDE, RECETA, pedir(linea(ITEM_A, LOTE_1, '14')));
    expect(r).toEqual({
      dispensacionId: expect.any(String),
      estadoReceta: 'DISPENSADA',
      advertencias: [],
    });
    expect(t.inventario.lotes.get(LOTE_1)!.cantidadDisponible).toBe('6.00');
    expect(t.recetas.recetas.get(RECETA)!.estado).toBe('DISPENSADA');
    expect(t.recetas.itemsDe(RECETA)[0]).toMatchObject({
      cantidadPendiente: '0.00',
      cantidadDispensada: '14.00',
    });
    expect(t.dispensaciones.lineas).toHaveLength(1);
    expect(t.inventario.movimientos[0]).toMatchObject({
      tipo: 'SALIDA_DISPENSACION',
      origenTipo: 'DISPENSACION',
      origenId: r.dispensacionId,
      origenLineaId: t.dispensaciones.lineas[0].id,
      cantidad: '-14.00',
    });
    expect(t.eventos.publicados).toHaveLength(1);
    expect(t.eventos.publicados[0].datos.items[0]).toMatchObject({
      loteId: LOTE_1,
      codigoLote: 'AMX0925',
      cantidad: '14.00',
      precioBase: '1200.00',
    });
  });

  it('entrega parcial; luego otra entrega que completa; el estado sigue lo pendiente', async () => {
    const t = crear();
    t.lote(LOTE_1, 'AMX0925', '2027-03-31', '20');
    await t.receta([itemDeReceta({ itemId: ITEM_A, cantidad: '14' })]);
    const a = await t.servicio.dispensar(actor(), SEDE, RECETA, pedir(linea(ITEM_A, LOTE_1, '10')));
    expect(a.estadoReceta).toBe('PARCIAL');
    expect(t.recetas.itemsDe(RECETA)[0].cantidadPendiente).toBe('4.00');
    const b = await t.servicio.dispensar(actor(), SEDE, RECETA, pedir(linea(ITEM_A, LOTE_1, '4')));
    expect(b.estadoReceta).toBe('DISPENSADA');
  });

  it('la advertencia EXISTENCIA_INSUFICIENTE sale cuando el lote queda negativo, y solo entonces', async () => {
    const t = crear();
    t.lote(LOTE_1, 'AMX0925', '2027-03-31', '5');
    await t.receta([itemDeReceta({ itemId: ITEM_A, cantidad: '14' })]);
    const r = await t.servicio.dispensar(actor(), SEDE, RECETA, pedir(linea(ITEM_A, LOTE_1, '8')));
    expect(r.advertencias).toEqual([
      { itemId: ITEM_A, loteId: LOTE_1, codigo: 'EXISTENCIA_INSUFICIENTE' },
    ]);
    expect(t.inventario.lotes.get(LOTE_1)!.cantidadDisponible).toBe('-3.00');
  });

  it('el orden de los errores: forma, cantidad, receta, ítem, pendiente, lote; todos sin dejar nada guardado', async () => {
    const t = crear();
    t.lote(LOTE_1, 'AMX0925', '2027-03-31', '20');
    t.lote(LOTE_2, 'VENCIDO', '2026-12-03', '20');
    await t.receta([
      itemDeReceta({ itemId: ITEM_A, cantidad: '14' }),
      itemDeReceta({ itemId: ITEM_B, productoId: null, cantidad: '1' }),
    ]);
    const dispensar = (c: unknown, a = actor(), s = SEDE, id = RECETA) =>
      t.servicio.dispensar(a, s, id, c as never);
    await expect(dispensar({})).rejects.toBeInstanceOf(DatosInvalidosError);
    await expect(dispensar(pedir(linea(ITEM_A, LOTE_1, '0')))).rejects.toBeInstanceOf(
      CantidadInvalidaError,
    );
    await expect(
      dispensar(pedir(linea(ITEM_A, LOTE_1, '1')), actor({ clinicaId: null })),
    ).rejects.toBeInstanceOf(ProhibidoError);
    await expect(
      dispensar(pedir(linea(ITEM_A, LOTE_1, '1')), actor(), OTRA_SEDE),
    ).rejects.toBeInstanceOf(SedeNoPermitidaError);
    await expect(
      dispensar(pedir(linea(ITEM_A, LOTE_1, '1')), actor(), SEDE, 'x'),
    ).rejects.toBeInstanceOf(RecetaNoEncontradaError);
    await expect(
      dispensar(
        pedir(linea(ITEM_A, LOTE_1, '1')),
        actor({ clinicaId: OTRA_CLINICA, sedes: [SEDE] }),
      ),
    ).rejects.toBeInstanceOf(RecetaNoEncontradaError);
    await expect(
      dispensar(pedir(linea('7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9eff', LOTE_1, '1'))),
    ).rejects.toBeInstanceOf(ItemNoEncontradoError);
    await expect(dispensar(pedir(linea(ITEM_B, LOTE_1, '1')))).rejects.toBeInstanceOf(
      ItemNoDispensableError,
    );
    await expect(dispensar(pedir(linea(ITEM_A, LOTE_1, '15')))).rejects.toBeInstanceOf(
      CantidadExcedePendienteError,
    );
    await expect(dispensar(pedir(linea(ITEM_A, LOTE_2, '1')))).rejects.toBeInstanceOf(
      LoteNoValidoError,
    );
    await expect(dispensar(pedir(linea(ITEM_A, null, '1')))).rejects.toBeInstanceOf(
      DatosInvalidosError,
    );
    expect(t.dispensaciones.lineas).toHaveLength(0);
    expect(t.inventario.movimientos).toHaveLength(0);
    expect(t.eventos.publicados).toHaveLength(0);
    expect(t.inventario.lotes.get(LOTE_1)!.cantidadDisponible).toBe('20');
  });

  it('receta vencida y receta completa (decisión 6 y FR-004)', async () => {
    const t = crear();
    t.lote(LOTE_1, 'AMX0925', '2027-03-31', '20');
    await t.receta([itemDeReceta({ itemId: ITEM_A, cantidad: '2' })], { venceEn: '2026-12-04' });
    // El día del vencimiento todavía se entrega.
    await t.servicio.dispensar(actor(), SEDE, RECETA, pedir(linea(ITEM_A, LOTE_1, '2')));
    await expect(
      t.servicio.dispensar(actor(), SEDE, RECETA, pedir(linea(ITEM_A, LOTE_1, '1'))),
    ).rejects.toBeInstanceOf(RecetaCompletaError);
    const v = crear();
    v.lote(LOTE_1, 'AMX0925', '2027-03-31', '20');
    await v.receta([itemDeReceta({ itemId: ITEM_A, cantidad: '2' })], { venceEn: '2026-12-03' });
    await expect(
      v.servicio.dispensar(actor(), SEDE, RECETA, pedir(linea(ITEM_A, LOTE_1, '1'))),
    ).rejects.toBeInstanceOf(RecetaVencidaError);
  });

  it('producto sin lote: sale del lote técnico (se crea si falta) y el aviso va con loteId y codigoLote nulos', async () => {
    const t = crear();
    await t.receta([itemDeReceta({ itemId: ITEM_A, productoId: GASAS, cantidad: '3' })]);
    const r = await t.servicio.dispensar(actor(), SEDE, RECETA, pedir(linea(ITEM_A, null, '3')));
    const tecnico = t.inventario.lote(CLINICA, SEDE, GASAS, 'SIN-LOTE')!;
    expect(tecnico.cantidadDisponible).toBe('-3.00');
    expect(r.advertencias).toEqual([
      { itemId: ITEM_A, loteId: null, codigo: 'EXISTENCIA_INSUFICIENTE' },
    ]);
    expect(t.eventos.publicados[0].datos.items[0]).toMatchObject({
      loteId: null,
      codigoLote: null,
    });
    await expect(
      t.servicio.dispensar(actor(), SEDE, RECETA, pedir(linea(ITEM_A, LOTE_1, '1'))),
    ).rejects.toBeInstanceOf(RecetaCompletaError);
  });

  it('los candados: primero la receta, después los lotes en orden ascendente de loteId, sin importar el orden pedido', async () => {
    const t = crear();
    t.lote(LOTE_1, 'A', '2027-01-31', '20');
    t.lote(LOTE_2, 'B', '2027-02-28', '20');
    t.lote(LOTE_3, 'C', '2027-03-31', '20');
    await t.receta([itemDeReceta({ itemId: ITEM_A, cantidad: '14' })]);
    await t.servicio.dispensar(
      actor(),
      SEDE,
      RECETA,
      pedir(linea(ITEM_A, LOTE_3, '2'), linea(ITEM_A, LOTE_1, '2'), linea(ITEM_A, LOTE_2, '2')),
    );
    expect(t.ajustes.pedidos).toEqual([LOTE_1, LOTE_2, LOTE_3]);
    const bitacora = t.dispensaciones.bitacora;
    expect(bitacora[0]).toBe(`bloquear-receta:${RECETA}`);
    expect(bitacora.indexOf(`leer-items:${RECETA}`)).toBeGreaterThan(0);
    // Los movimientos salen en el orden de las líneas pedidas; los candados, ordenados.
    expect(t.inventario.movimientos.map((m) => m.loteId)).toEqual([LOTE_3, LOTE_1, LOTE_2]);
  });

  it('doble entrega a la vez: la segunda espera a la primera, ve lo pendiente y no entrega de más', async () => {
    const t = crear(true);
    t.lote(LOTE_1, 'A', '2027-01-31', '100');
    await t.receta([itemDeReceta({ itemId: ITEM_A, cantidad: '14' })]);
    const pedido = pedir(linea(ITEM_A, LOTE_1, '14'));
    const resultados = await Promise.allSettled([
      t.servicio.dispensar(actor(), SEDE, RECETA, pedido),
      t.servicio.dispensar(actor(), SEDE, RECETA, pedido),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rechazo = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rechazo.reason).toBeInstanceOf(RecetaCompletaError);
    expect(t.inventario.lotes.get(LOTE_1)!.cantidadDisponible).toBe('86.00');
    expect(t.dispensaciones.dispensaciones.size).toBe(1);
    expect(t.eventos.publicados).toHaveLength(1);
    expect(t.recetas.itemsDe(RECETA)[0].cantidadPendiente).toBe('0.00');
  });

  it('doble entrega parcial a la vez: 10 + 10 de 14 deja una sola entrega y 4 pendientes', async () => {
    const t = crear(true);
    t.lote(LOTE_1, 'A', '2027-01-31', '100');
    await t.receta([itemDeReceta({ itemId: ITEM_A, cantidad: '14' })]);
    const pedido = pedir(linea(ITEM_A, LOTE_1, '10'));
    const resultados = await Promise.allSettled([
      t.servicio.dispensar(actor(), SEDE, RECETA, pedido),
      t.servicio.dispensar(actor(), SEDE, RECETA, pedido),
    ]);
    const rechazo = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rechazo.reason).toBeInstanceOf(CantidadExcedePendienteError);
    expect(t.recetas.itemsDe(RECETA)[0].cantidadPendiente).toBe('4.00');
    expect(t.inventario.lotes.get(LOTE_1)!.cantidadDisponible).toBe('90.00');
  });

  it('atomicidad: si falla el aviso, una línea o un descuento, no queda nada y el reintento funciona', async () => {
    const t = crear();
    t.lote(LOTE_1, 'A', '2027-01-31', '20');
    t.lote(LOTE_2, 'B', '2027-02-28', '20');
    await t.receta([itemDeReceta({ itemId: ITEM_A, cantidad: '14' })]);
    const pedido = pedir(linea(ITEM_A, LOTE_1, '6'), linea(ITEM_A, LOTE_2, '8'));
    const fallos: Array<[string, () => void]> = [
      ['aviso', () => (t.eventos.falloAlPublicar = new Error('x'))],
      ['líneas', () => (t.dispensaciones.fallosDeLineasPendientes = 1)],
      ['descuento', () => (t.inventario.fallosDeMoverPendientes = 1)],
    ];
    for (const [, provocar] of fallos) {
      provocar();
      await expect(t.servicio.dispensar(actor(), SEDE, RECETA, pedido)).rejects.toThrow();
      t.eventos.falloAlPublicar = null;
      expect(t.inventario.lotes.get(LOTE_1)!.cantidadDisponible).toBe('20');
      expect(t.inventario.movimientos).toHaveLength(0);
      expect(t.dispensaciones.dispensaciones.size).toBe(0);
      expect(t.dispensaciones.lineas).toHaveLength(0);
      expect(t.eventos.publicados).toHaveLength(0);
      expect(t.recetas.recetas.get(RECETA)!.estado).toBe('PENDIENTE');
      expect(t.recetas.itemsDe(RECETA)[0].cantidadPendiente).toBe('14.00');
    }
    await expect(t.servicio.dispensar(actor(), SEDE, RECETA, pedido)).resolves.toMatchObject({
      estadoReceta: 'DISPENSADA',
    });
  });
});

describe('M4-009 · Servicio: listar y detalle', () => {
  it('listar valida los filtros y solo trae lo de la clínica; detalle sugiere en FEFO y marca lo que se compra afuera', async () => {
    const t = crear();
    t.lote(LOTE_2, 'B', '2027-02-28', '20');
    t.lote(LOTE_1, 'A', '2027-01-31', '6');
    await t.receta([
      itemDeReceta({ itemId: ITEM_A, cantidad: '14' }),
      itemDeReceta({ itemId: ITEM_B, productoId: null, cantidad: '2' }),
    ]);
    const pagina = await t.servicio.listar(actor(), { q: 'luna' } as never);
    expect(pagina.total).toBe(1);
    expect(pagina.items[0]).toMatchObject({
      recetaId: RECETA,
      itemsPorDispensar: 1,
      itemsCompraAfuera: 1,
    });
    await expect(
      t.servicio.listar(actor(), { estado: 'DISPENSADA' } as never),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    await expect(
      t.servicio.listar(actor(), { q: 'x'.repeat(101) } as never),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    expect((await t.servicio.listar(actor({ clinicaId: OTRA_CLINICA }), {} as never)).total).toBe(
      0,
    );
    const d = await t.servicio.detalle(actor(), SEDE, RECETA);
    expect(d.items[0].lotesSugeridos.map((l) => [l.codigoLote, l.cantidad])).toEqual([
      ['A', '6.00'],
      ['B', '8.00'],
    ]);
    expect(d.items[1]).toMatchObject({ dispensable: false, lotesSugeridos: [] });
    expect(d.items[0].lotesSinExistencia).toEqual([]);
    expect(d.items[1].lotesSinExistencia).toEqual([]);
    await expect(t.servicio.detalle(actor(), SEDE, 'x')).rejects.toBeInstanceOf(
      RecetaNoEncontradaError,
    );
  });

  it('detalle: tras los sugeridos ofrece los lotes vigentes en 0 o negativos (no los vencidos ni el técnico) y la sugerencia solo usa los que tienen existencia', async () => {
    const t = crear();
    t.lote(LOTE_1, 'CERO', '2027-01-31', '0');
    t.lote(LOTE_2, 'B', '2027-02-28', '20');
    t.lote(LOTE_3, 'NEG', '2027-03-31', '-3');
    t.lote('aa000000-0000-4000-8000-000000000009', 'VENCIDO', '2026-12-03', '0');
    await t.receta([itemDeReceta({ itemId: ITEM_A, cantidad: '14' })]);
    const [item] = (await t.servicio.detalle(actor(), SEDE, RECETA)).items;
    expect(item.lotesSugeridos.map((l) => [l.codigoLote, l.cantidad])).toEqual([['B', '14.00']]);
    expect(item.lotesSinExistencia.map((l) => [l.codigoLote, l.existencia])).toEqual([
      ['CERO', '0.00'],
      ['NEG', '-3.00'],
    ]);
  });
});
