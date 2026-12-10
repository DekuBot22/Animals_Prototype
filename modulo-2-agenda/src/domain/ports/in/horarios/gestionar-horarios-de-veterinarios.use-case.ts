// Feature M2-001
import type { AgendaGuardada } from '../../../model/horarios/agenda-veterinario';
import type { BloqueoGuardado, DatosBloqueo } from '../../../model/horarios/bloqueo';
import type { ResumenCita } from '../../../model/horarios/cita-en-agenda';
import type { DatosClinicaSede, DatosSede } from '../../../model/horarios/datos-clinica-sede';
import type { DatosFranja } from '../../../model/horarios/franja';
import type { FiltroBloqueos } from '../../out/horarios/horarios.repository.port';

export const GESTIONAR_HORARIOS_USE_CASE = Symbol('GESTIONAR_HORARIOS_USE_CASE');

type FechasBloqueo = 'inicio' | 'fin' | 'creadoEn';

export interface GestionarHorariosDeVeterinariosUseCase {
  listarAdministracion(): Promise<{
    items: Omit<AgendaGuardada, 'sincronizadoEn'>[];
    origen: 'PLATAFORMA' | 'COPIA_LOCAL';
    sincronizadoEn: string | null;
    sedes: Pick<DatosSede, 'sedeId' | 'nombre' | 'activa'>[];
  }>;
  reemplazarFranjas(
    veterinarioId: string,
    franjas: DatosFranja[],
    version?: number,
  ): Promise<{ version: number; citasFueraDeHorario: ResumenCita[] }>;
  listarSedeActiva(): Promise<{ items: { veterinarioId: string; nombre: string }[] }>;
  listarBloqueos(filtro: FiltroBloqueos): Promise<{
    items: (Omit<BloqueoGuardado, FechasBloqueo> & Record<FechasBloqueo, string>)[];
  }>;
  registrarBloqueo(datos: DatosBloqueo): Promise<{ bloqueoId: string }>;
  eliminarBloqueo(bloqueoId: string): Promise<void>;
  sincronizarPlataforma(): Promise<DatosClinicaSede>;
}
