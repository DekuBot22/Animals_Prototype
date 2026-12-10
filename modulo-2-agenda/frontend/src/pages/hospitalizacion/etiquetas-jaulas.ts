// Feature M2-002
import type { AreaJaula, CategoriaImpuesto, EstadoJaula, TamanoJaula } from '../../api/jaulas';

export const AREAS: Record<AreaJaula, string> = {
  GENERAL: 'General',
  AISLAMIENTO: 'Aislamiento',
  UCI: 'UCI',
};
export const TAMANOS: Record<TamanoJaula, string> = {
  PEQUENO: 'Pequeño',
  MEDIANO: 'Mediano',
  GRANDE: 'Grande',
  GIGANTE: 'Gigante',
};
export const CATEGORIAS: Record<CategoriaImpuesto, string> = {
  GENERAL: 'General',
  REDUCIDA: 'Reducida',
  EXENTO: 'Exento',
  EXCLUIDO: 'Excluido',
};
export const ESTADOS: Record<EstadoJaula, string> = {
  ACTIVA: 'Activa',
  FUERA_DE_SERVICIO: 'Fuera de servicio',
  ARCHIVADA: 'Archivada',
};
