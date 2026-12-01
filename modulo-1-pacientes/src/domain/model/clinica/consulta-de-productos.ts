// Feature M1-008
// Consulta de productos para la pantalla de atención: `q` de al menos 2 caracteres, categoría
// opcional entre las que se aplican en una atención y paginación estándar.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { normalizarPaginacion, type ParametrosPaginacion } from '../shared/paginacion';
import { CATEGORIAS_BUSCABLES, type CategoriaBuscable } from './producto-disponible';

export const LARGO_MINIMO_Q = 2;
export const LARGO_MAXIMO_Q = 100;

export interface ConsultaDeProductosEntrada {
  q?: unknown;
  categoria?: unknown;
  pagina?: unknown;
  tamanoPagina?: unknown;
}

export interface ConsultaDeProductos extends ParametrosPaginacion {
  q: string;
  categoria?: CategoriaBuscable;
}

/** Normaliza la consulta; lanza `DATOS_INVALIDOS` con el detalle de cada campo que no cumple. */
export function validarConsultaDeProductos(
  entrada: ConsultaDeProductosEntrada,
): ConsultaDeProductos {
  const detalles: DetalleError[] = [];
  const q = typeof entrada.q === 'string' ? entrada.q.trim() : '';
  if (q.length < LARGO_MINIMO_Q)
    detalles.push({
      campo: 'q',
      problema: `Escriba al menos ${LARGO_MINIMO_Q} caracteres para buscar`,
    });
  else if (q.length > LARGO_MAXIMO_Q)
    detalles.push({ campo: 'q', problema: `Use ${LARGO_MAXIMO_Q} caracteres o menos` });

  let categoria: CategoriaBuscable | undefined;
  if (entrada.categoria !== undefined && entrada.categoria !== '') {
    if ((CATEGORIAS_BUSCABLES as readonly unknown[]).includes(entrada.categoria))
      categoria = entrada.categoria as CategoriaBuscable;
    else
      detalles.push({
        campo: 'categoria',
        problema: `Debe ser una de: ${CATEGORIAS_BUSCABLES.join(', ')}`,
      });
  }

  let paginacion: ParametrosPaginacion | undefined;
  try {
    paginacion = normalizarPaginacion(entrada);
  } catch (error) {
    if (error instanceof DatosInvalidosError) detalles.push(...(error.detalles ?? []));
    else throw error;
  }

  if (detalles.length > 0 || !paginacion) throw new DatosInvalidosError(detalles);
  return { q, ...(categoria ? { categoria } : {}), ...paginacion };
}
