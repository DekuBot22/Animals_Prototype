// Feature M1-007
// Caso de uso «Consultar catálogo de servicios» (S-M1-02, US1): solo lectura, sin transacción. La
// clínica sale siempre del token. Reutiliza el acceso a datos de servicios de M1-002.
import { ProhibidoError } from '../../../domain/errors/error-dominio';
import { ServicioNoEncontradoError } from '../../../domain/errors/servicio-no-encontrado.error';
import {
  vistaDeConsulta,
  type ServicioVistaConsulta,
} from '../../../domain/model/catalogos/servicio-vista-consulta';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import type {
  ConsultaDelCatalogo,
  ConsultarCatalogoDeServiciosUseCase,
} from '../../../domain/ports/in/catalogos/consultar-catalogo-de-servicios.use-case';
import type { ServicioRepositoryPort } from '../../../domain/ports/out/catalogos/servicio.repository.port';

export class ConsultarCatalogoDeServiciosService implements ConsultarCatalogoDeServiciosUseCase {
  constructor(private readonly servicios: ServicioRepositoryPort) {}

  async listar(
    actor: UsuarioAutenticado,
    consulta: ConsultaDelCatalogo,
  ): Promise<{ items: ServicioVistaConsulta[] }> {
    const clinicaId = this.clinicaDe(actor);
    const q = consulta.q?.trim();
    const activos = await this.servicios.listarActivos(clinicaId, {
      q: q ? q : undefined,
      categoria: consulta.categoria,
      agendable: consulta.agendable,
    });
    return { items: activos.map(vistaDeConsulta) };
  }

  async obtener(actor: UsuarioAutenticado, servicioId: string): Promise<ServicioVistaConsulta> {
    const servicio = await this.servicios.buscarNoArchivado(this.clinicaDe(actor), servicioId);
    if (!servicio) throw new ServicioNoEncontradoError();
    return vistaDeConsulta(servicio);
  }

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }
}
