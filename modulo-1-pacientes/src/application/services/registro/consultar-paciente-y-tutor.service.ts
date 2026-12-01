// Feature M1-006
// Caso de uso de «Consultar paciente y tutor» (S-M1-01): solo lectura, sin transacción ni
// eventos. Reutiliza los accesos a datos de tutores (M1-003), mascotas (M1-004) y del catálogo
// (M1-001). La clínica sale del token; lo que es de otra clínica «no existe».
import {
  BusquedaMuyCortaError,
  LARGO_MINIMO_BUSQUEDA,
} from '../../../domain/errors/busqueda-muy-corta.error';
import { ProhibidoError } from '../../../domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../../domain/errors/mascota-no-encontrada.error';
import { TutorNoEncontradoError } from '../../../domain/errors/tutor-no-encontrado.error';
import {
  FichaResumidaPaciente,
  tutorParaFacturacion,
  type FichaPacienteVista,
  type ResumenDePaciente,
  type TutorFacturacionVista,
} from '../../../domain/model/registro/ficha-resumida-paciente';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { normalizarPaginacion, type Pagina } from '../../../domain/model/shared/paginacion';
import type {
  ConsultaDePacientes,
  ConsultarPacienteYTutorUseCase,
} from '../../../domain/ports/in/registro/consultar-paciente-y-tutor.use-case';
import type { EspecieRepositoryPort } from '../../../domain/ports/out/catalogos/especie.repository.port';
import type { RazaRepositoryPort } from '../../../domain/ports/out/catalogos/raza.repository.port';
import type { MascotaRepositoryPort } from '../../../domain/ports/out/registro/mascota.repository.port';
import type { PacienteBusquedaPort } from '../../../domain/ports/out/registro/paciente-busqueda.port';
import type { TutorRepositoryPort } from '../../../domain/ports/out/registro/tutor.repository.port';

export class ConsultarPacienteYTutorService implements ConsultarPacienteYTutorUseCase {
  constructor(
    private readonly busqueda: PacienteBusquedaPort,
    private readonly mascotas: MascotaRepositoryPort,
    private readonly tutores: TutorRepositoryPort,
    private readonly especies: EspecieRepositoryPort,
    private readonly razas: RazaRepositoryPort,
  ) {}

  async buscar(
    actor: UsuarioAutenticado,
    consulta: ConsultaDePacientes,
  ): Promise<Pagina<ResumenDePaciente>> {
    const clinicaId = this.clinicaDe(actor);
    const q = typeof consulta.q === 'string' ? consulta.q.trim() : '';
    if (q.length < LARGO_MINIMO_BUSQUEDA) throw new BusquedaMuyCortaError();
    const paginacion = normalizarPaginacion(consulta);
    return this.busqueda.buscar(clinicaId, q, paginacion);
  }

  async fichaDelPaciente(
    actor: UsuarioAutenticado,
    mascotaId: string,
  ): Promise<FichaPacienteVista> {
    const clinicaId = this.clinicaDe(actor);
    const mascota = await this.mascotas.buscar(clinicaId, mascotaId);
    if (!mascota) throw new MascotaNoEncontradaError();
    const [tutor, especie, raza] = await Promise.all([
      this.tutores.buscar(clinicaId, mascota.tutorId),
      this.especies.buscar(clinicaId, mascota.especieId),
      mascota.razaId === null
        ? Promise.resolve(null)
        : this.razas.buscar(clinicaId, mascota.razaId),
    ]);
    return FichaResumidaPaciente.componer(mascota, tutor, especie, raza).vista();
  }

  async tutor(actor: UsuarioAutenticado, tutorId: string): Promise<TutorFacturacionVista> {
    const clinicaId = this.clinicaDe(actor);
    const tutor = await this.tutores.buscar(clinicaId, tutorId);
    if (!tutor) throw new TutorNoEncontradoError();
    return tutorParaFacturacion(tutor);
  }

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }
}
