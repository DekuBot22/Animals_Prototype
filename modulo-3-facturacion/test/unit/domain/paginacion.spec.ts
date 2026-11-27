// Feature BASE
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import {
  calcularDesplazamiento,
  crearPagina,
  normalizarPaginacion,
} from '../../../src/domain/model/shared/paginacion';

describe('paginación', () => {
  it('usa pagina=1 y tamanoPagina=20 por defecto', () => {
    expect(normalizarPaginacion()).toEqual({ pagina: 1, tamanoPagina: 20 });
    expect(normalizarPaginacion({ pagina: '', tamanoPagina: undefined })).toEqual({
      pagina: 1,
      tamanoPagina: 20,
    });
  });

  it('acepta textos numéricos de la query y el máximo de 100', () => {
    expect(normalizarPaginacion({ pagina: '3', tamanoPagina: '100' })).toEqual({
      pagina: 3,
      tamanoPagina: 100,
    });
  });

  it('rechaza valores fuera de rango con detalles por campo', () => {
    try {
      normalizarPaginacion({ pagina: '0', tamanoPagina: '101' });
      fail('debía lanzar');
    } catch (error) {
      expect(error).toBeInstanceOf(DatosInvalidosError);
      expect((error as DatosInvalidosError).detalles?.map((d) => d.campo)).toEqual([
        'pagina',
        'tamanoPagina',
      ]);
    }
    expect(() => normalizarPaginacion({ pagina: 'x' })).toThrow(DatosInvalidosError);
    expect(() => normalizarPaginacion({ tamanoPagina: '1.5' })).toThrow(DatosInvalidosError);
    expect(() => normalizarPaginacion({ tamanoPagina: -3 })).toThrow(DatosInvalidosError);
  });

  it('calcula el desplazamiento y arma la página estándar', () => {
    const parametros = { pagina: 3, tamanoPagina: 20 };
    expect(calcularDesplazamiento(parametros)).toBe(40);
    expect(crearPagina(['a'], 41, parametros)).toEqual({
      items: ['a'],
      pagina: 3,
      tamanoPagina: 20,
      total: 41,
    });
  });
});
