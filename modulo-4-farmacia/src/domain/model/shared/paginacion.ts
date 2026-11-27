// Feature BASE
// Paginación estándar: `?pagina=1&tamanoPagina=20` (máximo 100) →
// `{ items, pagina, tamanoPagina, total }`.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';

export const PAGINA_POR_DEFECTO = 1;
export const TAMANO_PAGINA_POR_DEFECTO = 20;
export const TAMANO_PAGINA_MAXIMO = 100;

export interface ParametrosPaginacion {
  pagina: number;
  tamanoPagina: number;
}

export interface Pagina<T> {
  items: T[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

function entero(valor: unknown): number | null {
  if (typeof valor === 'number') return Number.isInteger(valor) ? valor : null;
  if (typeof valor === 'string' && /^\d+$/.test(valor.trim())) return Number(valor.trim());
  return null;
}

/** Normaliza lo que llega por query; lanza `DATOS_INVALIDOS` con `detalles` si no cumple. */
export function normalizarPaginacion(
  entrada: { pagina?: unknown; tamanoPagina?: unknown } = {},
): ParametrosPaginacion {
  const detalles: DetalleError[] = [];
  let pagina = PAGINA_POR_DEFECTO;
  let tamanoPagina = TAMANO_PAGINA_POR_DEFECTO;

  if (entrada.pagina !== undefined && entrada.pagina !== '') {
    const valor = entero(entrada.pagina);
    if (valor === null || valor < 1) {
      detalles.push({ campo: 'pagina', problema: 'Debe ser un entero mayor o igual que 1' });
    } else pagina = valor;
  }
  if (entrada.tamanoPagina !== undefined && entrada.tamanoPagina !== '') {
    const valor = entero(entrada.tamanoPagina);
    if (valor === null || valor < 1 || valor > TAMANO_PAGINA_MAXIMO) {
      detalles.push({
        campo: 'tamanoPagina',
        problema: `Debe ser un entero entre 1 y ${TAMANO_PAGINA_MAXIMO}`,
      });
    } else tamanoPagina = valor;
  }
  if (detalles.length > 0) throw new DatosInvalidosError(detalles);
  return { pagina, tamanoPagina };
}

/** Filas que se saltan (`OFFSET`) para la página pedida. */
export function calcularDesplazamiento(parametros: ParametrosPaginacion): number {
  return (parametros.pagina - 1) * parametros.tamanoPagina;
}

export function crearPagina<T>(
  items: T[],
  total: number,
  parametros: ParametrosPaginacion,
): Pagina<T> {
  return { items, pagina: parametros.pagina, tamanoPagina: parametros.tamanoPagina, total };
}
