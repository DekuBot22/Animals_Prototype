// Feature M4-002
// Dominio de productos: el VO `PrecioBase` (decimal exacto), las reglas por categoría y el stock mínimo.
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { PrecioInvalidoError } from '../../../src/domain/errors/precio-invalido.error';
import { PrecioBase, Producto } from '../../../src/domain/model/catalogo/producto';
import { StockMinimo } from '../../../src/domain/model/catalogo/stock-minimo';

const AHORA = new Date('2026-12-04T15:30:00.000Z');
const SEDE = 'a1111111-1111-4111-8111-111111111111';

const datos = (cambios: Record<string, unknown> = {}) => ({
  id: 'p0000000-0000-4000-8000-000000000001',
  clinicaId: 'c0000000-0000-4000-8000-00000000000a',
  codigo: 'amx-250',
  nombre: 'Amoxicilina 250 mg',
  presentacion: 'Caja x 20 tabletas',
  categoria: 'MEDICAMENTO',
  unidad: 'TABLETA',
  facturableEnAtencion: true,
  precioBase: '1200',
  categoriaImpuesto: 'EXCLUIDO',
  ...cambios,
});

const camposInvalidos = (accion: () => unknown): string[] => {
  try {
    accion();
  } catch (e) {
    if (e instanceof DatosInvalidosError) return (e.detalles ?? []).map((d) => d.campo);
    throw e;
  }
  throw new Error('no lanzó');
};

describe('PrecioBase', () => {
  it('acepta texto decimal >= 0 con hasta 2 decimales y lo entrega con 2 decimales', () => {
    expect(PrecioBase.desde('1200').texto).toBe('1200.00');
    expect(PrecioBase.desde('0').texto).toBe('0.00');
    expect(PrecioBase.desde('0.1').texto).toBe('0.10');
    expect(PrecioBase.desde('9999999999.99').texto).toBe('9999999999.99');
  });

  it.each([1200, '12.345', '-1', 'abc', '', null, undefined, '1,200', '10000000000.00'])(
    'rechaza %p con PRECIO_INVALIDO',
    (valor) => {
      expect(() => PrecioBase.desde(valor)).toThrow(PrecioInvalidoError);
    },
  );

  it('suma sin error de coma flotante: 0.1 y 0.2 son distintos de 0.3 solo si el texto lo es', () => {
    expect(PrecioBase.desde('0.30').igual(PrecioBase.desde('0.3'))).toBe(true);
    expect(PrecioBase.desde('1200.00').igual(PrecioBase.desde('1300.00'))).toBe(false);
  });
});

describe('Producto', () => {
  it('crea activo, versión 1, código en mayúsculas; el medicamento maneja lote y requiere receta por defecto', () => {
    const p = Producto.crear(datos(), AHORA);
    expect(p).toMatchObject({
      codigo: 'AMX-250',
      estado: 'ACTIVO',
      version: 1,
      manejaLote: true,
      requiereReceta: true,
      proveedorPreferidoId: null,
    });
    expect(p.precioBase.texto).toBe('1200.00');
  });

  it('la vacuna siempre maneja lote y no requiere receta por defecto', () => {
    const p = Producto.crear(datos({ categoria: 'VACUNA', unidad: 'DOSIS' }), AHORA);
    expect(p.manejaLote).toBe(true);
    expect(p.requiereReceta).toBe(false);
  });

  it('la receta del medicamento es editable', () => {
    const p = Producto.crear(datos({ requiereReceta: false }), AHORA);
    expect(p.requiereReceta).toBe(false);
  });

  it('medicamento o vacuna con manejaLote falso es DATOS_INVALIDOS en manejaLote', () => {
    expect(camposInvalidos(() => Producto.crear(datos({ manejaLote: false }), AHORA))).toEqual([
      'manejaLote',
    ]);
    expect(
      camposInvalidos(() =>
        Producto.crear(datos({ categoria: 'VACUNA', unidad: 'DOSIS', manejaLote: false }), AHORA),
      ),
    ).toEqual(['manejaLote']);
  });

  it('un insumo puede no manejar lote y por defecto no lo maneja', () => {
    const p = Producto.crear(datos({ categoria: 'INSUMO', unidad: 'UNIDAD' }), AHORA);
    expect(p.manejaLote).toBe(false);
    expect(p.requiereReceta).toBe(false);
    expect(
      Producto.crear(datos({ categoria: 'INSUMO', unidad: 'UNIDAD', manejaLote: true }), AHORA)
        .manejaLote,
    ).toBe(true);
  });

  it('junta todas las faltas de datos con su campo', () => {
    const campos = camposInvalidos(() =>
      Producto.crear(
        datos({
          codigo: '',
          nombre: ' ',
          presentacion: undefined,
          categoria: 'JUGUETE',
          unidad: 'KILO',
          categoriaImpuesto: 'X',
          facturableEnAtencion: 'si',
          precioBase: undefined,
          proveedorPreferidoId: 'no-es-uuid',
        }),
        AHORA,
      ),
    );
    expect(campos).toEqual(
      expect.arrayContaining([
        'codigo',
        'nombre',
        'presentacion',
        'categoria',
        'unidad',
        'categoriaImpuesto',
        'facturableEnAtencion',
        'precioBase',
        'proveedorPreferidoId',
      ]),
    );
  });

  it('un código con caracteres raros o muy largo es DATOS_INVALIDOS; el precio malo, PRECIO_INVALIDO', () => {
    expect(camposInvalidos(() => Producto.crear(datos({ codigo: 'AMX 250' }), AHORA))).toEqual([
      'codigo',
    ]);
    expect(camposInvalidos(() => Producto.crear(datos({ codigo: 'A'.repeat(41) }), AHORA))).toEqual(
      ['codigo'],
    );
    expect(() => Producto.crear(datos({ precioBase: '12.345' }), AHORA)).toThrow(
      PrecioInvalidoError,
    );
  });

  it('editar conserva receta y lote si no se envían y cambia lo demás sin tocar el código', () => {
    const p = Producto.crear(
      datos({ categoria: 'INSUMO', unidad: 'UNIDAD', manejaLote: true }),
      AHORA,
    );
    const editado = p.conDatos(
      {
        nombre: 'Gasas',
        presentacion: 'Paquete',
        categoria: 'INSUMO',
        unidad: 'UNIDAD',
        facturableEnAtencion: false,
        precioBase: '300',
        categoriaImpuesto: 'GENERAL',
      },
      AHORA,
    );
    expect(editado).toMatchObject({
      codigo: 'AMX-250',
      nombre: 'Gasas',
      manejaLote: true,
      facturableEnAtencion: false,
      version: 1,
    });
    expect(editado.cambiaPrecioOImpuestoDe(p)).toBe(true);
  });

  it('cambiaPrecioOImpuestoDe es falso si solo cambia el nombre', () => {
    const p = Producto.crear(datos(), AHORA);
    const editado = p.conDatos({ ...datos(), nombre: 'Otro nombre' }, AHORA);
    expect(editado.cambiaPrecioOImpuestoDe(p)).toBe(false);
  });

  it('archivar cambia el estado y deja el resto igual', () => {
    const p = Producto.crear(datos(), AHORA).archivar(AHORA);
    expect(p.estado).toBe('ARCHIVADO');
    expect(p.activo).toBe(false);
    expect(p.codigo).toBe('AMX-250');
  });
});

describe('StockMinimo.listaDe', () => {
  it('acepta sedes con mínimos decimales >= 0 y los entrega con 2 decimales', () => {
    const lista = StockMinimo.listaDe([
      { sedeId: SEDE, stockMinimo: '50' },
      { sedeId: 'b2222222-2222-4222-8222-222222222222', stockMinimo: '0' },
    ]);
    expect(lista.map((m) => m.stockMinimo)).toEqual(['50.00', '0.00']);
  });

  it.each([undefined, [], 'x', {}])('una lista %p no es válida', (valor) => {
    expect(() => StockMinimo.listaDe(valor)).toThrow(DatosInvalidosError);
  });

  it('marca el índice de cada falta: sede mala, mínimo negativo, con 3 decimales, número JSON y sede repetida', () => {
    try {
      StockMinimo.listaDe([
        { sedeId: 'no', stockMinimo: '1' },
        { sedeId: SEDE, stockMinimo: '-1' },
        { sedeId: SEDE, stockMinimo: '1.234' },
        { sedeId: 'c3333333-3333-4333-8333-333333333333', stockMinimo: 5 },
        { sedeId: 'd4444444-4444-4444-8444-444444444444', stockMinimo: '1' },
        { sedeId: 'd4444444-4444-4444-8444-444444444444', stockMinimo: '2' },
      ]);
      throw new Error('no lanzó');
    } catch (e) {
      expect((e as DatosInvalidosError).detalles?.map((d) => d.campo)).toEqual([
        'items[0].sedeId',
        'items[1].stockMinimo',
        'items[2].stockMinimo',
        'items[3].stockMinimo',
        'items[5].sedeId',
      ]);
    }
  });
});
