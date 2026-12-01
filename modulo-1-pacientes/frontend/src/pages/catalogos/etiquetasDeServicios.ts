// Feature M1-002
// Textos de las categorías, impuestos y tamaños de «Servicios y tarifas».
import type { Categoria, CategoriaDeImpuesto, Tamano } from '../../api/servicios';

export const ETIQUETA_CATEGORIA: Record<Categoria, string> = {
  CONSULTA: 'Consulta',
  URGENCIA: 'Urgencia',
  VACUNACION: 'Vacunación',
  PROCEDIMIENTO: 'Procedimiento',
  CIRUGIA: 'Cirugía',
  LABORATORIO: 'Laboratorio',
  IMAGENES: 'Imágenes',
  PELUQUERIA: 'Peluquería',
  OTRO: 'Otro',
};

export const ETIQUETA_IMPUESTO: Record<CategoriaDeImpuesto, string> = {
  GENERAL: 'General',
  REDUCIDA: 'Reducida',
  EXENTO: 'Exento',
  EXCLUIDO: 'Excluido',
};

export const ETIQUETA_TAMANO: Record<Tamano, string> = {
  PEQUENO: 'Pequeño',
  MEDIANO: 'Mediano',
  GRANDE: 'Grande',
  GIGANTE: 'Gigante',
};
