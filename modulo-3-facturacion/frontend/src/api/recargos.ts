// Feature M3-002
import { peticion } from './http';

export const CATEGORIAS = {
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
export type CategoriaServicio = keyof typeof CATEGORIAS;
export type TipoRecargo = 'NOCTURNO' | 'FESTIVO';
export interface Regla {
  tipo: TipoRecargo;
  porcentaje: string;
  activa: boolean;
  categoriasServicio: CategoriaServicio[];
  horaInicio?: string;
  horaFin?: string;
  incluyeDomingos?: boolean;
  version?: number;
}
export interface Resultado {
  tipo: TipoRecargo | null;
  porcentaje: string;
}
const ruta = '/admin/recargos';
export async function obtenerReglas() {
  return (await peticion<{ items: Regla[] }>(ruta)).items;
}
export function guardarRegla({ tipo, ...body }: Regla) {
  return peticion<Regla>(ruta + '/' + tipo, { method: 'PUT', body });
}
export function simularRecargo(fechaHora: string, categoriaServicio: CategoriaServicio) {
  return peticion<Resultado>(ruta + '/simulacion', { consulta: { fechaHora, categoriaServicio } });
}
