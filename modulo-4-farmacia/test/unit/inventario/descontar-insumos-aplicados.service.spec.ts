// Feature M4-007
// Dominio (`SalidaAtencion`, `leerInsumosDeAtencion`) y caso de uso «Descontar insumos aplicados» con el
// acceso a datos en memoria. Cada escenario, caso límite, FR y BR de la spec lleva su prueba con su
// nombre. El caso de uso corre dentro de la transacción del inbox: aquí `TransaccionMemoria` la
// reproduce con rollback real.
import { DescontarInsumosAplicadosService } from '../../../src/application/services/inventario/descontar-insumos-aplicados.service';
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { LoteNoValidoError } from '../../../src/domain/errors/lote-no-valido.error';
import { LoteObligatorioError } from '../../../src/domain/errors/lote-obligatorio.error';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import { Producto } from '../../../src/domain/model/catalogo/producto';
import {
  leerInsumosDeAtencion,
  quedoNegativo,
  SalidaAtencion,
} from '../../../src/domain/model/inventario/salida-atencion';
import type { MovimientoInventarioRepositoryPort } from '../../../src/domain/ports/out/inventario/movimiento-inventario.repository.port';
import { TransaccionMemoria } from '../../support/dobles';
import {
  AjustesInventarioMemoria,
  AlmacenInventario,
  LotesMemoria,
  MovimientosInventarioMemoria,
} from '../../support/inventario-memoria';
import { AlmacenProductos, ProductosMemoria } from '../../support/productos-memoria';
import { SalidaAtencionMemoria } from '../../support/salida-atencion-memoria';

const AHORA = new Date('2026-12-04T15:30:00.000Z');
const CLINICA_A = 'c0000000-0000-4000-8000-00000000000a';
const CLINICA_B = 'c0000000-0000-4000-8000-00000000000b';
const SEDE_A = 'a1111111-1111-4111-8111-111111111111';
const SEDE_B = 'b2222222-2222-4222-8222-222222222222';
const MELOXICAM = 'e0000000-0000-4000-8000-000000000001';
const AMOXICILINA = 'e0000000-0000-4000-8000-000000000002';
const GASAS = 'e0000000-0000-4000-8000-000000000003';
const L2309A = 'aa000000-0000-4000-8000-000000000001';
const L_OTRO_PRODUCTO = 'aa000000-0000-4000-8000-000000000002';
const L_OTRA_SEDE = 'aa000000-0000-4000-8000-000000000003';
const L_OTRA_CLINICA = 'aa000000-0000-4000-8000-000000000004';
const SIN_LOTE_GASAS = 'aa000000-0000-4000-8000-000000000005';
const ATENCION = 'a1000000-0000-4000-8000-000000000001';
const LINEA_1 = '11000000-0000-4000-8000-000000000001';
const LINEA_2 = '11000000-0000-4000-8000-000000000002';
const FINALIZADA = '2026-12-04T10:20:00-05:00';

const producto = (id: string, categoria: 'MEDICAMENTO' | 'INSUMO', clinicaId = CLINICA_A) =>
  Producto.crear(
    {
      id,
      clinicaId,
      codigo: `P-${id.slice(-3)}`,
      nombre: `Producto ${id.slice(-3)}`,
      presentacion: 'Caja',
      categoria,
      unidad: 'UNIDAD',
      facturableEnAtencion: true,
      precioBase: '1000',
      categoriaImpuesto: 'EXCLUIDO',
    },
    AHORA,
  );

const insumo = (cambios: Record<string, unknown> = {}) => ({
  lineaId: LINEA_1,
  productoId: MELOXICAM,
  loteId: L2309A,
  codigoLote: 'L2309A',
  nombre: 'Meloxicam inyectable 2 ml',
  cantidad: '1',
  unidad: 'AMPOLLA',
  facturable: true,
  precioBase: '18000.00',
  categoriaImpuesto: 'EXCLUIDO',
  ...cambios,
});

const atencion = (insumos: unknown[], cambios: Record<string, unknown> = {}) => ({
  atencionId: ATENCION,
  tipo: 'URGENCIA',
  sedeId: SEDE_A,
  finalizadaEn: FINALIZADA,
  servicios: [],
  insumos,
  ...cambios,
});

let contadorDeIds = 0;
const ids = {
  nuevoId: () => `bb000000-0000-4000-8000-${String(++contadorDeIds).padStart(12, '0')}`,
};
const reloj = { ahora: () => AHORA };

function crear(opciones: { fallaElMoverNumero?: number } = {}) {
  const productos = new AlmacenProductos();
  const inv = new AlmacenInventario();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(inv);
  for (const p of [
    producto(MELOXICAM, 'MEDICAMENTO'),
    producto(AMOXICILINA, 'MEDICAMENTO'),
    producto(GASAS, 'INSUMO'),
  ]) {
    productos.productos.set(p.id, p);
  }
  const reales = new MovimientosInventarioMemoria(inv);
  let llamadasAMover = 0;
  const movimientos: MovimientoInventarioRepositoryPort = {
    mover: (clinicaId, sedeId, productoId, loteId, cantidad, origen) => {
      llamadasAMover += 1;
      if (llamadasAMover === opciones.fallaElMoverNumero) {
        return Promise.reject(new Error('Falló el acceso a datos (simulado)'));
      }
      return reales.mover(clinicaId, sedeId, productoId, loteId, cantidad, origen);
    },
  };
  const ordenDeCandados: string[] = [];
  const ajustes = new AjustesInventarioMemoria(inv);
  const servicio = new DescontarInsumosAplicadosService(
    new ProductosMemoria(productos),
    new SalidaAtencionMemoria(inv),
    {
      bloquearLote: (clinicaId, sedeId, productoId, loteId) => {
        ordenDeCandados.push(loteId);
        return ajustes.bloquearLote(clinicaId, sedeId, productoId, loteId);
      },
      crear: (a) => ajustes.crear(a),
      listarLotesDeProducto: (c, s2, p2) => ajustes.listarLotesDeProducto(c, s2, p2),
    },
    movimientos,
    new LotesMemoria(inv),
    ids,
    reloj,
  );
  const sembrar = (
    id: string,
    cantidad: string,
    cambios: Partial<{
      clinicaId: string;
      sedeId: string;
      productoId: string;
      codigoLote: string;
      fechaVencimiento: string | null;
    }> = {},
  ) =>
    inv.sembrarLote({
      id,
      clinicaId: CLINICA_A,
      sedeId: SEDE_A,
      productoId: MELOXICAM,
      codigoLote: 'L2309A',
      fechaVencimiento: '2027-09-30',
      cantidadDisponible: cantidad,
      ...cambios,
    });
  const descontar = (datos: unknown, clinicaId = CLINICA_A) =>
    transaccion.ejecutar((tx) => servicio.descontar(clinicaId, datos, tx));
  const saldo = (id: string) => inv.lotes.get(id)?.cantidadDisponible;
  return { servicio, inv, productos, sembrar, descontar, saldo, ordenDeCandados };
}

describe('Dominio: SalidaAtencion y lectura de los insumos del aviso', () => {
  const base = {
    atencionId: ATENCION,
    sedeId: SEDE_A,
    lineaId: LINEA_1,
    productoId: MELOXICAM,
    loteId: L2309A,
    cantidad: '1',
    ocurridoEn: AHORA,
  };

  it('la cantidad con signo es negativa y con 2 decimales (la salida resta)', () => {
    expect(new SalidaAtencion(base).cantidadConSigno).toBe('-1.00');
    expect(new SalidaAtencion({ ...base, cantidad: '0.25' }).cantidadConSigno).toBe('-0.25');
  });

  it('exige cantidad > 0 con máximo 2 decimales, y uuid en los identificadores', () => {
    for (const cantidad of ['0', '-1', '1.005', 'uno', '']) {
      expect(() => new SalidaAtencion({ ...base, cantidad })).toThrow(RangeError);
    }
    expect(() => new SalidaAtencion({ ...base, lineaId: 'x' })).toThrow(RangeError);
    expect(() => new SalidaAtencion({ ...base, loteId: 'x' })).toThrow(RangeError);
  });

  it('loteId nulo es una salida sin lote (va al lote técnico)', () => {
    const s = new SalidaAtencion({ ...base, loteId: null });
    expect(s.esSinLote).toBe(true);
    expect(new SalidaAtencion(base).esSinLote).toBe(false);
  });

  it('quedoNegativo distingue el saldo bajo cero (también -0.01) de 0 y positivos', () => {
    expect(quedoNegativo('-1.00')).toBe(true);
    expect(quedoNegativo('-0.01')).toBe(true);
    expect(quedoNegativo('0.00')).toBe(false);
    expect(quedoNegativo('9.00')).toBe(false);
  });

  it('lee una salida por insumo y toma la fecha de finalizadaEn como el hecho', () => {
    const a = leerInsumosDeAtencion(
      atencion([insumo(), insumo({ lineaId: LINEA_2, loteId: null, codigoLote: null })]),
    );
    expect(a.atencionId).toBe(ATENCION);
    expect(a.salidas.map((s) => [s.lineaId, s.loteId])).toEqual([
      [LINEA_1, L2309A],
      [LINEA_2, null],
    ]);
    expect(a.salidas[0].ocurridoEn.toISOString()).toBe('2026-12-04T15:20:00.000Z');
  });

  it('la misma lineaId repetida dentro de insumos[] es DATOS_INVALIDOS (no se salta en silencio)', () => {
    try {
      leerInsumosDeAtencion(atencion([insumo(), insumo({ cantidad: '2' })]));
      fail('debía lanzar');
    } catch (e) {
      expect(e).toBeInstanceOf(DatosInvalidosError);
      expect((e as DatosInvalidosError).detalles).toEqual([
        { campo: 'insumos[1].lineaId', problema: 'La línea está repetida en el aviso' },
      ]);
    }
    // El mismo uuid en mayúsculas es la misma línea.
    expect(() =>
      leerInsumosDeAtencion(atencion([insumo(), insumo({ lineaId: LINEA_1.toUpperCase() })])),
    ).toThrow(DatosInvalidosError);
  });

  it('sin insumos devuelve una lista vacía', () => {
    expect(leerInsumosDeAtencion(atencion([])).salidas).toEqual([]);
  });

  it('lo que no cumple el contrato es DATOS_INVALIDOS con todos los campos juntos', () => {
    try {
      leerInsumosDeAtencion(
        atencion([insumo({ cantidad: 1 }), insumo({ lineaId: 'x', loteId: undefined })], {
          sedeId: 'x',
          finalizadaEn: 'ayer',
        }),
      );
      fail('debía lanzar');
    } catch (e) {
      expect(e).toBeInstanceOf(DatosInvalidosError);
      const campos = (e as DatosInvalidosError).detalles?.map((d) => d.campo);
      expect(campos).toEqual(
        expect.arrayContaining([
          'sedeId',
          'finalizadaEn',
          'insumos[0].cantidad',
          'insumos[1].lineaId',
          'insumos[1].loteId',
        ]),
      );
    }
    expect(() => leerInsumosDeAtencion(null)).toThrow(DatosInvalidosError);
    expect(() => leerInsumosDeAtencion(atencion([], { insumos: undefined }))).toThrow(
      DatosInvalidosError,
    );
  });
});

describe('Escenarios de la spec', () => {
  it('Escenario «Descuento»: lote L2309A con 10, llega 1 ampolla de ese lote → queda en 9 con una SALIDA_ATENCION', async () => {
    const { inv, sembrar, descontar, saldo } = crear();
    sembrar(L2309A, '10.00');
    const r = await descontar(atencion([insumo()]));
    expect(r).toEqual({
      atencionId: ATENCION,
      descontadas: 1,
      yaRegistradas: 0,
      lotesNegativos: [],
    });
    expect(saldo(L2309A)).toBe('9.00');
    expect(inv.movimientos).toHaveLength(1);
    expect(inv.movimientos[0]).toMatchObject({
      tipo: 'SALIDA_ATENCION',
      origenTipo: 'ATENCION',
      origenId: ATENCION,
      origenLineaId: LINEA_1,
      loteId: L2309A,
      cantidad: '-1.00',
      saldoLote: '9.00',
      registradoPor: null,
      referencia: 'Atención clínica',
    });
    expect(inv.movimientos[0].ocurridoEn.toISOString()).toBe('2026-12-04T15:20:00.000Z');
  });

  it('Escenario «Sin existencia»: lote en 0, se usó 1 → queda en -1, se registra y se reporta el lote negativo', async () => {
    const { inv, sembrar, descontar, saldo } = crear();
    sembrar(L2309A, '0.00');
    const r = await descontar(atencion([insumo()]));
    expect(saldo(L2309A)).toBe('-1.00');
    expect(r.lotesNegativos).toEqual([L2309A]);
    expect(inv.movimientos[0]).toMatchObject({ cantidad: '-1.00', saldoLote: '-1.00' });
  });

  it('Escenario «No facturable»: un insumo con facturable=false también se descuenta', async () => {
    const { inv, sembrar, descontar, saldo } = crear();
    sembrar(SIN_LOTE_GASAS, '50.00', {
      productoId: GASAS,
      codigoLote: 'SIN-LOTE',
      fechaVencimiento: null,
    });
    await descontar(
      atencion([insumo({ productoId: GASAS, loteId: null, codigoLote: null, facturable: false })]),
    );
    expect(saldo(SIN_LOTE_GASAS)).toBe('49.00');
    expect(inv.movimientos).toHaveLength(1);
  });

  it('Escenario «Sin insumos»: no escribe nada y no falla', async () => {
    const { inv, descontar } = crear();
    expect(await descontar(atencion([]))).toEqual({
      atencionId: ATENCION,
      descontadas: 0,
      yaRegistradas: 0,
      lotesNegativos: [],
    });
    expect(inv.movimientos).toHaveLength(0);
  });

  it.each([
    ['de otro producto', L_OTRO_PRODUCTO, { productoId: AMOXICILINA, codigoLote: 'AMX1' }],
    ['de otra sede', L_OTRA_SEDE, { sedeId: SEDE_B }],
    ['de otra clínica', L_OTRA_CLINICA, { clinicaId: CLINICA_B }],
  ])(
    'Escenario «Lote desconocido»: un lote %s lanza LOTE_NO_VALIDO y no descuenta nada (tampoco la línea buena)',
    async (_nombre, loteMalo, cambiosLote) => {
      const { inv, sembrar, descontar, saldo } = crear();
      sembrar(L2309A, '10.00');
      sembrar(loteMalo, '10.00', cambiosLote);
      await expect(
        descontar(
          atencion([insumo(), insumo({ lineaId: LINEA_2, loteId: loteMalo, codigoLote: 'X' })]),
        ),
      ).rejects.toBeInstanceOf(LoteNoValidoError);
      expect(saldo(L2309A)).toBe('10.00');
      expect(saldo(loteMalo)).toBe('10.00');
      expect(inv.movimientos).toHaveLength(0);
    },
  );

  it('Escenario «Lote desconocido»: un lote que no existe lanza LOTE_NO_VALIDO', async () => {
    const { descontar } = crear();
    await expect(descontar(atencion([insumo()]))).rejects.toBeInstanceOf(LoteNoValidoError);
  });

  it('Escenario «Reenvío»: la misma atención otra vez no descuenta dos veces (idempotencia por línea)', async () => {
    const { inv, sembrar, descontar, saldo } = crear();
    sembrar(L2309A, '10.00');
    const datos = atencion([insumo()]);
    await descontar(datos);
    const segunda = await descontar(datos);
    expect(segunda).toMatchObject({ descontadas: 0, yaRegistradas: 1 });
    expect(saldo(L2309A)).toBe('9.00');
    expect(inv.movimientos).toHaveLength(1);
  });
});

describe('Casos límite, FR y BR', () => {
  it('FR-004: si otro aviso con la misma línea termina mientras se espera el candado del lote, no descuenta dos veces', async () => {
    const inv = new AlmacenInventario();
    const transaccion = new TransaccionMemoria();
    transaccion.registrar(inv);
    const productos = new AlmacenProductos();
    productos.productos.set(MELOXICAM, producto(MELOXICAM, 'MEDICAMENTO'));
    inv.sembrarLote({
      id: L2309A,
      clinicaId: CLINICA_A,
      sedeId: SEDE_A,
      productoId: MELOXICAM,
      codigoLote: 'L2309A',
      fechaVencimiento: '2027-09-30',
      cantidadDisponible: '10.00',
    });
    const reales = new SalidaAtencionMemoria(inv);
    const movimientosReales = new MovimientosInventarioMemoria(inv);
    // Simula el aviso concurrente: la primera consulta no ve nada; mientras se espera el candado, el otro
    // aviso confirma su salida; la consulta posterior al candado ya la ve.
    let consultas = 0;
    const salidas = {
      buscarLoteTecnico: reales.buscarLoteTecnico.bind(reales),
      existeSalidaDeLinea: async (clinicaId: string, lineaId: string) => {
        consultas += 1;
        if (consultas === 2) {
          await movimientosReales.mover(clinicaId, SEDE_A, MELOXICAM, L2309A, '-1.00', {
            tipo: 'SALIDA_ATENCION',
            origenTipo: 'ATENCION',
            origenId: ATENCION,
            origenLineaId: lineaId,
            referencia: 'Atención clínica',
            costoUnitario: null,
            ocurridoEn: AHORA,
            registradoPor: null,
          });
        }
        return reales.existeSalidaDeLinea(clinicaId, lineaId);
      },
    };
    const servicio = new DescontarInsumosAplicadosService(
      new ProductosMemoria(productos),
      salidas,
      new AjustesInventarioMemoria(inv),
      movimientosReales,
      new LotesMemoria(inv),
      ids,
      reloj,
    );
    const resultado = await transaccion.ejecutar((tx) =>
      servicio.descontar(CLINICA_A, atencion([insumo()]), tx),
    );
    expect(resultado).toMatchObject({ descontadas: 0, yaRegistradas: 1 });
    expect(inv.lotes.get(L2309A)?.cantidadDisponible).toBe('9.00');
    expect(inv.movimientos).toHaveLength(1);
  });

  it('Caso límite: el lote lo eligió el veterinario y M4 no lo cambia (no usa FEFO ni otro lote)', async () => {
    const { inv, sembrar, descontar, saldo } = crear();
    sembrar(L2309A, '10.00', { fechaVencimiento: '2027-12-31' });
    sembrar('aa000000-0000-4000-8000-0000000000f1', '10.00', {
      codigoLote: 'ANTERIOR',
      fechaVencimiento: '2027-01-31',
    });
    await descontar(atencion([insumo()]));
    expect(saldo(L2309A)).toBe('9.00');
    expect(saldo('aa000000-0000-4000-8000-0000000000f1')).toBe('10.00');
    expect(inv.movimientos[0].loteId).toBe(L2309A);
  });

  it('Caso límite: un lote vencido usado igual se descuenta y queda en el kardex', async () => {
    const { inv, sembrar, descontar, saldo } = crear();
    sembrar(L2309A, '4.00', { fechaVencimiento: '2026-11-01' });
    await descontar(atencion([insumo({ cantidad: '2' })]));
    expect(saldo(L2309A)).toBe('2.00');
    expect(inv.movimientos[0]).toMatchObject({ tipo: 'SALIDA_ATENCION', cantidad: '-2.00' });
  });

  it('un lote que ya estaba negativo sigue bajando (BR-001: los hechos no se rechazan)', async () => {
    const { sembrar, descontar, saldo } = crear();
    sembrar(L2309A, '-3.00');
    const r = await descontar(atencion([insumo({ cantidad: '2.50' })]));
    expect(saldo(L2309A)).toBe('-5.50');
    expect(r.lotesNegativos).toEqual([L2309A]);
  });

  it('FR-002: varias líneas del mismo lote se descuentan una a una y el kardex deja cada saldo', async () => {
    const { inv, sembrar, descontar, saldo } = crear();
    sembrar(L2309A, '3.00');
    await descontar(atencion([insumo(), insumo({ lineaId: LINEA_2, cantidad: '4' })]));
    expect(saldo(L2309A)).toBe('-2.00');
    expect(inv.movimientos.map((m) => m.saldoLote)).toEqual(['2.00', '-2.00']);
  });

  it('FR-004: la idempotencia es por línea: un reenvío con una línea nueva solo descuenta la nueva', async () => {
    const { sembrar, descontar, saldo } = crear();
    sembrar(L2309A, '10.00');
    await descontar(atencion([insumo()]));
    const r = await descontar(atencion([insumo(), insumo({ lineaId: LINEA_2 })]));
    expect(r).toMatchObject({ descontadas: 1, yaRegistradas: 1 });
    expect(saldo(L2309A)).toBe('8.00');
  });

  it('producto sin manejo de lote y loteId nulo: descuenta del lote técnico SIN-LOTE de la sede', async () => {
    const { inv, sembrar, descontar, saldo } = crear();
    sembrar(SIN_LOTE_GASAS, '20.00', {
      productoId: GASAS,
      codigoLote: 'SIN-LOTE',
      fechaVencimiento: null,
    });
    await descontar(
      atencion([insumo({ productoId: GASAS, loteId: null, codigoLote: null, cantidad: '3' })]),
    );
    expect(saldo(SIN_LOTE_GASAS)).toBe('17.00');
    expect(inv.movimientos[0]).toMatchObject({ loteId: SIN_LOTE_GASAS, productoId: GASAS });
  });

  it('producto sin manejo de lote cuyo lote técnico no existe en la sede: lo crea en la misma transacción y la existencia queda negativa (BR-001)', async () => {
    const { inv, sembrar, descontar } = crear();
    // El técnico de otra sede existe, pero no sirve para esta sede.
    sembrar(SIN_LOTE_GASAS, '20.00', {
      productoId: GASAS,
      codigoLote: 'SIN-LOTE',
      fechaVencimiento: null,
      sedeId: SEDE_B,
    });
    const r = await descontar(
      atencion([insumo({ productoId: GASAS, loteId: null, codigoLote: null, cantidad: '3' })]),
    );
    const tecnico = inv.lote(CLINICA_A, SEDE_A, GASAS, 'SIN-LOTE')!;
    expect(tecnico).toMatchObject({ esTecnico: true, fechaVencimiento: null });
    expect(tecnico.cantidadDisponible).toBe('-3.00');
    expect(r).toMatchObject({ descontadas: 1, lotesNegativos: [tecnico.id] });
    expect(inv.movimientos).toHaveLength(1);
    expect(inv.movimientos[0]).toMatchObject({
      loteId: tecnico.id,
      cantidad: '-3.00',
      saldoLote: '-3.00',
    });
    expect(inv.lotes.get(SIN_LOTE_GASAS)?.cantidadDisponible).toBe('20.00');
  });

  it('dos líneas del mismo producto sin lote en un aviso crean un solo lote técnico', async () => {
    const { inv, descontar } = crear();
    await descontar(
      atencion([
        insumo({ productoId: GASAS, loteId: null, codigoLote: null }),
        insumo({ lineaId: LINEA_2, productoId: GASAS, loteId: null, codigoLote: null }),
      ]),
    );
    const tecnicos = [...inv.lotes.values()].filter((l) => l.productoId === GASAS);
    expect(tecnicos).toHaveLength(1);
    expect(tecnicos[0].cantidadDisponible).toBe('-2.00');
  });

  it('carrera por el lote técnico: si otro aviso lo crea entre la búsqueda y la creación, se usa el ya creado sin fallar', async () => {
    const inv = new AlmacenInventario();
    const transaccion = new TransaccionMemoria();
    transaccion.registrar(inv);
    const productos = new AlmacenProductos();
    productos.productos.set(GASAS, producto(GASAS, 'INSUMO'));
    const salidasReales = new SalidaAtencionMemoria(inv);
    // La búsqueda no lo ve (el otro aviso aún no confirma); `asegurar` ya lo encuentra creado.
    const salidas = {
      existeSalidaDeLinea: salidasReales.existeSalidaDeLinea.bind(salidasReales),
      buscarLoteTecnico: async () => {
        inv.sembrarLote({
          id: SIN_LOTE_GASAS,
          clinicaId: CLINICA_A,
          sedeId: SEDE_A,
          productoId: GASAS,
          codigoLote: 'SIN-LOTE',
          fechaVencimiento: null,
          cantidadDisponible: '5.00',
        });
        return null;
      },
    };
    const servicio = new DescontarInsumosAplicadosService(
      new ProductosMemoria(productos),
      salidas,
      new AjustesInventarioMemoria(inv),
      new MovimientosInventarioMemoria(inv),
      new LotesMemoria(inv),
      ids,
      reloj,
    );
    const r = await transaccion.ejecutar((tx) =>
      servicio.descontar(
        CLINICA_A,
        atencion([insumo({ productoId: GASAS, loteId: null, codigoLote: null })]),
        tx,
      ),
    );
    expect(r.descontadas).toBe(1);
    expect([...inv.lotes.values()].filter((l) => l.productoId === GASAS)).toHaveLength(1);
    expect(inv.lotes.get(SIN_LOTE_GASAS)?.cantidadDisponible).toBe('4.00');
  });

  it('producto archivado: se descuenta igual (BR-001, el hecho ya ocurrió), con lote o sin lote', async () => {
    const { inv, productos, sembrar, descontar, saldo } = crear();
    productos.productos.set(GASAS, producto(GASAS, 'INSUMO').archivar(AHORA));
    productos.productos.set(MELOXICAM, producto(MELOXICAM, 'MEDICAMENTO').archivar(AHORA));
    sembrar(L2309A, '10.00');
    sembrar(SIN_LOTE_GASAS, '20.00', {
      productoId: GASAS,
      codigoLote: 'SIN-LOTE',
      fechaVencimiento: null,
    });
    const r = await descontar(
      atencion([
        insumo(),
        insumo({ lineaId: LINEA_2, productoId: GASAS, loteId: null, codigoLote: null }),
      ]),
    );
    expect(r.descontadas).toBe(2);
    expect(saldo(L2309A)).toBe('9.00');
    expect(saldo(SIN_LOTE_GASAS)).toBe('19.00');
    expect(inv.movimientos).toHaveLength(2);
  });

  it('interbloqueo: los candados de lote se toman en orden ascendente de loteId aunque el aviso venga al revés', async () => {
    const { sembrar, descontar, ordenDeCandados } = crear();
    const BAJO = 'aa000000-0000-4000-8000-0000000000a1';
    const MEDIO = 'aa000000-0000-4000-8000-0000000000b2';
    const ALTO = 'aa000000-0000-4000-8000-0000000000c3';
    for (const id of [BAJO, MEDIO, ALTO]) sembrar(id, '10.00', { codigoLote: `L-${id.slice(-2)}` });
    await descontar(
      atencion([
        insumo({ lineaId: LINEA_1, loteId: ALTO }),
        insumo({ lineaId: LINEA_2, loteId: BAJO }),
        insumo({ lineaId: '11000000-0000-4000-8000-000000000003', loteId: MEDIO }),
        insumo({ lineaId: '11000000-0000-4000-8000-000000000004', loteId: ALTO }),
      ]),
    );
    expect(ordenDeCandados).toEqual([BAJO, MEDIO, ALTO]);
  });

  it('interbloqueo: el lote técnico entra en el mismo orden ascendente que los demás', async () => {
    const { inv, sembrar, descontar, ordenDeCandados } = crear();
    // El lote real tiene un id mayor que el técnico que se creará (ids de prueba bb00…): ordena por id.
    sembrar(L2309A, '10.00');
    await descontar(
      atencion([
        insumo(),
        insumo({ lineaId: LINEA_2, productoId: GASAS, loteId: null, codigoLote: null }),
      ]),
    );
    const tecnico = inv.lote(CLINICA_A, SEDE_A, GASAS, 'SIN-LOTE')!;
    expect(ordenDeCandados).toEqual([L2309A, tecnico.id].sort());
  });

  it('producto que maneja lote con loteId nulo lanza LOTE_OBLIGATORIO y no toca el lote técnico', async () => {
    const { inv, sembrar, descontar, saldo } = crear();
    sembrar(SIN_LOTE_GASAS, '20.00', {
      productoId: MELOXICAM,
      codigoLote: 'SIN-LOTE',
      fechaVencimiento: null,
    });
    await expect(
      descontar(atencion([insumo({ loteId: null, codigoLote: null })])),
    ).rejects.toBeInstanceOf(LoteObligatorioError);
    expect(saldo(SIN_LOTE_GASAS)).toBe('20.00');
    expect(inv.movimientos).toHaveLength(0);
  });

  it('producto desconocido (de otra clínica o inexistente) con loteId nulo lanza PRODUCTO_NO_ENCONTRADO', async () => {
    const { descontar } = crear();
    await expect(
      descontar(
        atencion([
          insumo({
            productoId: 'e0000000-0000-4000-8000-0000000000ff',
            loteId: null,
            codigoLote: null,
          }),
        ]),
      ),
    ).rejects.toBeInstanceOf(ProductoNoEncontradoError);
    await expect(
      descontar(
        atencion([insumo({ productoId: GASAS, loteId: null, codigoLote: null })]),
        CLINICA_B,
      ),
    ).rejects.toBeInstanceOf(ProductoNoEncontradoError);
  });

  it('una falla de acceso a datos a mitad del aviso deshace todo (todo o nada); el reintento (otro intento) lo aplica completo', async () => {
    const { inv, sembrar, descontar, saldo } = crear({ fallaElMoverNumero: 2 });
    sembrar(L2309A, '10.00');
    const datos = atencion([insumo(), insumo({ lineaId: LINEA_2 })]);
    await expect(descontar(datos)).rejects.toThrow('simulado');
    expect(saldo(L2309A)).toBe('10.00');
    expect(inv.movimientos).toHaveLength(0);
    await descontar(datos);
    expect(saldo(L2309A)).toBe('8.00');
    expect(inv.movimientos).toHaveLength(2);
  });

  it('aislamiento: la línea ya registrada en otra clínica no cuenta como registrada aquí', async () => {
    const { inv, sembrar, descontar, saldo } = crear();
    sembrar(L2309A, '10.00');
    sembrar('aa000000-0000-4000-8000-0000000000b1', '10.00', { clinicaId: CLINICA_B });
    await descontar(atencion([insumo()]));
    // Misma línea en la clínica B con su propio lote: se descuenta aunque el lineaId sea el mismo.
    const producto2 = producto(MELOXICAM, 'MEDICAMENTO', CLINICA_B);
    expect(producto2.clinicaId).toBe(CLINICA_B);
    await descontar(
      atencion([insumo({ loteId: 'aa000000-0000-4000-8000-0000000000b1' })]),
      CLINICA_B,
    );
    expect(saldo(L2309A)).toBe('9.00');
    expect(saldo('aa000000-0000-4000-8000-0000000000b1')).toBe('9.00');
    expect(inv.movimientos).toHaveLength(2);
  });

  it('datos inválidos: DATOS_INVALIDOS antes de tocar nada', async () => {
    const { inv, sembrar, descontar } = crear();
    sembrar(L2309A, '10.00');
    await expect(descontar(atencion([insumo({ cantidad: '0' })]))).rejects.toBeInstanceOf(
      DatosInvalidosError,
    );
    expect(inv.movimientos).toHaveLength(0);
  });
});
