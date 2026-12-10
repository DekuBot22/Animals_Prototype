// Feature M2-003
// Feature M2-004
import { ErrorDominio } from '../../../../domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../../../domain/errors/mascota-no-encontrada.error';
import { ServicioNoEncontradoError } from '../../../../domain/errors/servicio-no-encontrado.error';
import { TutorNoEncontradoError } from '../../../../domain/errors/tutor-no-encontrado.error';
import type {
  ConsultaMascotas,
  ConsultaServicios,
  PacientesPort,
} from '../../../../domain/ports/out/pacientes.port';
import type { ClienteHttpBase, SolicitudHttp } from './cliente-http-base';
import {
  datosTutorDesde,
  fichaPacienteDesde,
  listaServiciosDesde,
  paginaPacientesDesde,
  resumenServicioDesde,
} from './contrato-pacientes';

const ERRORES_DE_NEGOCIO = new Map<string, () => ErrorDominio>([
  ['MASCOTA_NO_ENCONTRADA', () => new MascotaNoEncontradaError()],
  ['TUTOR_NO_ENCONTRADO', () => new TutorNoEncontradoError()],
  ['SERVICIO_NO_ENCONTRADO', () => new ServicioNoEncontradoError()],
]);

export class PacientesHttpClient implements PacientesPort {
  constructor(private readonly cliente: ClienteHttpBase) {}

  buscarMascotas({ q, pagina, tamanoPagina }: ConsultaMascotas) {
    return this.get('/api/pacientes', paginaPacientesDesde, { q, pagina, tamanoPagina });
  }

  obtenerFicha(mascotaId: string) {
    return this.get('/api/pacientes/' + encodeURIComponent(mascotaId), fichaPacienteDesde);
  }

  obtenerTutor(tutorId: string) {
    return this.get('/api/tutores/' + encodeURIComponent(tutorId), datosTutorDesde);
  }

  listarServicios({ agendable, q }: ConsultaServicios = { agendable: true }) {
    return this.get('/api/servicios', listaServiciosDesde, { agendable, q });
  }

  obtenerServicio(servicioId: string) {
    return this.get('/api/servicios/' + encodeURIComponent(servicioId), (cuerpo) => {
      const { codigo, nombre, duracionMin } = resumenServicioDesde(cuerpo);
      return { codigo, nombre, duracionMin };
    });
  }

  private async get<T>(
    ruta: string,
    validar: (cuerpo: unknown) => T,
    query?: SolicitudHttp<T>['query'],
  ): Promise<T> {
    try {
      return await this.cliente.get(ruta, { query, validar });
    } catch (error) {
      if (error instanceof ErrorDominio && error.http === 404) {
        throw ERRORES_DE_NEGOCIO.get(error.codigo)?.() ?? error;
      }
      throw error;
    }
  }
}
