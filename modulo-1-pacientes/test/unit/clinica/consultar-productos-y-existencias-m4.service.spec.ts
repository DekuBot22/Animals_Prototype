// Feature M1-008
// T011: dominio (`ProductoDisponible`, validación de la consulta) y caso de uso con el puerto de
// Farmacia simulado en memoria.
import { ConsultarProductosYExistenciasM4Service } from '../../../src/application/services/clinica/consultar-productos-y-existencias-m4.service';
import {
  DatosInvalidosError,
  DependenciaNoDisponibleError,
} from '../../../src/domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import { validarConsultaDeProductos } from '../../../src/domain/model/clinica/consulta-de-productos';
import {
  productoDisponibleDesde,
  RespuestaDeFarmaciaInvalidaError,
  resultadoDeBusquedaDesde,
  type ProductoDisponible,
} from '../../../src/domain/model/clinica/producto-disponible';
import type { FarmaciaPort } from '../../../src/domain/ports/out/farmacia.port';
import {
  PRODUCTO_VACUNA_ID,
  productoAntibiotico,
  productoJeringa,
  productoVacuna,
} from '../../support/farmacia-simulada';

describe('ProductoDisponible (dominio)', () => {
  it('toma solo los campos del contrato y conserva el orden de los lotes que entregó M4', () => {
    const producto = productoDisponibleDesde({ ...productoVacuna(), interno: 'x' });
    expect(producto).toEqual(productoVacuna());
    expect(producto).not.toHaveProperty('interno');
    expect(producto.lotes.map((l) => l.codigoLote)).toEqual([
      'L-2027-003',
      'L-2027-009',
      'L-2027-001',
    ]);
  });

  it('acepta existencia y cantidades negativas o en cero (hecho físico) y un producto sin lotes', () => {
    expect(productoDisponibleDesde(productoAntibiotico()).existenciaSede).toBe('-2.00');
    expect(productoDisponibleDesde(productoJeringa()).lotes).toEqual([]);
    expect(productoDisponibleDesde(productoVacuna()).lotes[2].cantidadDisponible).toBe('0.00');
  });

  it('el precio es un texto decimal con hasta 2 decimales, nunca un número', () => {
    expect(productoDisponibleDesde(productoVacuna({ precioBase: '45000' })).precioBase).toBe(
      '45000',
    );
    for (const precio of [45000, '45.123', '-5', '1e3', '', null, undefined, '4,5'])
      expect(() => productoDisponibleDesde({ ...productoVacuna(), precioBase: precio })).toThrow(
        RespuestaDeFarmaciaInvalidaError,
      );
  });

  it.each([
    ['null', null],
    ['una lista', []],
    ['un texto', 'producto'],
  ])('un producto que es %s se rechaza', (_n, valor) => {
    expect(() => productoDisponibleDesde(valor)).toThrow(RespuestaDeFarmaciaInvalidaError);
  });

  it('la búsqueda exige items; total es opcional y entero; pagina y tamanoPagina son los pedidos', () => {
    expect(resultadoDeBusquedaDesde({ items: [productoVacuna()] }, 3, 5)).toEqual({
      items: [productoVacuna()],
      pagina: 3,
      tamanoPagina: 5,
    });
    expect(resultadoDeBusquedaDesde({ items: [], total: 0 }, 1, 20).total).toBe(0);
    expect(() => resultadoDeBusquedaDesde({ items: [], total: -1 }, 1, 20)).toThrow(
      RespuestaDeFarmaciaInvalidaError,
    );
    expect(() => resultadoDeBusquedaDesde({}, 1, 20)).toThrow(RespuestaDeFarmaciaInvalidaError);
  });
});

describe('validarConsultaDeProductos', () => {
  it('normaliza q (sin espacios en los extremos), categoría y paginación por defecto', () => {
    expect(validarConsultaDeProductos({ q: '  vacuna ' })).toEqual({
      q: 'vacuna',
      pagina: 1,
      tamanoPagina: 20,
    });
    expect(
      validarConsultaDeProductos({ q: 'va', categoria: 'VACUNA', pagina: '2', tamanoPagina: '50' }),
    ).toEqual({ q: 'va', categoria: 'VACUNA', pagina: 2, tamanoPagina: 50 });
  });

  it.each([
    ['q ausente', {}, ['q']],
    ['q de un carácter', { q: 'a' }, ['q']],
    ['q de solo espacios', { q: '   ' }, ['q']],
    ['q de más de 100 caracteres', { q: 'a'.repeat(101) }, ['q']],
    [
      'categoría que no se aplica en una atención',
      { q: 'va', categoria: 'ALIMENTO' },
      ['categoria'],
    ],
    ['categoría desconocida', { q: 'va', categoria: 'X' }, ['categoria']],
    ['página 0', { q: 'va', pagina: '0' }, ['pagina']],
    ['tamaño de página de 101', { q: 'va', tamanoPagina: 101 }, ['tamanoPagina']],
    ['varios a la vez', { q: '', categoria: 'X', pagina: -1 }, ['q', 'categoria', 'pagina']],
  ])('%s → DATOS_INVALIDOS con el detalle del campo', (_n, entrada, campos) => {
    const error = (() => {
      try {
        validarConsultaDeProductos(entrada);
      } catch (e) {
        return e as DatosInvalidosError;
      }
    })();
    expect(error).toBeInstanceOf(DatosInvalidosError);
    expect(error).toMatchObject({ codigo: 'DATOS_INVALIDOS', http: 400 });
    expect(error!.detalles?.map((d) => d.campo)).toEqual(campos);
  });
});

class FarmaciaFalsa implements FarmaciaPort {
  busquedas: unknown[] = [];
  detalles: string[] = [];
  siguiente: () => Promise<never> = () => Promise.reject(new Error('sin preparar'));
  catalogo: ProductoDisponible[] = [productoDisponibleDesde(productoVacuna())];

  async buscarProductos(consulta: unknown) {
    this.busquedas.push(consulta);
    return { items: this.catalogo, pagina: 1, tamanoPagina: 20 };
  }
  async obtenerProducto(productoId: string) {
    this.detalles.push(productoId);
    const producto = this.catalogo.find((p) => p.productoId === productoId);
    if (!producto) throw new ProductoNoEncontradoError();
    return producto;
  }
}

describe('ConsultarProductosYExistenciasM4Service', () => {
  let farmacia: FarmaciaFalsa;
  let servicio: ConsultarProductosYExistenciasM4Service;
  beforeEach(() => {
    farmacia = new FarmaciaFalsa();
    servicio = new ConsultarProductosYExistenciasM4Service(farmacia);
  });

  it('busca en Farmacia con la consulta ya normalizada y devuelve lo que ella informa', async () => {
    const resultado = await servicio.buscar({ q: ' vacu ', categoria: 'VACUNA' });
    expect(farmacia.busquedas).toEqual([
      { q: 'vacu', categoria: 'VACUNA', pagina: 1, tamanoPagina: 20 },
    ]);
    expect(resultado.items[0].precioBase).toBe('45000.00');
  });

  it('una consulta inválida no llega a Farmacia', async () => {
    await expect(servicio.buscar({ q: 'a' })).rejects.toBeInstanceOf(DatosInvalidosError);
    expect(farmacia.busquedas).toEqual([]);
  });

  it('un producto por id: lo trae con sus lotes', async () => {
    expect((await servicio.obtener(PRODUCTO_VACUNA_ID)).lotes).toHaveLength(3);
  });

  it('un producto que Farmacia no tiene es PRODUCTO_NO_ENCONTRADO «El producto no existe en Farmacia.»', async () => {
    const error = await servicio.obtener('a9999999-9999-4999-8999-999999999999').catch((e) => e);
    expect(error).toBeInstanceOf(ProductoNoEncontradoError);
    expect(error).toMatchObject({
      codigo: 'PRODUCTO_NO_ENCONTRADO',
      http: 404,
      message: 'El producto no existe en Farmacia.',
    });
  });

  it('un id que no es UUID es PRODUCTO_NO_ENCONTRADO y no se le pregunta a Farmacia', async () => {
    await expect(servicio.obtener('no-es-uuid')).rejects.toBeInstanceOf(ProductoNoEncontradoError);
    expect(farmacia.detalles).toEqual([]);
  });

  it('la falla de Farmacia (424) pasa tal cual: el caso de uso no la cambia ni la reintenta', async () => {
    let llamadas = 0;
    farmacia.obtenerProducto = async () => {
      llamadas += 1;
      throw new DependenciaNoDisponibleError('FARMACIA_NO_DISPONIBLE');
    };
    await expect(servicio.obtener(PRODUCTO_VACUNA_ID)).rejects.toMatchObject({
      codigo: 'FARMACIA_NO_DISPONIBLE',
      http: 424,
    });
    expect(llamadas).toBe(1);
  });
});
