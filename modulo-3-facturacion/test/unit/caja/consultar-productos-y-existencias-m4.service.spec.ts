// Feature M3-007
// Feature M3-008
import { ConsultarProductosYExistenciasM4Service } from '../../../src/application/services/caja/consultar-productos-y-existencias-m4.service';
import { DependenciaNoDisponibleError } from '../../../src/domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import {
  paginaProductosDesde,
  productoVendibleDesde,
} from '../../../src/domain/model/caja/producto-vendible';
import { alimento, farmaciaSimulada, pagina } from '../../support/farmacia';

describe('ProductoVendible', () => {
  it('conserva precios, cantidades con signo, lotes y paginación sin campos extra', () => {
    const lote = alimento.lotes[0];
    expect(
      paginaProductosDesde({
        ...pagina,
        extra: true,
        items: [{ ...alimento, extra: true, lotes: [{ ...lote, extra: true }] }, pagina.items[1]],
      }),
    ).toEqual(pagina);
    const lotes = ['3.00', '0', '-2.00'].map((cantidadDisponible) => ({
      ...lote,
      cantidadDisponible,
    }));
    expect(productoVendibleDesde({ ...alimento, lotes }).lotes).toEqual(lotes);
  });
  it.each(Object.keys(alimento))('rechaza si falta %s', (campo) => {
    expect(() => productoVendibleDesde({ ...alimento, [campo]: undefined })).toThrow();
  });
  it.each([
    { productoId: 'x' },
    { categoria: 'OTRA' },
    { categoriaImpuesto: 'IVA' },
    { codigo: 0 },
    { nombre: null },
    { presentacion: [] },
    { unidad: 12 },
    { unidad: '   ' },
    { precioBase: '-0.01' },
    { precioBase: '1.001' },
    { precioBase: '1e2' },
    { existenciaSede: 0 },
    { requiereReceta: 1 },
    { manejaLote: false },
    { facturableEnAtencion: 'false' },
    { lotes: {} },
  ])('rechaza %j', (cambio) => {
    expect(() => productoVendibleDesde({ ...alimento, ...cambio })).toThrow();
  });
  it.each([
    { loteId: 'x' },
    { codigoLote: 'SIN-LOTE' },
    { fechaVencimiento: null },
    { fechaVencimiento: '2027-02-29' },
    { cantidadDisponible: 1 },
    { cantidadDisponible: '-1,00' },
  ])('rechaza el lote %j', (cambio) => {
    expect(() =>
      productoVendibleDesde({ ...alimento, lotes: [{ ...alimento.lotes[0], ...cambio }] }),
    ).toThrow();
  });
  it.each([
    { items: null },
    { total: undefined },
    { pagina: 0 },
    { tamanoPagina: '20' },
    { total: 1.2 },
    { total: 1 },
  ])('rechaza la página %j', (cambio) => {
    expect(() => paginaProductosDesde({ ...pagina, ...cambio })).toThrow();
  });
});

describe('ConsultarProductosYExistenciasM4', () => {
  const farmacia = farmaciaSimulada();
  const servicio = new ConsultarProductosYExistenciasM4Service(farmacia);
  it('Búsqueda', async () => {
    await expect(servicio.buscar({ q: '  alimento ', soloConExistencia: false })).resolves.toEqual(
      pagina,
    );
    expect(farmacia.buscarProductos).toHaveBeenCalledWith({
      q: 'alimento',
      soloConExistencia: false,
    });
  });
  it('No existe', async () => {
    farmacia.obtenerProducto.mockRejectedValueOnce(new ProductoNoEncontradoError());
    await expect(servicio.obtener(alimento.productoId)).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
  });
  it('M4 caído', async () => {
    farmacia.buscarProductos.mockRejectedValueOnce(
      new DependenciaNoDisponibleError('FARMACIA_NO_DISPONIBLE'),
    );
    await expect(servicio.buscar({ q: 'alimento' })).rejects.toMatchObject({ http: 424 });
  });
  it('rechaza q corta tras recortar antes de consultar', async () => {
    farmacia.buscarProductos.mockClear();
    await expect(servicio.buscar({ q: ' a ' })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'q' }],
    });
    expect(farmacia.buscarProductos).not.toHaveBeenCalled();
  });
  it('rechaza q de más de 100 caracteres sin llamar a M4 y acepta exactamente 100', async () => {
    farmacia.buscarProductos.mockClear();
    await expect(servicio.buscar({ q: 'a'.repeat(101) })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      http: 400,
      detalles: [{ campo: 'q', problema: 'Escriba como máximo 100 caracteres.' }],
    });
    expect(farmacia.buscarProductos).not.toHaveBeenCalled();
    await expect(servicio.buscar({ q: 'a'.repeat(100) })).resolves.toEqual(pagina);
    expect(farmacia.buscarProductos).toHaveBeenCalledWith({
      q: 'a'.repeat(100),
      soloConExistencia: undefined,
    });
  });
  it('cuenta los caracteres y no las unidades UTF-16 ni los espacios recortados', async () => {
    farmacia.buscarProductos.mockClear();
    const cien = '🐕'.repeat(100);
    await servicio.buscar({ q: `  ${cien}  ` });
    expect(farmacia.buscarProductos).toHaveBeenCalledWith({
      q: cien,
      soloConExistencia: undefined,
    });
    await expect(servicio.buscar({ q: cien + '🐕' })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
    });
    expect(farmacia.buscarProductos).toHaveBeenCalledTimes(1);
  });
});
