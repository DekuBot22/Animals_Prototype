// Feature M4-003
// Dominio de inventario: validación de la entrada, lote por producto, lote técnico, kardex e importes.
import { CantidadInvalidaError } from '../../../src/domain/errors/cantidad-invalida.error';
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { LoteObligatorioError } from '../../../src/domain/errors/lote-obligatorio.error';
import { LoteVencidoError } from '../../../src/domain/errors/lote-vencido.error';
import { Producto } from '../../../src/domain/model/catalogo/producto';
import {
  loteDeItem,
  subtotalDeItem,
  validarEntrada,
  valorTotal,
} from '../../../src/domain/model/inventario/entrada-mercancia';
import { Lote, normalizarCodigoLote } from '../../../src/domain/model/inventario/lote';
import {
  MovimientoInventario,
  validarMovimiento,
} from '../../../src/domain/model/inventario/movimiento-inventario';

const PROVEEDOR = 'f1111111-1111-4111-8111-111111111111';
const PRODUCTO = 'e0000000-0000-4000-8000-000000000001';
const CLINICA = 'c0000000-0000-4000-8000-00000000000a';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const AHORA = new Date('2026-12-04T15:30:00.000Z');

const comando = (cambios: Record<string, unknown> = {}, item: Record<string, unknown> = {}) => ({
  proveedorId: PROVEEDOR,
  documentoProveedor: 'FV-10234',
  items: [
    {
      productoId: PRODUCTO,
      codigoLote: 'AMX0925',
      fechaVencimiento: '2027-09-30',
      cantidad: '100',
      costoUnitario: '850',
      ...item,
    },
  ],
  ...cambios,
});

const producto = (categoria: string, unidad = 'UNIDAD') =>
  Producto.crear(
    {
      id: PRODUCTO,
      clinicaId: CLINICA,
      codigo: 'P-1',
      nombre: 'Producto',
      presentacion: 'Caja',
      categoria,
      unidad,
      facturableEnAtencion: true,
      precioBase: '1000',
      categoriaImpuesto: 'EXCLUIDO',
    },
    AHORA,
  );

function falla(trabajo: () => unknown): unknown {
  try {
    trabajo();
  } catch (e) {
    return e;
  }
  throw new Error('Debía fallar');
}

describe('validarEntrada', () => {
  it('normaliza: lote en mayúsculas, cantidad y costo con 2 decimales como texto', () => {
    const v = validarEntrada(
      comando({}, { codigoLote: ' amx0925 ', cantidad: '100', costoUnitario: '850.5' }),
    );
    expect(v.items).toEqual([
      {
        productoId: PRODUCTO,
        codigoLote: 'AMX0925',
        fechaVencimiento: '2027-09-30',
        cantidad: '100.00',
        costoUnitario: '850.50',
      },
    ]);
    expect(v.documentoProveedor).toBe('FV-10234');
    expect(v.observaciones).toBeNull();
  });

  it('junta todas las faltas de datos con su campo (DATOS_INVALIDOS)', () => {
    const error = falla(() =>
      validarEntrada({
        proveedorId: 'no-uuid',
        documentoProveedor: '  ',
        items: [
          {
            productoId: 'x',
            codigoLote: '¡!',
            fechaVencimiento: '2027-02-30',
            cantidad: '1',
            costoUnitario: '-1',
          },
        ],
      }),
    ) as DatosInvalidosError;
    expect(error).toBeInstanceOf(DatosInvalidosError);
    expect(error.detalles?.map((d) => d.campo).sort()).toEqual(
      [
        'documentoProveedor',
        'items[0].codigoLote',
        'items[0].costoUnitario',
        'items[0].fechaVencimiento',
        'items[0].productoId',
        'proveedorId',
      ].sort(),
    );
  });

  it.each([[undefined], [[]], ['no es lista']])(
    'items %p: debe traer al menos un ítem',
    (items) => {
      const error = falla(() => validarEntrada(comando({ items }))) as DatosInvalidosError;
      expect(error.detalles).toEqual([{ campo: 'items', problema: 'Debe traer al menos un ítem' }]);
    },
  );

  it.each([['0'], ['-3'], ['1.234'], [10], [null], [undefined], ['abc'], ['0.00']])(
    'cantidad %p: CANTIDAD_INVALIDA',
    (cantidad) => {
      const error = falla(() => validarEntrada(comando({}, { cantidad }))) as CantidadInvalidaError;
      expect(error).toBeInstanceOf(CantidadInvalidaError);
      expect(error.detalles?.[0].campo).toBe('items[0].cantidad');
    },
  );

  it('las faltas de datos van antes que la cantidad inválida', () => {
    expect(() => validarEntrada(comando({ proveedorId: 'x' }, { cantidad: '0' }))).toThrow(
      DatosInvalidosError,
    );
  });

  it('el costo 0 es válido y un número JSON no (texto decimal)', () => {
    expect(validarEntrada(comando({}, { costoUnitario: '0' })).items[0].costoUnitario).toBe('0.00');
    expect(() => validarEntrada(comando({}, { costoUnitario: 850 }))).toThrow(DatosInvalidosError);
  });

  it('SIN-LOTE es un código reservado', () => {
    const error = falla(() =>
      validarEntrada(comando({}, { codigoLote: 'sin-lote' })),
    ) as DatosInvalidosError;
    expect(error.detalles?.[0].campo).toBe('items[0].codigoLote');
  });

  it('código y fecha vacíos se toman como ausentes', () => {
    const v = validarEntrada(comando({}, { codigoLote: '', fechaVencimiento: null }));
    expect(v.items[0]).toMatchObject({ codigoLote: null, fechaVencimiento: null });
  });
});

describe('loteDeItem (BR-001, FR-003)', () => {
  const item = (cambios: Record<string, unknown> = {}) =>
    validarEntrada(comando({}, cambios)).items[0];

  it('medicamento con código y fecha vigente: su propio lote', () => {
    expect(loteDeItem(producto('MEDICAMENTO', 'TABLETA'), item(), '2026-12-04')).toEqual({
      codigoLote: 'AMX0925',
      fechaVencimiento: '2027-09-30',
      esTecnico: false,
    });
  });

  it('vacuna o medicamento sin código o sin fecha: LOTE_OBLIGATORIO', () => {
    expect(() =>
      loteDeItem(producto('VACUNA', 'DOSIS'), item({ codigoLote: undefined }), '2026-12-04'),
    ).toThrow(LoteObligatorioError);
    expect(() =>
      loteDeItem(
        producto('MEDICAMENTO', 'TABLETA'),
        item({ fechaVencimiento: undefined }),
        '2026-12-04',
      ),
    ).toThrow(LoteObligatorioError);
  });

  it('vencido: la fecha es anterior a hoy; el día de hoy todavía sirve', () => {
    expect(() =>
      loteDeItem(
        producto('MEDICAMENTO', 'TABLETA'),
        item({ fechaVencimiento: '2026-12-03' }),
        '2026-12-04',
      ),
    ).toThrow(LoteVencidoError);
    expect(
      loteDeItem(
        producto('MEDICAMENTO', 'TABLETA'),
        item({ fechaVencimiento: '2026-12-04' }),
        '2026-12-04',
      ).fechaVencimiento,
    ).toBe('2026-12-04');
  });

  it('un producto que no maneja lote va al lote técnico SIN-LOTE y se ignoran código y fecha', () => {
    expect(loteDeItem(producto('INSUMO'), item(), '2026-12-04')).toEqual({
      codigoLote: 'SIN-LOTE',
      fechaVencimiento: null,
      esTecnico: true,
    });
  });
});

describe('Lote', () => {
  const base = {
    id: 'a0000000-0000-4000-8000-000000000001',
    clinicaId: CLINICA,
    sedeId: SEDE,
    productoId: PRODUCTO,
  };

  it('nuevo nace sin existencia; el técnico no vence y los demás sí', () => {
    const tecnico = Lote.nuevo({ ...base, codigoLote: 'SIN-LOTE', fechaVencimiento: null }, AHORA);
    expect(tecnico).toMatchObject({ esTecnico: true, cantidadDisponible: '0.00' });
    expect(tecnico.estaVencidoEl('2099-01-01')).toBe(false);
    const lote = Lote.nuevo({ ...base, codigoLote: 'L1', fechaVencimiento: '2026-12-03' }, AHORA);
    expect(lote.esTecnico).toBe(false);
    expect(lote.estaVencidoEl('2026-12-04')).toBe(true);
    expect(lote.estaVencidoEl('2026-12-03')).toBe(false);
  });

  it('invariantes: un lote con código exige vencimiento; SIN-LOTE no vence', () => {
    expect(() => Lote.nuevo({ ...base, codigoLote: 'L1', fechaVencimiento: null }, AHORA)).toThrow(
      RangeError,
    );
    expect(() =>
      Lote.nuevo({ ...base, codigoLote: 'SIN-LOTE', fechaVencimiento: '2027-01-01' }, AHORA),
    ).toThrow(RangeError);
  });

  it('normalizarCodigoLote', () => {
    expect(normalizarCodigoLote(' amx-09/25 ')).toBe('AMX-09/25');
    expect(normalizarCodigoLote('')).toBeNull();
    expect(normalizarCodigoLote('a'.repeat(41))).toBeNull();
    expect(normalizarCodigoLote(5)).toBeNull();
  });
});

describe('MovimientoInventario', () => {
  const datos = {
    id: 'b0000000-0000-4000-8000-000000000001',
    clinicaId: CLINICA,
    sedeId: SEDE,
    productoId: PRODUCTO,
    loteId: 'a0000000-0000-4000-8000-000000000001',
    tipo: 'ENTRADA' as const,
    origenTipo: 'ENTRADA' as const,
    origenId: 'b0000000-0000-4000-8000-000000000002',
    origenLineaId: 'b0000000-0000-4000-8000-000000000003',
    referencia: 'Entrada FV-1',
    costoUnitario: '850.00',
    ocurridoEn: AHORA,
    registradoPor: null,
    cantidad: '100',
    saldoLote: '100',
  };

  it('guarda cantidad y saldo con 2 decimales', () => {
    const m = new MovimientoInventario(datos);
    expect([m.cantidad, m.saldoLote]).toEqual(['100.00', '100.00']);
  });

  it('el signo corresponde al tipo, no es cero y solo las entradas llevan costo', () => {
    expect(() => validarMovimiento('ENTRADA', '-5.00', null)).toThrow(RangeError);
    expect(() => validarMovimiento('SALIDA_VENTA', '5.00', null)).toThrow(RangeError);
    expect(() => validarMovimiento('AJUSTE_NEGATIVO', '-5.00', null)).not.toThrow();
    expect(() => validarMovimiento('AJUSTE_POSITIVO', '0', null)).toThrow(RangeError);
    expect(() => validarMovimiento('AJUSTE_POSITIVO', '5', '10.00')).toThrow(RangeError);
  });
});

describe('importes con decimal.js', () => {
  it('subtotal = cantidad × costo, half-up a 2 decimales', () => {
    expect(subtotalDeItem('100.00', '850.00')).toBe('85000.00');
    expect(subtotalDeItem('2.50', '0.15')).toBe('0.38'); // 0.375
    expect(subtotalDeItem('3.00', '0.10')).toBe('0.30'); // sin el error binario de 0.1 × 3
  });

  it('el total suma subtotales exactos', () => {
    expect(valorTotal(['0.10', '0.20'])).toBe('0.30');
    expect(valorTotal([])).toBe('0.00');
  });
});
