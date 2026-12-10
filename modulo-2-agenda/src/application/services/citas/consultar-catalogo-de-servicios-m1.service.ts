// Feature M2-004
import type { ConsultarCatalogoDeServiciosM1UseCase } from '../../../domain/ports/in/citas/consultar-catalogo-de-servicios-m1.use-case';
import type {
  ConsultaServicios,
  ListaServicios,
  PacientesPort,
} from '../../../domain/ports/out/pacientes.port';

export class ConsultarCatalogoDeServiciosM1Service
  implements ConsultarCatalogoDeServiciosM1UseCase
{
  constructor(
    private readonly pacientes: Pick<PacientesPort, 'listarServicios' | 'obtenerServicio'>,
  ) {}

  async listarServicios({
    agendable = true,
    q,
  }: Partial<ConsultaServicios> = {}): Promise<ListaServicios> {
    const lista = await this.pacientes.listarServicios({ agendable, q: q?.trim() || undefined });
    const items = lista.items.map(({ servicioId, codigo, nombre, duracionMin }) => ({
      servicioId,
      codigo,
      nombre,
      duracionMin,
    }));
    if ('pagina' in lista) {
      const { pagina, tamanoPagina, total } = lista;
      return { items, pagina, tamanoPagina, total };
    }
    return { items };
  }

  obtenerServicio(servicioId: string) {
    return this.pacientes.obtenerServicio(servicioId);
  }
}
