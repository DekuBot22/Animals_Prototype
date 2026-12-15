// Feature M3-007
import type { ProductoVendible } from '../../src/domain/model/caja/producto-vendible';
import type { FarmaciaPort } from '../../src/domain/ports/out/farmacia.port';

export const alimento: ProductoVendible = {
  productoId: 'a1111111-1111-4111-8111-111111111111',
  codigo: 'ALI-01',
  nombre: 'Alimento para gatos',
  presentacion: 'Bolsa de 1 kg',
  categoria: 'ALIMENTO',
  unidad: 'bolsa',
  requiereReceta: false,
  facturableEnAtencion: false,
  manejaLote: true,
  precioBase: '12500.50',
  categoriaImpuesto: 'GENERAL',
  existenciaSede: '-2.00',
  lotes: [
    {
      loteId: 'b1111111-1111-4111-8111-111111111111',
      codigoLote: 'L-01',
      fechaVencimiento: '2028-05-01',
      cantidadDisponible: '-2.00',
    },
  ],
};
export const pagina = {
  items: [
    alimento,
    {
      ...alimento,
      productoId: 'a2222222-2222-4222-8222-222222222222',
      codigo: 'ALI-02',
      nombre: 'Alimento para perros',
      manejaLote: false,
      lotes: [],
      precioBase: '0.00',
      categoriaImpuesto: 'EXENTO' as const,
      existenciaSede: '0.00',
    },
  ],
  pagina: 1,
  tamanoPagina: 20,
  total: 2,
};
export function farmaciaSimulada(): jest.Mocked<FarmaciaPort> {
  return {
    buscarProductos: jest.fn().mockResolvedValue(pagina),
    obtenerProducto: jest.fn().mockResolvedValue(alimento),
  };
}
