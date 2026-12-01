// Feature M1-002
// Caso de uso «Gestionar servicios y precio base» (US1 y US2, FR-001 a FR-005). La clínica sale
// siempre del token del actor. Un cambio de precio y su entrada de historial van en la misma
// transacción (T024, NFR-001). Nada se borra (BR-002) y archivar es definitivo.
import { ProhibidoError, VersionEnConflictoError } from '../../../domain/errors/error-dominio';
import { ServicioNoEncontradoError } from '../../../domain/errors/servicio-no-encontrado.error';
import { HistorialPrecio } from '../../../domain/model/catalogos/historial-precio';
import { ServicioClinico } from '../../../domain/model/catalogos/servicio-clinico';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import { normalizarPaginacion, type Pagina } from '../../../domain/model/shared/paginacion';
import type {
  ConsultaDeServicios,
  CrearServicioComando,
  EditarServicioComando,
  GestionarServiciosYPrecioBaseUseCase,
  HistorialPrecioVista,
  ServicioVista,
} from '../../../domain/ports/in/catalogos/gestionar-servicios-y-precio-base.use-case';
import type { ServicioPrecioHistorialRepositoryPort } from '../../../domain/ports/out/catalogos/servicio-precio-historial.repository.port';
import type { ServicioRepositoryPort } from '../../../domain/ports/out/catalogos/servicio.repository.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';

export class GestionarServiciosYPrecioBaseService implements GestionarServiciosYPrecioBaseUseCase {
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly servicios: ServicioRepositoryPort,
    private readonly historial: ServicioPrecioHistorialRepositoryPort,
    private readonly ids: GeneradorIdPort,
  ) {}

  async listar(
    actor: UsuarioAutenticado,
    consulta: ConsultaDeServicios,
  ): Promise<Pagina<ServicioVista>> {
    const clinicaId = this.clinicaDe(actor);
    const paginacion = normalizarPaginacion(consulta);
    const q = consulta.q?.trim();
    const pagina = await this.servicios.listar(
      clinicaId,
      {
        q: q ? q : undefined,
        categoria: consulta.categoria,
        incluirArchivados: consulta.incluirArchivados ?? false,
      },
      paginacion,
    );
    return { ...pagina, items: pagina.items.map((s) => this.vista(s, actor)) };
  }

  async crear(actor: UsuarioAutenticado, comando: CrearServicioComando): Promise<ServicioVista> {
    const clinicaId = this.clinicaDe(actor);
    const nuevo = ServicioClinico.crear({ ...comando, id: this.ids.nuevoId(), clinicaId });
    await this.servicios.crear(nuevo, actor.usuarioId);
    return this.vistaActual(clinicaId, nuevo.id, actor);
  }

  async editar(
    actor: UsuarioAutenticado,
    servicioId: string,
    comando: EditarServicioComando,
  ): Promise<ServicioVista> {
    const clinicaId = this.clinicaDe(actor);
    await this.transaccion.ejecutar(async (tx) => {
      const actual = await this.servicios.buscarNoArchivado(clinicaId, servicioId, tx);
      if (!actual) throw new ServicioNoEncontradoError();
      if (actual.version !== comando.version) throw new VersionEnConflictoError();
      const cambiado = actual.conDatos(comando);
      if (!(await this.servicios.guardar(cambiado, actor.usuarioId, tx))) {
        throw new VersionEnConflictoError();
      }
      // FR-003: solo un cambio de precio deja entrada de historial, en la misma transacción.
      if (cambiado.cambioElPrecioRespectoDe(actual)) {
        await this.historial.agregar(
          HistorialPrecio.registrar({
            id: this.ids.nuevoId(),
            antes: actual,
            despues: cambiado,
            cambiadoPor: actor.usuarioId,
            cambiadoPorNombre: actor.nombre,
          }),
          tx,
        );
      }
    });
    return this.vistaActual(clinicaId, servicioId, actor);
  }

  async archivar(
    actor: UsuarioAutenticado,
    servicioId: string,
    version: number,
  ): Promise<ServicioVista> {
    const clinicaId = this.clinicaDe(actor);
    await this.transaccion.ejecutar(async (tx) => {
      const actual = await this.servicios.buscarNoArchivado(clinicaId, servicioId, tx);
      if (!actual) throw new ServicioNoEncontradoError();
      if (actual.version !== version) throw new VersionEnConflictoError();
      const cambiado = actual.archivar(new Date());
      if (!(await this.servicios.guardar(cambiado, actor.usuarioId, tx))) {
        throw new VersionEnConflictoError();
      }
    });
    return this.vistaActual(clinicaId, servicioId, actor);
  }

  async historialDePrecios(
    actor: UsuarioAutenticado,
    servicioId: string,
  ): Promise<{ items: HistorialPrecioVista[] }> {
    const clinicaId = this.clinicaDe(actor);
    if (!(await this.servicios.buscarNoArchivado(clinicaId, servicioId))) {
      throw new ServicioNoEncontradoError();
    }
    const entradas = await this.historial.listar(clinicaId, servicioId);
    return {
      items: entradas.map((e) => ({
        historialId: e.id,
        precioAnterior: e.precioAnterior.valor,
        precioNuevo: e.precioNuevo.valor,
        preciosPorTamanoAnterior: e.preciosPorTamanoAnterior.aObjeto(),
        preciosPorTamanoNuevo: e.preciosPorTamanoNuevo.aObjeto(),
        cambiadoPor: e.cambiadoPor,
        cambiadoPorNombre: e.cambiadoPorNombre,
        cambiadoEn: e.cambiadoEn ? fechaConOffset(e.cambiadoEn, actor.zonaHoraria) : null,
      })),
    };
  }

  // Apoyo ---------------------------------------------------------------------------------------

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }

  private async vistaActual(
    clinicaId: string,
    servicioId: string,
    actor: UsuarioAutenticado,
  ): Promise<ServicioVista> {
    const servicio = await this.servicios.buscar(clinicaId, servicioId);
    if (!servicio) throw new ServicioNoEncontradoError();
    return this.vista(servicio, actor);
  }

  private vista(s: ServicioClinico, actor: UsuarioAutenticado): ServicioVista {
    return {
      servicioId: s.id,
      codigo: s.codigo,
      nombre: s.nombre,
      categoria: s.categoria,
      duracionMin: s.duracionMin,
      agendable: s.agendable,
      requiereConsentimiento: s.requiereConsentimiento,
      precioBase: s.precioBase.valor,
      preciosPorTamano: s.preciosPorTamano.aObjeto(),
      categoriaImpuesto: s.categoriaImpuesto,
      activo: s.activo,
      archivadoEn: s.archivadoEn ? fechaConOffset(s.archivadoEn, actor.zonaHoraria) : null,
      version: s.version,
      actualizadoEn: s.actualizadoEn ? fechaConOffset(s.actualizadoEn, actor.zonaHoraria) : null,
    };
  }
}
