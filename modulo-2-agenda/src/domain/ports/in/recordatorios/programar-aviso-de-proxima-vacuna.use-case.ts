// Feature M2-016
import type { DatosAvisoVacuna } from '../../../model/recordatorios/aviso-vacuna';
import type { ContextoTransaccion } from '../../out/transaccion.port';

export const PROGRAMAR_AVISO_DE_PROXIMA_VACUNA = Symbol('PROGRAMAR_AVISO_DE_PROXIMA_VACUNA');

export interface VacunaAplicada extends Omit<DatosAvisoVacuna, 'proximaDosisFecha'> {
  proximaDosisFecha: string | null;
}

export interface ProgramarAvisoDeProximaVacunaUseCase {
  programar(aplicacion: VacunaAplicada, tx: ContextoTransaccion): Promise<void>;
}
