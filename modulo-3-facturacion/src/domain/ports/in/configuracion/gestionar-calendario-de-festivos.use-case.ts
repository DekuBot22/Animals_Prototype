// Feature M3-003
import type { DatosFestivo, Festivo } from '../../../model/configuracion/festivo';

export const GESTIONAR_CALENDARIO_DE_FESTIVOS = Symbol('GESTIONAR_CALENDARIO_DE_FESTIVOS');
export interface GestionarCalendarioDeFestivosUseCase {
  listar(anio: number): Promise<{ items: Festivo[] }>;
  cargarColombia(anio: number): Promise<{ creados: number; existentes: number }>;
  agregar(datos: DatosFestivo): Promise<Festivo>;
  quitar(id: string): Promise<void>;
}
