// Feature M2-001
import type { VeterinarioPlataforma } from '../../model/horarios/agenda-veterinario';
import type { DatosClinica, DatosSede } from '../../model/horarios/datos-clinica-sede';

export const PLATAFORMA_PORT = Symbol('PLATAFORMA_PORT');

export interface PlataformaPort {
  veterinariosActivos(): Promise<VeterinarioPlataforma[]>;
  sedes(): Promise<DatosSede[]>;
  clinica(clinicaId: string): Promise<DatosClinica>;
}
