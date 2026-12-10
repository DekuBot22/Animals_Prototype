// Feature M2-001
import type {
  AgendaGuardada,
  VeterinarioPlataforma,
} from '../../../model/horarios/agenda-veterinario';
import type { BloqueoGuardado, DatosBloqueo } from '../../../model/horarios/bloqueo';
import type { DatosClinicaSede } from '../../../model/horarios/datos-clinica-sede';
import type { DatosFranja } from '../../../model/horarios/franja';

export const HORARIOS_REPOSITORY = Symbol('HORARIOS_REPOSITORY');

export interface FiltroBloqueos {
  veterinarioId?: string;
  desde?: Date;
  hasta?: Date;
}

export interface HorariosRepositoryPort {
  listarAgendas(clinicaId: string, sedeId?: string): Promise<AgendaGuardada[]>;
  obtenerAgenda(clinicaId: string, veterinarioId: string): Promise<AgendaGuardada | null>;
  sincronizarVeterinarios(
    clinicaId: string,
    activos: readonly VeterinarioPlataforma[],
    sincronizadoEn: Date,
  ): Promise<void>;
  reemplazarFranjas(
    clinicaId: string,
    veterinario: VeterinarioPlataforma,
    franjas: readonly DatosFranja[],
    version: number,
    sincronizadoEn: Date,
  ): Promise<number>;
  quitarFranjas(clinicaId: string, veterinarioId: string, version: number): Promise<number>;
  listarBloqueos(clinicaId: string, filtro: FiltroBloqueos): Promise<BloqueoGuardado[]>;
  agregarBloqueo(clinicaId: string, usuarioId: string, datos: DatosBloqueo): Promise<string>;
  eliminarBloqueo(clinicaId: string, bloqueoId: string): Promise<boolean>;
  sincronizarClinicaSedes(
    clinicaId: string,
    datos: DatosClinicaSede,
    sincronizadoEn: Date,
  ): Promise<void>;
  leerClinicaSedes(clinicaId: string): Promise<DatosClinicaSede | null>;
}
