// Feature M4-002
// Textos en español de las listas de «Productos».
import type { Categoria, CategoriaImpuesto, Unidad } from '../../api/productos';

export const ETIQUETA_CATEGORIA: Record<Categoria, string> = {
  MEDICAMENTO: 'Medicamento',
  VACUNA: 'Vacuna',
  INSUMO: 'Insumo',
  ALIMENTO: 'Alimento',
  ACCESORIO: 'Accesorio',
};

export const ETIQUETA_UNIDAD: Record<Unidad, string> = {
  UNIDAD: 'Unidad',
  TABLETA: 'Tableta',
  CAPSULA: 'Cápsula',
  AMPOLLA: 'Ampolla',
  FRASCO: 'Frasco',
  ML: 'Mililitro',
  BOLSA: 'Bolsa',
  CAJA: 'Caja',
  SOBRE: 'Sobre',
  PIPETA: 'Pipeta',
  DOSIS: 'Dosis',
};

export const ETIQUETA_IMPUESTO: Record<CategoriaImpuesto, string> = {
  GENERAL: 'General',
  REDUCIDA: 'Reducida',
  EXENTO: 'Exento',
  EXCLUIDO: 'Excluido',
};

/** Medicamento y vacuna siempre manejan lote. */
export const manejaLoteSiempre = (categoria: Categoria): boolean =>
  categoria === 'MEDICAMENTO' || categoria === 'VACUNA';
