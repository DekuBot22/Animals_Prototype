// Feature M0-002
// GET /admin/clinicas y GET /admin/clinicas/{clinicaId}.
import { ClinicaNoEncontradaError } from '../../../domain/errors/clinica-no-encontrada.error';
import { DatosInvalidosError } from '../../../domain/errors/error-dominio';
import { ESTADOS_CLINICA, type EstadoClinica } from '../../../domain/model/clinicas/clinica';
import {
  crearPagina,
  normalizarPaginacion,
  type Pagina,
} from '../../../domain/model/shared/paginacion';
import type {
  ClinicaVista,
  ConsultaClinicas,
  ConsultarClinicasUseCase,
  ResumenClinicaVista,
} from '../../../domain/ports/in/clinicas/consultar-clinicas.use-case';
import type { ClinicaRepositoryPort } from '../../../domain/ports/out/clinicas/clinica.repository.port';
import { aClinicaVista, aResumenVista } from './vista-clinica';

export class ConsultarClinicasService implements ConsultarClinicasUseCase {
  constructor(private readonly clinicas: ClinicaRepositoryPort) {}

  async listar(consulta: ConsultaClinicas): Promise<Pagina<ResumenClinicaVista>> {
    const paginacion = normalizarPaginacion(consulta);
    const q = consulta.q?.trim();
    let estado: EstadoClinica | undefined;
    if (consulta.estado !== undefined && consulta.estado !== '') {
      if (!(ESTADOS_CLINICA as readonly string[]).includes(consulta.estado)) {
        throw new DatosInvalidosError([
          { campo: 'estado', problema: 'Debe ser ACTIVA o SUSPENDIDA' },
        ]);
      }
      estado = consulta.estado as EstadoClinica;
    }
    const pagina = await this.clinicas.listar({ q: q === '' ? undefined : q, estado }, paginacion);
    return crearPagina(pagina.items.map(aResumenVista), pagina.total, paginacion);
  }

  async detalle(clinicaId: string): Promise<ClinicaVista> {
    const ficha = await this.clinicas.buscarFicha(clinicaId);
    if (!ficha) throw new ClinicaNoEncontradaError();
    return aClinicaVista(ficha);
  }
}
