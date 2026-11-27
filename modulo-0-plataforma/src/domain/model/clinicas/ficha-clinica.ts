// Feature M0-002
// Lo que se lee de una clínica para mostrarla: la clínica, cuánto usa de su plan y las fechas de
// auditoría de la base de datos.
import type { Clinica } from './clinica';

export interface FichaClinica {
  clinica: Clinica;
  /** Sedes activas (las que cuentan contra el límite del plan). */
  sedesActivas: number;
  usuariosActivos: number;
  creadoEn: Date;
  actualizadoEn: Date;
}
