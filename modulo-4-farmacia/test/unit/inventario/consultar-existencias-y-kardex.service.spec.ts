// Feature M4-004
// Dominio y caso de uso «Consultar existencias y kardex» con el acceso a datos en memoria y reloj
// fijo (nunca la hora real).
import { ConsultarExistenciasYKardexService } from '../../../src/application/services/inventario/consultar-existencias-y-kardex.service';
import {
  DatosInvalidosError,
  ProhibidoError,
  SedeNoPermitidaError,
} from '../../../src/domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import { Producto } from '../../../src/domain/model/catalogo/producto';
import { StockMinimo } from '../../../src/domain/model/catalogo/stock-minimo';
import {
  consolidarExistencia,
  estaBajoMinimo,
} from '../../../src/domain/model/inventario/existencia-disponible';
import {
  diaSiguiente,
  diasEntre,
  validarConsultaDeKardex,
} from '../../../src/domain/model/inventario/kardex';
import { Lote } from '../../../src/domain/model/inventario/lote';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { ExistenciasMemoria, KardexMemoria } from '../../support/consultas-inventario-memoria';
import { AlmacenInventario, MovimientosInventarioMemoria } from '../../support/inventario-memoria';
import { AlmacenProductos, ProductosMemoria } from '../../support/productos-memoria';

const AHORA = new Date('2026-12-04T15:30:00.000Z'); // 10:30 del 4 de diciembre en Bogotá
const CLINICA_A = 'c0000000-0000-4000-8000-00000000000a';
const CLINICA_B = 'c0000000-0000-4000-8000-00000000000b';
const SEDE_A = 'a1111111-1111-4111-8111-111111111111';
const SEDE_B = 'b2222222-2222-4222-8222-222222222222';
const USUARIO = 'd0000000-0000-4000-8000-000000000001';
const AMOXICILINA = 'e0000000-0000-4000-8000-000000000001';
const GASAS = 'e0000000-0000-4000-8000-000000000003';
const OTRA_CLINICA = 'e0000000-0000-4000-8000-000000000009';

const actor = (cambios: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
  usuarioId: USUARIO,
  clinicaId: CLINICA_A,
  nombre: 'Ana',
  roles: ['AUX_FARMACIA'],
  sedes: [SEDE_A],
  zonaHoraria: 'America/Bogota',
  ...cambios,
});

const lote = (codigo: string, vence: string | null, cantidad: string, n = 1) =>
  new Lote({
    id: `aa000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    clinicaId: CLINICA_A,
    sedeId: SEDE_A,
    productoId: AMOXICILINA,
    codigoLote: codigo,
    fechaVencimiento: vence,
    cantidadDisponible: cantidad,
    esTecnico: vence === null,
    creadoEn: AHORA,
  });

describe('dominio: existencia disponible', () => {
  const HOY = '2026-12-04';

  it('suma los lotes no vencidos, incluidos los negativos y SIN-LOTE; los vencidos no suman y van al final', () => {
    const r = consolidarExistencia(
      [
        lote('VIEJO', '2026-11-30', '7.00', 1),
        lote('B', '2027-03-31', '60.00', 2),
        lote('NEG', '2027-01-31', '-3.00', 3),
        lote('SIN-LOTE', null, '5.50', 4),
        lote('A', '2026-12-31', '20.00', 5),
      ],
      HOY,
    );
    expect(r.existencia).toBe('82.50');
    expect(r.lotes.map((l) => l.codigoLote)).toEqual(['A', 'NEG', 'B', 'SIN-LOTE', 'VIEJO']);
    expect(r.lotes.map((l) => l.vencido)).toEqual([false, false, false, false, true]);
    expect(r.lotes.find((l) => l.codigoLote === 'NEG')).toMatchObject({
      negativo: true,
      cantidadDisponible: '-3.00',
    });
  });

  it('el día del vencimiento todavía sirve; el día siguiente ya no', () => {
    const hoyVence = consolidarExistencia([lote('HOY', '2026-12-04', '4.00')], HOY);
    expect(hoyVence.existencia).toBe('4.00');
    expect(hoyVence.lotes[0].vencido).toBe(false);
    const ayerVencio = consolidarExistencia([lote('AYER', '2026-12-03', '4.00')], HOY);
    expect(ayerVencio.existencia).toBe('0.00');
    expect(ayerVencio.lotes[0].vencido).toBe(true);
  });

  it('no lista los lotes en 0 y sin lotes la existencia es 0.00', () => {
    const r = consolidarExistencia([lote('CERO', '2027-01-01', '0.00')], HOY);
    expect(r).toEqual({ existencia: '0.00', lotes: [] });
  });

  it('suma exacta con decimales (sin errores de coma flotante)', () => {
    const r = consolidarExistencia(
      [lote('A', '2027-01-01', '0.10', 1), lote('B', '2027-01-02', '0.20', 2)],
      HOY,
    );
    expect(r.existencia).toBe('0.30');
  });

  it('bajo el mínimo: estrictamente menor que el mínimo de la sede', () => {
    expect(estaBajoMinimo('49.99', '50.00')).toBe(true);
    expect(estaBajoMinimo('50.00', '50.00')).toBe(false);
    expect(estaBajoMinimo('-1.00', '0.00')).toBe(true);
  });
});

describe('dominio: filtro del kardex', () => {
  const base = { productoId: AMOXICILINA, desde: '2026-12-01', hasta: '2026-12-31' };

  it('acepta un rango de hasta 365 días y rechaza 366', () => {
    expect(validarConsultaDeKardex({ ...base, desde: '2025-12-04', hasta: '2026-12-04' })).toEqual({
      productoId: AMOXICILINA,
      desde: '2025-12-04',
      hasta: '2026-12-04',
    });
    expect(() =>
      validarConsultaDeKardex({ ...base, desde: '2025-12-03', hasta: '2026-12-04' }),
    ).toThrow(DatosInvalidosError);
  });

  it('junta las faltas: producto, fechas y lote mal formados; desde posterior a hasta', () => {
    try {
      validarConsultaDeKardex({ productoId: 'x', desde: '2026-02-30', hasta: '', loteId: 'y' });
      fail('debía lanzar');
    } catch (e) {
      expect((e as DatosInvalidosError).detalles?.map((d) => d.campo)).toEqual([
        'productoId',
        'desde',
        'hasta',
        'loteId',
      ]);
    }
    expect(() =>
      validarConsultaDeKardex({ ...base, desde: '2026-12-05', hasta: '2026-12-04' }),
    ).toThrow(DatosInvalidosError);
  });

  it('calendario: días entre fechas y día siguiente', () => {
    expect(diasEntre('2026-12-01', '2026-12-31')).toBe(30);
    expect(diaSiguiente('2026-12-31')).toBe('2027-01-01');
  });
});

function crear(ahora: Date = AHORA) {
  const productos = new AlmacenProductos();
  const inv = new AlmacenInventario();
  const servicio = new ConsultarExistenciasYKardexService(
    new ProductosMemoria(productos),
    new ExistenciasMemoria(productos, inv),
    new KardexMemoria(inv),
    { ahora: () => ahora },
  );
  const nuevo = (id: string, nombre: string, categoria: string, clinicaId = CLINICA_A) => {
    const p = Producto.crear(
      {
        id,
        clinicaId,
        codigo: `P-${id.slice(-3)}`,
        nombre,
        presentacion: 'Caja',
        categoria,
        unidad: categoria === 'INSUMO' ? 'UNIDAD' : 'TABLETA',
        facturableEnAtencion: true,
        precioBase: '1000',
        categoriaImpuesto: 'EXCLUIDO',
      },
      AHORA,
    );
    productos.productos.set(id, p);
    return p;
  };
  nuevo(AMOXICILINA, 'Amoxicilina', 'MEDICAMENTO');
  nuevo(GASAS, 'Gasas', 'INSUMO');
  const sembrar = (
    productoId: string,
    codigo: string,
    vence: string | null,
    cantidad: string,
    n: number,
    sedeId = SEDE_A,
  ) =>
    inv.sembrarLote({
      id: `aa000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      clinicaId: CLINICA_A,
      sedeId,
      productoId,
      codigoLote: codigo,
      fechaVencimiento: vence,
      cantidadDisponible: cantidad,
    });
  const minimo = (productoId: string, sedeId: string, valor: string) =>
    productos.minimos.set(
      productoId,
      new Map([[sedeId, StockMinimo.desdeGuardado(sedeId, valor)]]),
    );
  return { servicio, productos, inv, nuevo, sembrar, minimo };
}

describe('ConsultarExistenciasYKardexService.existencias', () => {
  it('con lotes vigentes, negativos y vencidos: la existencia suma solo los no vencidos', async () => {
    const t = crear();
    t.sembrar(AMOXICILINA, 'AMX1', '2027-02-28', '50.00', 1);
    t.sembrar(AMOXICILINA, 'AMX2', '2027-01-31', '-3.00', 2);
    t.sembrar(AMOXICILINA, 'VIEJO', '2026-12-03', '9.00', 3);
    t.minimo(AMOXICILINA, SEDE_A, '40');
    const r = await t.servicio.existencias(actor(), SEDE_A, {});
    const amx = r.items.find((i) => i.productoId === AMOXICILINA)!;
    expect(amx).toMatchObject({ existencia: '47.00', stockMinimo: '40.00', bajoMinimo: false });
    expect(amx.lotes.map((l) => [l.codigoLote, l.vencido, l.negativo])).toEqual([
      ['AMX2', false, true],
      ['AMX1', false, false],
      ['VIEJO', true, false],
    ]);
  });

  it('«vencido» usa el día local de la clínica: a las 22:00 del 4 en Bogotá (ya es 5 en UTC) un lote del 4 aún sirve', async () => {
    const t = crear(new Date('2026-12-05T03:00:00.000Z'));
    t.sembrar(AMOXICILINA, 'DEL-CUATRO', '2026-12-04', '10.00', 1);
    const r = await t.servicio.existencias(actor(), SEDE_A, {});
    expect(r.items[0]).toMatchObject({ existencia: '10.00' });
    expect(r.items[0].lotes[0].vencido).toBe(false);
    // Una clínica con otra zona, a esa misma hora, ya está en el 5 y lo ve vencido.
    const pekin = await t.servicio.existencias(actor({ zonaHoraria: 'Asia/Shanghai' }), SEDE_A, {});
    expect(pekin.items[0].existencia).toBe('0.00');
    expect(pekin.items[0].lotes[0].vencido).toBe(true);
  });

  it('solo lotes de la sede activa y solo productos activos de la clínica', async () => {
    const t = crear();
    t.sembrar(AMOXICILINA, 'EN-A', '2027-02-28', '10.00', 1, SEDE_A);
    t.sembrar(AMOXICILINA, 'EN-B', '2027-02-28', '99.00', 2, SEDE_B);
    t.nuevo(OTRA_CLINICA, 'Ajeno', 'INSUMO', CLINICA_B);
    const archivado = t.productos.productos.get(GASAS)!.archivar(AHORA);
    t.productos.productos.set(GASAS, archivado);
    const r = await t.servicio.existencias(actor({ sedes: [SEDE_A, SEDE_B] }), SEDE_A, {});
    expect(r.items.map((i) => i.productoId)).toEqual([AMOXICILINA]);
    expect(r.items[0].existencia).toBe('10.00');
  });

  it('soloBajoMinimo filtra por la existencia vigente (un lote vencido no la sube) y pagina', async () => {
    const t = crear();
    t.sembrar(AMOXICILINA, 'VIGENTE', '2027-02-28', '10.00', 1);
    t.sembrar(AMOXICILINA, 'VENCIDO', '2026-11-01', '500.00', 2);
    t.minimo(AMOXICILINA, SEDE_A, '30');
    t.sembrar(GASAS, 'SIN-LOTE', null, '100.00', 3);
    t.minimo(GASAS, SEDE_A, '30');
    const r = await t.servicio.existencias(actor(), SEDE_A, { soloBajoMinimo: 'true' });
    expect(r.items.map((i) => i.productoId)).toEqual([AMOXICILINA]);
    expect(r.total).toBe(1);
    const nada = await t.servicio.existencias(actor(), SEDE_A, {
      soloBajoMinimo: 'true',
      pagina: 2,
    });
    expect(nada.items).toEqual([]);
    expect(nada.total).toBe(1);
  });

  it('filtra por texto y categoría, y rechaza filtros mal formados juntos', async () => {
    const t = crear();
    expect((await t.servicio.existencias(actor(), SEDE_A, { q: 'AMOX' })).items).toHaveLength(1);
    expect(
      (await t.servicio.existencias(actor(), SEDE_A, { categoria: 'INSUMO' })).items[0].productoId,
    ).toBe(GASAS);
    await expect(
      t.servicio.existencias(actor(), SEDE_A, {
        categoria: 'X',
        soloBajoMinimo: 'quizá',
        pagina: 0,
      }),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
  });

  it('sede ajena → SEDE_NO_PERMITIDA; sin clínica → PROHIBIDO', async () => {
    const t = crear();
    await expect(t.servicio.existencias(actor(), SEDE_B, {})).rejects.toBeInstanceOf(
      SedeNoPermitidaError,
    );
    await expect(
      t.servicio.existencias(actor({ clinicaId: null }), SEDE_A, {}),
    ).rejects.toBeInstanceOf(ProhibidoError);
  });
});

describe('ConsultarExistenciasYKardexService.kardex', () => {
  async function conMovimientos() {
    const t = crear();
    const l1 = t.sembrar(AMOXICILINA, 'AMX1', '2027-02-28', '0.00', 1);
    const mover = new MovimientosInventarioMemoria(t.inv);
    const origen = (
      tipo: 'ENTRADA' | 'SALIDA_DISPENSACION',
      n: number,
      ref: string,
      cuando: string,
    ) => ({
      tipo,
      origenTipo: tipo === 'ENTRADA' ? ('ENTRADA' as const) : ('DISPENSACION' as const),
      origenId: `bb000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      origenLineaId: `cc000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      referencia: ref,
      costoUnitario: tipo === 'ENTRADA' ? '850.00' : null,
      ocurridoEn: new Date(cuando),
      registradoPor: USUARIO,
    });
    await mover.mover(
      CLINICA_A,
      SEDE_A,
      AMOXICILINA,
      l1.id,
      '100.00',
      origen('ENTRADA', 1, 'Entrada FV-1', '2026-12-02T15:00:00Z'),
    );
    await mover.mover(
      CLINICA_A,
      SEDE_A,
      AMOXICILINA,
      l1.id,
      '-10.00',
      origen('SALIDA_DISPENSACION', 2, 'RX-000045', '2026-12-03T15:00:00Z'),
    );
    await mover.mover(
      CLINICA_A,
      SEDE_A,
      AMOXICILINA,
      l1.id,
      '-5.00',
      origen('SALIDA_DISPENSACION', 3, 'RX-000046', '2026-12-04T04:30:00Z'),
    );
    return { ...t, lote: l1 };
  }
  const filtro = { productoId: AMOXICILINA, desde: '2026-12-01', hasta: '2026-12-31' };

  it('devuelve los movimientos del más antiguo al más reciente con origen, cantidad con signo, saldo y hora con offset', async () => {
    const t = await conMovimientos();
    const r = await t.servicio.kardex(actor(), SEDE_A, filtro);
    expect(r.items.map((m) => [m.referencia, m.cantidad, m.saldoLote, m.codigoLote])).toEqual([
      ['Entrada FV-1', '100.00', '100.00', 'AMX1'],
      ['RX-000045', '-10.00', '90.00', 'AMX1'],
      ['RX-000046', '-5.00', '85.00', 'AMX1'],
    ]);
    expect(r.items[0].ocurridoEn).toBe('2026-12-02T10:00:00-05:00');
    expect(r.total).toBe(3);
  });

  it('los días son locales: un movimiento del 3 a las 23:30 en Bogotá (04:30 UTC del 4) cae el día 3', async () => {
    const t = await conMovimientos();
    const solo3 = await t.servicio.kardex(actor(), SEDE_A, {
      ...filtro,
      desde: '2026-12-03',
      hasta: '2026-12-03',
    });
    expect(solo3.items.map((m) => m.referencia)).toEqual(['RX-000045', 'RX-000046']);
  });

  it('filtra por lote y no mezcla sedes', async () => {
    const t = await conMovimientos();
    expect(
      (
        await t.servicio.kardex(actor(), SEDE_A, {
          ...filtro,
          loteId: 'aa000000-0000-4000-8000-0000000000ff',
        })
      ).items,
    ).toEqual([]);
    expect((await t.servicio.kardex(actor(), SEDE_A, { ...filtro, loteId: t.lote.id })).total).toBe(
      3,
    );
    const otraSede = await t.servicio.kardex(actor({ sedes: [SEDE_A, SEDE_B] }), SEDE_B, filtro);
    expect(otraSede.items).toEqual([]);
  });

  it('rango de más de un año → DATOS_INVALIDOS (antes de buscar el producto); producto inexistente, de otra clínica o archivado → 404', async () => {
    const t = await conMovimientos();
    await expect(
      t.servicio.kardex(actor(), SEDE_A, {
        productoId: OTRA_CLINICA,
        desde: '2025-01-01',
        hasta: '2026-12-04',
      }),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    await expect(
      t.servicio.kardex(actor(), SEDE_A, { ...filtro, productoId: OTRA_CLINICA }),
    ).rejects.toBeInstanceOf(ProductoNoEncontradoError);
    t.nuevo(OTRA_CLINICA, 'Ajeno', 'INSUMO', CLINICA_B);
    await expect(
      t.servicio.kardex(actor(), SEDE_A, { ...filtro, productoId: OTRA_CLINICA }),
    ).rejects.toBeInstanceOf(ProductoNoEncontradoError);
    t.productos.productos.set(AMOXICILINA, t.productos.productos.get(AMOXICILINA)!.archivar(AHORA));
    await expect(t.servicio.kardex(actor(), SEDE_A, filtro)).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
  });
});
