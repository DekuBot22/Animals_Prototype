// Feature M4-010
// Dominio (`SalidaVenta`, `leerVentaMostrador`, `repartirVenta`) y caso de uso «Descontar productos
// vendidos» con el acceso a datos en memoria. Cada escenario, caso límite, FR y BR de la spec lleva su
// prueba con su nombre. El caso de uso corre dentro de la transacción del inbox: aquí `TransaccionMemoria`
// la reproduce con rollback real. Las pruebas de candados registran el orden real de `bloquearLote` y
// `mover` en un mismo registro.
import { DescontarProductosVendidosService } from '../../../src/application/services/inventario/descontar-productos-vendidos.service';
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import { Producto } from '../../../src/domain/model/catalogo/producto';
import { Lote } from '../../../src/domain/model/inventario/lote';
import {
  leerVentaMostrador,
  repartirVenta,
  SalidaVenta,
} from '../../../src/domain/model/inventario/salida-venta';
import type { MovimientoInventarioRepositoryPort } from '../../../src/domain/ports/out/inventario/movimiento-inventario.repository.port';
import type { SalidaVentaRepositoryPort } from '../../../src/domain/ports/out/inventario/salida-venta.repository.port';
import { TransaccionMemoria } from '../../support/dobles';
import {
  AjustesInventarioMemoria,
  AlmacenInventario,
  LotesMemoria,
  MovimientosInventarioMemoria,
} from '../../support/inventario-memoria';
import { AlmacenProductos, ProductosMemoria } from '../../support/productos-memoria';
import { SalidaAtencionMemoria } from '../../support/salida-atencion-memoria';
import { SalidaVentaMemoria } from '../../support/salida-venta-memoria';

const AHORA = new Date('2026-12-04T15:30:00.000Z');
const ZONA = 'America/Bogota';
const CLINICA_A = 'c0000000-0000-4000-8000-00000000000a';
const CLINICA_B = 'c0000000-0000-4000-8000-00000000000b';
const SEDE_A = 'a1111111-1111-4111-8111-111111111111';
const SEDE_B = 'b2222222-2222-4222-8222-222222222222';
const ALIMENTO = 'e0000000-0000-4000-8000-000000000001';
const GASAS = 'e0000000-0000-4000-8000-000000000003';
const CHAMPU = 'e0000000-0000-4000-8000-000000000004';
const VENTA = 'f5000000-0000-4000-8000-000000000001';
const LINEA_1 = '11000000-0000-4000-8000-000000000001';
const LINEA_2 = '11000000-0000-4000-8000-000000000002';
const LINEA_3 = '11000000-0000-4000-8000-000000000003';
// Registrada el 4 de dic. a las 10:20 en Bogotá: el día local es 2026-12-04.
const REGISTRADA = '2026-12-04T10:20:00-05:00';

const producto = (
  id: string,
  categoria: 'ALIMENTO' | 'INSUMO' | 'ACCESORIO',
  manejaLote: boolean,
  clinicaId = CLINICA_A,
) =>
  Producto.crear(
    {
      id,
      clinicaId,
      codigo: `P-${id.slice(-3)}`,
      nombre: `Producto ${id.slice(-3)}`,
      presentacion: 'Bolsa',
      categoria,
      unidad: 'UNIDAD',
      facturableEnAtencion: false,
      manejaLote,
      precioBase: '1000',
      categoriaImpuesto: 'EXCLUIDO',
    },
    AHORA,
  );

const item = (cambios: Record<string, unknown> = {}) => ({
  lineaId: LINEA_1,
  productoId: ALIMENTO,
  cantidad: '2',
  unidad: 'BOLSA',
  ...cambios,
});

const venta = (items: unknown[], cambios: Record<string, unknown> = {}) => ({
  ventaId: VENTA,
  sedeId: SEDE_A,
  registradaEn: REGISTRADA,
  items,
  ...cambios,
});

let contadorDeIds = 0;
const ids = {
  nuevoId: () => `bb000000-0000-4000-8000-${String(++contadorDeIds).padStart(12, '0')}`,
};
const reloj = { ahora: () => AHORA };

interface OpcionesCrear {
  fallaElMoverNumero?: number;
  /** Se ejecuta justo después de tomar el candado número N (otro aviso termina mientras se esperaba). */
  alBloquear?: (numero: number, inv: AlmacenInventario) => void;
  /** Hace que la primera revisión de idempotencia diga «no» y las siguientes «sí». */
  otroAvisoTerminaDuranteLaEspera?: boolean;
}

function crear(opciones: OpcionesCrear = {}) {
  const productos = new AlmacenProductos();
  const inv = new AlmacenInventario();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(inv);
  for (const p of [
    producto(ALIMENTO, 'ALIMENTO', true),
    producto(GASAS, 'INSUMO', false),
    producto(CHAMPU, 'ACCESORIO', true),
  ]) {
    productos.productos.set(p.id, p);
  }
  // Un solo registro con el orden real de candados y movimientos.
  const registro: string[] = [];
  const reales = new MovimientosInventarioMemoria(inv);
  let llamadasAMover = 0;
  const movimientos: MovimientoInventarioRepositoryPort = {
    mover: (clinicaId, sedeId, productoId, loteId, cantidad, origen) => {
      llamadasAMover += 1;
      if (llamadasAMover === opciones.fallaElMoverNumero) {
        return Promise.reject(new Error('Falló el acceso a datos (simulado)'));
      }
      registro.push(`mover:${loteId}`);
      return reales.mover(clinicaId, sedeId, productoId, loteId, cantidad, origen);
    },
  };
  const ajustes = new AjustesInventarioMemoria(inv);
  const lotesMemoria = new LotesMemoria(inv);
  let candados = 0;
  const ventasMemoria = new SalidaVentaMemoria(inv);
  let revisiones = 0;
  const ventas: SalidaVentaRepositoryPort = {
    existeSalidaDeLinea: async (clinicaId, lineaId) => {
      revisiones += 1;
      if (opciones.otroAvisoTerminaDuranteLaEspera) return revisiones > 1;
      return ventasMemoria.existeSalidaDeLinea(clinicaId, lineaId);
    },
    listarLotesVigentesConExistencia: (c, s, p, hoy) =>
      ventasMemoria.listarLotesVigentesConExistencia(c, s, p, hoy),
  };
  const servicio = new DescontarProductosVendidosService(
    new ProductosMemoria(productos),
    ventas,
    new SalidaAtencionMemoria(inv),
    {
      bloquearLote: async (clinicaId, sedeId, productoId, loteId) => {
        registro.push(`bloquear:${loteId}`);
        candados += 1;
        const lote = await ajustes.bloquearLote(clinicaId, sedeId, productoId, loteId);
        opciones.alBloquear?.(candados, inv);
        // Devuelve el saldo vigente en el momento del candado (como el UPDATE ... + lectura de la base).
        return lote && (inv.lotes.get(loteId) ?? lote);
      },
      crear: (a) => ajustes.crear(a),
      listarLotesDeProducto: (c, s2, p2) => ajustes.listarLotesDeProducto(c, s2, p2),
    },
    movimientos,
    {
      // Registra cada creación de lote (INSERT) en el mismo orden que los candados y los movimientos.
      asegurar: async (nuevo) => {
        const asegurado = await lotesMemoria.asegurar(nuevo);
        if (asegurado.id === nuevo.id) registro.push(`crear:${nuevo.id}:${nuevo.productoId}`);
        return asegurado;
      },
    },
    ids,
    reloj,
  );
  const sembrar = (
    id: string,
    cantidad: string,
    fechaVencimiento: string | null,
    cambios: Partial<{
      clinicaId: string;
      sedeId: string;
      productoId: string;
      codigoLote: string;
    }> = {},
  ) =>
    inv.sembrarLote({
      id,
      clinicaId: CLINICA_A,
      sedeId: SEDE_A,
      productoId: ALIMENTO,
      codigoLote: fechaVencimiento === null ? 'SIN-LOTE' : `L-${id.slice(-3)}`,
      fechaVencimiento,
      cantidadDisponible: cantidad,
      ...cambios,
    });
  const descontar = (datos: unknown, clinicaId = CLINICA_A, zona = ZONA) =>
    transaccion.ejecutar((tx) => servicio.descontar(clinicaId, zona, datos, tx));
  const saldo = (id: string) => inv.lotes.get(id)?.cantidadDisponible;
  const delKardex = (loteId: string) => inv.movimientos.filter((m) => m.loteId === loteId);
  return { servicio, inv, productos, sembrar, descontar, saldo, delKardex, registro };
}

const lote = (id: string, vence: string | null, cantidad: string, codigo = `L-${id.slice(-3)}`) =>
  new Lote({
    id,
    clinicaId: CLINICA_A,
    sedeId: SEDE_A,
    productoId: ALIMENTO,
    codigoLote: vence === null ? 'SIN-LOTE' : codigo,
    fechaVencimiento: vence,
    cantidadDisponible: cantidad,
    esTecnico: vence === null,
    creadoEn: AHORA,
  });
const L1 = 'aa000000-0000-4000-8000-000000000001';
const L2 = 'aa000000-0000-4000-8000-000000000002';
const L3 = 'aa000000-0000-4000-8000-000000000003';
const L4 = 'aa000000-0000-4000-8000-000000000004';
const TEC = 'aa000000-0000-4000-8000-000000000009';

describe('Dominio: SalidaVenta y lectura de los items del aviso', () => {
  const base = {
    ventaId: VENTA,
    sedeId: SEDE_A,
    lineaId: LINEA_1,
    productoId: ALIMENTO,
    cantidad: '2',
    unidad: 'BOLSA',
    ocurridoEn: AHORA,
  };

  it('guarda la cantidad con 2 decimales', () => {
    expect(new SalidaVenta(base).cantidad).toBe('2.00');
    expect(new SalidaVenta({ ...base, cantidad: '0.5' }).cantidad).toBe('0.50');
  });

  it('exige cantidad > 0 con máximo 2 decimales, uuid en los identificadores y unidad', () => {
    for (const cantidad of ['0', '-1', '1.005', 'uno', '']) {
      expect(() => new SalidaVenta({ ...base, cantidad })).toThrow(RangeError);
    }
    expect(() => new SalidaVenta({ ...base, lineaId: 'x' })).toThrow(RangeError);
    expect(() => new SalidaVenta({ ...base, unidad: ' ' })).toThrow(RangeError);
  });

  it('lee una salida por línea y toma registradaEn como el hecho', () => {
    const v = leerVentaMostrador(venta([item(), item({ lineaId: LINEA_2, cantidad: '0.25' })]));
    expect(v.ventaId).toBe(VENTA);
    expect(v.salidas.map((s) => [s.lineaId, s.cantidad])).toEqual([
      [LINEA_1, '2.00'],
      [LINEA_2, '0.25'],
    ]);
    expect(v.salidas[0].ocurridoEn.toISOString()).toBe('2026-12-04T15:20:00.000Z');
  });

  it('exige al menos una línea (items vacío o ausente es DATOS_INVALIDOS)', () => {
    expect(() => leerVentaMostrador(venta([]))).toThrow(DatosInvalidosError);
    expect(() => leerVentaMostrador(venta([], { items: undefined }))).toThrow(DatosInvalidosError);
  });

  it('la misma lineaId repetida dentro de items[] es DATOS_INVALIDOS (también en mayúsculas)', () => {
    try {
      leerVentaMostrador(venta([item(), item({ cantidad: '3' })]));
      fail('debía lanzar');
    } catch (e) {
      expect((e as DatosInvalidosError).detalles).toEqual([
        { campo: 'items[1].lineaId', problema: 'La línea está repetida en el aviso' },
      ]);
    }
    expect(() =>
      leerVentaMostrador(venta([item(), item({ lineaId: LINEA_1.toUpperCase() })])),
    ).toThrow(DatosInvalidosError);
  });

  it('lo que no cumple el contrato es DATOS_INVALIDOS con todos los campos juntos', () => {
    try {
      leerVentaMostrador(
        venta([item({ cantidad: 1 }), item({ lineaId: 'x', unidad: '' })], {
          sedeId: 'x',
          registradaEn: 'ayer',
        }),
      );
      fail('debía lanzar');
    } catch (e) {
      expect(e).toBeInstanceOf(DatosInvalidosError);
      expect((e as DatosInvalidosError).detalles?.map((d) => d.campo)).toEqual(
        expect.arrayContaining([
          'sedeId',
          'registradaEn',
          'items[0].cantidad',
          'items[1].lineaId',
          'items[1].unidad',
        ]),
      );
    }
    expect(() => leerVentaMostrador(null)).toThrow(DatosInvalidosError);
    expect(() => leerVentaMostrador(venta([item({ cantidad: '0.125' })]))).toThrow(
      DatosInvalidosError,
    );
  });
});

describe('Dominio: repartirVenta (FEFO sobre los lotes ya bloqueados)', () => {
  it('toma primero el lote que vence antes y completa con el siguiente', () => {
    const r = repartirVenta(
      [lote(L2, '2027-06-30', '5.00'), lote(L1, '2027-01-31', '1.00')],
      '3.00',
      '2026-12-04',
    );
    expect(r.deLotes).toEqual([
      { loteId: L1, cantidad: '1.00' },
      { loteId: L2, cantidad: '2.00' },
    ]);
    expect(r.faltante).toBe('0.00');
  });

  it('el día del vencimiento todavía cuenta; al día siguiente ya no', () => {
    const l = [lote(L1, '2026-12-04', '5.00')];
    expect(repartirVenta(l, '2.00', '2026-12-04').deLotes).toEqual([
      { loteId: L1, cantidad: '2.00' },
    ]);
    const vencido = repartirVenta(l, '2.00', '2026-12-05');
    expect(vencido.deLotes).toEqual([]);
    expect(vencido.faltante).toBe('2.00');
  });

  it('no ofrece el lote técnico ni lotes sin existencia o negativos; lo que falta es el faltante', () => {
    const r = repartirVenta(
      [
        lote(TEC, null, '50.00'),
        lote(L1, '2027-01-31', '0.00'),
        lote(L2, '2027-02-28', '-3.00'),
        lote(L3, '2027-03-31', '1.50'),
      ],
      '4.00',
      '2026-12-04',
    );
    expect(r.deLotes).toEqual([{ loteId: L3, cantidad: '1.50' }]);
    expect(r.faltante).toBe('2.50');
  });
});

describe('Escenarios de la spec', () => {
  it('Escenario «Descuento»: alimento con un lote de 10, llega una venta de 2 → el lote queda en 8 con una SALIDA_VENTA', async () => {
    const t = crear();
    t.sembrar(L1, '10.00', '2027-09-30');
    const r = await t.descontar(venta([item()]));
    expect(t.saldo(L1)).toBe('8.00');
    expect(t.delKardex(L1)).toHaveLength(1);
    expect(t.delKardex(L1)[0]).toMatchObject({
      tipo: 'SALIDA_VENTA',
      cantidad: '-2.00',
      saldoLote: '8.00',
      origenTipo: 'VENTA_MOSTRADOR',
      origenId: VENTA,
      origenLineaId: LINEA_1,
      referencia: 'Venta de mostrador',
      registradoPor: null,
    });
    expect(r).toEqual({
      ventaId: VENTA,
      lineasDescontadas: 1,
      lineasYaRegistradas: 0,
      lotesNegativos: [],
    });
  });

  it('Escenario «Varios lotes»: lotes de 1 y de 5, llega una venta de 3 → salen 1 del primero y 2 del segundo (FEFO)', async () => {
    const t = crear();
    t.sembrar(L2, '5.00', '2027-06-30');
    t.sembrar(L1, '1.00', '2027-01-31');
    await t.descontar(venta([item({ cantidad: '3' })]));
    expect(t.saldo(L1)).toBe('0.00');
    expect(t.saldo(L2)).toBe('3.00');
    expect(t.delKardex(L1)[0]).toMatchObject({ cantidad: '-1.00', origenLineaId: LINEA_1 });
    expect(t.delKardex(L2)[0]).toMatchObject({ cantidad: '-2.00', origenLineaId: LINEA_1 });
  });

  it('Escenario «No alcanza»: un lote con 1, llega una venta de 3 → sale 1 del lote y 2 del lote técnico, que queda en -2', async () => {
    const t = crear();
    t.sembrar(L1, '1.00', '2027-09-30');
    t.sembrar(TEC, '0.00', null);
    const r = await t.descontar(venta([item({ cantidad: '3' })]));
    expect(t.saldo(L1)).toBe('0.00');
    expect(t.saldo(TEC)).toBe('-2.00');
    expect(t.delKardex(TEC)[0]).toMatchObject({ tipo: 'SALIDA_VENTA', cantidad: '-2.00' });
    expect(r.lotesNegativos).toEqual([TEC]);
  });

  it('Escenario «Solo vencidos»: un único lote vencido con existencia, llega una venta de 2 → no se toca el vencido y salen 2 del técnico, en negativo', async () => {
    const t = crear();
    t.sembrar(L1, '9.00', '2026-12-03'); // venció ayer
    const r = await t.descontar(venta([item()]));
    expect(t.saldo(L1)).toBe('9.00');
    expect(t.delKardex(L1)).toHaveLength(0);
    const tecnico = [...t.inv.lotes.values()].find((l) => l.esTecnico)!;
    expect(tecnico.cantidadDisponible).toBe('-2.00');
    expect(r.lotesNegativos).toEqual([tecnico.id]);
  });

  it('Escenario «Reenvío»: la misma venta llega otra vez → no se descuenta dos veces', async () => {
    const t = crear();
    t.sembrar(L1, '10.00', '2027-09-30');
    await t.descontar(venta([item()]));
    const segunda = await t.descontar(venta([item()]));
    expect(t.saldo(L1)).toBe('8.00');
    expect(t.inv.movimientos).toHaveLength(1);
    expect(segunda).toMatchObject({ lineasDescontadas: 0, lineasYaRegistradas: 1 });
  });
});

describe('Casos límite', () => {
  it('el día del vencimiento todavía cuenta: un lote que vence hoy (día local de la venta) se descuenta', async () => {
    const t = crear();
    t.sembrar(L1, '10.00', '2026-12-04');
    await t.descontar(venta([item()]));
    expect(t.saldo(L1)).toBe('8.00');
  });

  it('«hoy» es el día local de la clínica en el momento de la venta, no el del servidor (23:30 en Bogotá ya es el día siguiente en UTC)', async () => {
    const t = crear();
    t.sembrar(L1, '10.00', '2026-12-04');
    await t.descontar(venta([item()], { registradaEn: '2026-12-04T23:30:00-05:00' }));
    expect(t.saldo(L1)).toBe('8.00');
    // Una hora después ya es 5 de dic. en Bogotá: el lote venció.
    const u = crear();
    u.sembrar(L1, '10.00', '2026-12-04');
    await u.descontar(venta([item()], { registradaEn: '2026-12-05T00:30:00-05:00' }));
    expect(u.saldo(L1)).toBe('10.00');
  });

  it('FEFO entre vigentes: nunca toca un lote vencido aunque venza antes y tenga existencia', async () => {
    const t = crear();
    t.sembrar(L1, '4.00', '2026-11-01'); // vencido
    t.sembrar(L2, '4.00', '2027-02-01');
    t.sembrar(L3, '4.00', '2027-01-01');
    await t.descontar(venta([item({ cantidad: '6' })]));
    expect(t.saldo(L1)).toBe('4.00');
    expect(t.saldo(L3)).toBe('0.00');
    expect(t.saldo(L2)).toBe('2.00');
  });

  it('el faltante crea el lote técnico SIN-LOTE de la sede si todavía no existe', async () => {
    const t = crear();
    t.sembrar(L1, '1.00', '2027-09-30');
    await t.descontar(venta([item({ cantidad: '3' })]));
    const tecnicos = [...t.inv.lotes.values()].filter((l) => l.esTecnico);
    expect(tecnicos).toHaveLength(1);
    expect(tecnicos[0]).toMatchObject({
      codigoLote: 'SIN-LOTE',
      sedeId: SEDE_A,
      productoId: ALIMENTO,
      cantidadDisponible: '-2.00',
    });
  });

  it('producto sin manejo de lote: todo sale del lote técnico, aunque haya otro lote vigente con existencia', async () => {
    const t = crear();
    const otro = t.sembrar(L1, '10.00', '2027-09-30', { productoId: GASAS });
    t.sembrar(TEC, '20.00', null, { productoId: GASAS });
    await t.descontar(venta([item({ productoId: GASAS, cantidad: '5' })]));
    expect(t.saldo(TEC)).toBe('15.00');
    expect(t.saldo(otro.id)).toBe('10.00');
  });

  it('producto sin manejo de lote cuyo técnico no existe: se crea y queda en negativo', async () => {
    const t = crear();
    await t.descontar(venta([item({ productoId: GASAS, cantidad: '3' })]));
    const tecnico = [...t.inv.lotes.values()].find((l) => l.productoId === GASAS)!;
    expect(tecnico).toMatchObject({ esTecnico: true, cantidadDisponible: '-3.00' });
  });

  it('idempotencia por línea con varios lotes: una línea ya repartida en dos lotes no se vuelve a repartir', async () => {
    const t = crear();
    t.sembrar(L1, '1.00', '2027-01-31');
    t.sembrar(L2, '5.00', '2027-06-30');
    await t.descontar(venta([item({ cantidad: '3' })]));
    expect(t.inv.movimientos).toHaveLength(2);
    // Otro aviso (otro ventaId) con la misma línea: no mueve nada.
    const r = await t.descontar(
      venta([item({ cantidad: '3' })], { ventaId: 'f5000000-0000-4000-8000-000000000002' }),
    );
    expect(r).toMatchObject({ lineasDescontadas: 0, lineasYaRegistradas: 1 });
    expect(t.inv.movimientos).toHaveLength(2);
    expect(t.saldo(L2)).toBe('3.00');
  });

  it('un aviso con una línea ya registrada y otra nueva descuenta solo la nueva', async () => {
    const t = crear();
    t.sembrar(L1, '10.00', '2027-09-30');
    await t.descontar(venta([item()]));
    const r = await t.descontar(venta([item(), item({ lineaId: LINEA_2, cantidad: '1' })]));
    expect(r).toMatchObject({ lineasDescontadas: 1, lineasYaRegistradas: 1 });
    expect(t.saldo(L1)).toBe('7.00');
  });

  it('dos líneas del mismo aviso para el mismo producto reparten sobre el saldo que dejó la primera', async () => {
    const t = crear();
    t.sembrar(L1, '4.00', '2027-01-31');
    t.sembrar(L2, '10.00', '2027-06-30');
    await t.descontar(venta([item({ cantidad: '3' }), item({ lineaId: LINEA_2, cantidad: '3' })]));
    expect(t.saldo(L1)).toBe('0.00');
    expect(t.saldo(L2)).toBe('8.00');
    expect(t.delKardex(L1).map((m) => [m.origenLineaId, m.cantidad])).toEqual([
      [LINEA_1, '-3.00'],
      [LINEA_2, '-1.00'],
    ]);
    expect(t.delKardex(L2).map((m) => [m.origenLineaId, m.cantidad])).toEqual([[LINEA_2, '-2.00']]);
  });

  it('cantidades con decimales se reparten sin perder centavos de unidad', async () => {
    const t = crear();
    t.sembrar(L1, '0.30', '2027-01-31');
    t.sembrar(L2, '5.00', '2027-06-30');
    await t.descontar(venta([item({ cantidad: '1.25' })]));
    expect(t.saldo(L1)).toBe('0.00');
    expect(t.saldo(L2)).toBe('4.05');
  });

  it('producto archivado: el hecho ya ocurrió y se descuenta igual (BR-001)', async () => {
    const t = crear();
    t.sembrar(L1, '10.00', '2027-09-30');
    t.productos.productos.set(ALIMENTO, t.productos.productos.get(ALIMENTO)!.archivar(AHORA));
    await t.descontar(venta([item()]));
    expect(t.saldo(L1)).toBe('8.00');
  });

  it('un lote de otra sede o de otra clínica no se toca aunque sea del mismo producto', async () => {
    const t = crear();
    const otraSede = t.sembrar(L1, '10.00', '2027-01-31', { sedeId: SEDE_B });
    const otraClinica = t.sembrar(L2, '10.00', '2027-01-31', { clinicaId: CLINICA_B });
    const propio = t.sembrar(L3, '10.00', '2027-06-30');
    await t.descontar(venta([item()]));
    expect(t.saldo(otraSede.id)).toBe('10.00');
    expect(t.saldo(otraClinica.id)).toBe('10.00');
    expect(t.saldo(propio.id)).toBe('8.00');
  });

  it('producto desconocido en la clínica: PRODUCTO_NO_ENCONTRADO y no se descuenta nada (tampoco las demás líneas)', async () => {
    const t = crear();
    t.sembrar(L1, '10.00', '2027-09-30');
    await expect(
      t.descontar(
        venta([
          item(),
          item({ lineaId: LINEA_2, productoId: 'ffffffff-ffff-4fff-8fff-ffffffffffff' }),
        ]),
      ),
    ).rejects.toBeInstanceOf(ProductoNoEncontradoError);
    expect(t.saldo(L1)).toBe('10.00');
    expect(t.inv.movimientos).toHaveLength(0);
  });

  it('el producto de otra clínica es desconocido para esta (aislamiento por clínica)', async () => {
    const t = crear();
    t.productos.productos.set(CHAMPU, producto(CHAMPU, 'ACCESORIO', true, CLINICA_B));
    await expect(t.descontar(venta([item({ productoId: CHAMPU })]))).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
  });

  it('datos inválidos: DATOS_INVALIDOS y no se toca nada', async () => {
    const t = crear();
    t.sembrar(L1, '10.00', '2027-09-30');
    await expect(
      t.descontar(venta([item(), item({ lineaId: LINEA_2, cantidad: '0' })])),
    ).rejects.toBeInstanceOf(DatosInvalidosError);
    expect(t.saldo(L1)).toBe('10.00');
  });

  it('todo o nada: si falla el segundo movimiento, no queda ni el primero y el reintento lo aplica completo', async () => {
    const t = crear({ fallaElMoverNumero: 2 });
    t.sembrar(L1, '10.00', '2027-09-30');
    const aviso = venta([item(), item({ lineaId: LINEA_2, cantidad: '1' })]);
    await expect(t.descontar(aviso)).rejects.toThrow('simulado');
    expect(t.saldo(L1)).toBe('10.00');
    expect(t.inv.movimientos).toHaveLength(0);
    await t.descontar(aviso);
    expect(t.saldo(L1)).toBe('7.00');
  });
});

describe('Candados y reparto con saldos bloqueados', () => {
  it('interbloqueo: los candados de TODOS los lotes de TODAS las líneas se toman una sola vez, en orden ascendente, antes del primer movimiento', async () => {
    const t = crear();
    // Ids al revés del orden de vencimiento y de las líneas.
    t.sembrar(L4, '5.00', '2027-01-31');
    t.sembrar(L2, '5.00', '2027-02-28', { productoId: CHAMPU });
    t.sembrar(L3, '5.00', '2027-03-31');
    t.sembrar(TEC, '0.00', null);
    await t.descontar(
      venta([
        item({ cantidad: '6' }),
        item({ lineaId: LINEA_2, productoId: CHAMPU, cantidad: '1' }),
        item({ lineaId: LINEA_3, cantidad: '1' }),
      ]),
    );
    const bloqueos = t.registro.filter((r) => r.startsWith('bloquear:')).map((r) => r.slice(9));
    // También el técnico de CHAMPU (con lote, sin técnico): se crea antes de los candados y se bloquea con ellos.
    expect(bloqueos).toHaveLength(5);
    expect(bloqueos).toEqual(expect.arrayContaining([L2, L3, L4, TEC]));
    expect(bloqueos).toEqual([...bloqueos].sort());
    expect(new Set(bloqueos).size).toBe(bloqueos.length);
    const primerMover = t.registro.findIndex((r) => r.startsWith('mover:'));
    const ultimoBloqueo = t.registro.map((r) => r.startsWith('bloquear:')).lastIndexOf(true);
    expect(ultimoBloqueo).toBeLessThan(primerMover);
  });

  it('el reparto usa las existencias del candado, no las leídas antes: si otro aviso bajó el lote mientras se esperaba, lo que falta sale del técnico', async () => {
    // Al elegir candidatos el lote tiene 5; otro aviso lo deja en 1 antes de que este tome el candado.
    const t = crear({
      alBloquear: (numero, inv) => {
        const l = inv.lotes.get(L1)!;
        if (numero === 1 && l.cantidadDisponible === '5.00') {
          inv.lotes.set(L1, new Lote({ ...l, cantidadDisponible: '1.00' }));
        }
      },
    });
    t.sembrar(L1, '5.00', '2027-09-30');
    t.sembrar(TEC, '0.00', null);
    await t.descontar(venta([item({ cantidad: '3' })]));
    expect(t.saldo(L1)).toBe('0.00');
    expect(t.saldo(TEC)).toBe('-2.00');
    expect(t.delKardex(L1)[0]).toMatchObject({ cantidad: '-1.00', saldoLote: '0.00' });
  });

  it('segunda revisión de idempotencia: si otro aviso con la misma línea terminó mientras se esperaba el candado, no se descuenta dos veces', async () => {
    const t = crear({ otroAvisoTerminaDuranteLaEspera: true });
    t.sembrar(L1, '10.00', '2027-09-30');
    const r = await t.descontar(venta([item()]));
    expect(r).toMatchObject({ lineasDescontadas: 0, lineasYaRegistradas: 1 });
    expect(t.saldo(L1)).toBe('10.00');
    expect(t.inv.movimientos).toHaveLength(0);
  });

  it('ninguna creación de lote ocurre después del primer candado: los técnicos de todos los productos se crean antes, en orden ascendente de productoId', async () => {
    const t = crear();
    // Ninguno de los tres productos tiene técnico: el aviso los trae en orden cruzado (CHAMPU, ALIMENTO, GASAS).
    t.sembrar(L1, '1.00', '2027-09-30');
    await t.descontar(
      venta([
        item({ lineaId: LINEA_1, productoId: CHAMPU, cantidad: '1' }),
        item({ lineaId: LINEA_2, productoId: ALIMENTO, cantidad: '3' }),
        item({ lineaId: LINEA_3, productoId: GASAS, cantidad: '1' }),
      ]),
    );
    const creaciones = t.registro.filter((r) => r.startsWith('crear:'));
    expect(creaciones.map((r) => r.split(':')[2])).toEqual([ALIMENTO, GASAS, CHAMPU]);
    const ultimaCreacion = t.registro.map((r) => r.startsWith('crear:')).lastIndexOf(true);
    const primerCandado = t.registro.findIndex((r) => r.startsWith('bloquear:'));
    expect(ultimaCreacion).toBeGreaterThan(-1);
    expect(ultimaCreacion).toBeLessThan(primerCandado);
    // Los candados siguen en orden ascendente de loteId y todo candado precede al primer movimiento.
    const bloqueos = t.registro.filter((r) => r.startsWith('bloquear:')).map((r) => r.slice(9));
    expect(bloqueos).toEqual([...bloqueos].sort());
    const iMover = t.registro.findIndex((r) => r.startsWith('mover:'));
    expect(t.registro.map((r) => r.startsWith('bloquear:')).lastIndexOf(true)).toBeLessThan(iMover);
    // El técnico del producto con lote se crea aunque el lote alcance a medias: el faltante sale de él.
    const tecnico = [...t.inv.lotes.values()].find(
      (l) => l.esTecnico && l.productoId === ALIMENTO,
    )!;
    expect(t.saldo(tecnico.id)).toBe('-2.00');
  });

  it('dos avisos con los mismos productos en orden cruzado crean los técnicos y toman los candados en la misma secuencia', async () => {
    const corrida = async (orden: string[]) => {
      const t = crear();
      await t.descontar(
        venta(
          orden.map((productoId, i) =>
            item({ lineaId: `11000000-0000-4000-8000-00000000010${i}`, productoId, cantidad: '1' }),
          ),
        ),
      );
      const nombres = new Map([...t.inv.lotes.values()].map((l) => [l.id, l.productoId]));
      return t.registro
        .filter((r) => !r.startsWith('mover:'))
        .map((r) =>
          r.startsWith('crear:')
            ? `crear:${r.split(':')[2]}`
            : `bloquear:${nombres.get(r.slice(9))}`,
        );
    };
    const avisoA = await corrida([ALIMENTO, GASAS]);
    const avisoB = await corrida([GASAS, ALIMENTO]);
    expect(avisoA).toEqual(avisoB);
    expect(avisoA.filter((r) => r.startsWith('crear:')).map((r) => r.slice(6))).toEqual([
      ALIMENTO,
      GASAS,
    ]);
    // Ninguna creación después del primer candado, en ninguno de los dos órdenes.
    for (const secuencia of [avisoA, avisoB]) {
      const ultimaCreacion = secuencia.map((r) => r.startsWith('crear:')).lastIndexOf(true);
      expect(ultimaCreacion).toBeLessThan(secuencia.findIndex((r) => r.startsWith('bloquear:')));
    }
  });
});
