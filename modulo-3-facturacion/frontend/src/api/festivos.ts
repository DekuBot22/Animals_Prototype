// Feature M3-003
import { peticion } from './http';

export interface Festivo {
  id: string;
  fecha: string;
  nombre: string;
  origen: 'MANUAL' | 'CALCULADO';
}
const ruta = '/admin/festivos';
export async function listarFestivos(anio: number) {
  return (await peticion<{ items: Festivo[] }>(ruta, { consulta: { anio } })).items;
}
export function cargarColombia(anio: number) {
  return peticion<{ creados: number; existentes: number }>(ruta + '/cargar-colombia', {
    method: 'POST',
    body: { anio },
  });
}
export function agregarFestivo(fecha: string, nombre: string) {
  return peticion<Festivo>(ruta, { method: 'POST', body: { fecha, nombre } });
}
export function quitarFestivo(id: string) {
  return peticion(ruta + '/' + id, { method: 'DELETE' });
}
