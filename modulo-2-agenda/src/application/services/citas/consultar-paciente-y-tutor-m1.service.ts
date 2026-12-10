// Feature M2-003
import { DatosInvalidosError } from '../../../domain/errors/error-dominio';
import { normalizarPaginacion } from '../../../domain/model/shared/paginacion';
import type { ConsultarPacienteYTutorM1UseCase } from '../../../domain/ports/in/citas/consultar-paciente-y-tutor-m1.use-case';
import type { PacientesPort } from '../../../domain/ports/out/pacientes.port';

export const MINIMO_BUSQUEDA_PACIENTES = 2;

export class ConsultarPacienteYTutorM1Service implements ConsultarPacienteYTutorM1UseCase {
  constructor(private readonly pacientes: Pick<PacientesPort, 'buscarMascotas' | 'obtenerFicha'>) {}

  async buscarMascotas(q: string, paginacion?: { pagina?: number; tamanoPagina?: number }) {
    const termino = q?.trim() ?? '';
    if (termino.length < MINIMO_BUSQUEDA_PACIENTES) {
      throw new DatosInvalidosError([{ campo: 'q', problema: 'Escriba al menos dos caracteres.' }]);
    }
    return this.pacientes.buscarMascotas({ q: termino, ...normalizarPaginacion(paginacion) });
  }

  obtenerFicha(mascotaId: string) {
    return this.pacientes.obtenerFicha(mascotaId);
  }
}
