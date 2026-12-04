// Feature M4-001
// Caso de uso «Gestionar proveedores» (US1, FR-001 a FR-003). La clínica sale siempre del token del
// actor. Un proveedor no se borra: editar con `activo` falso lo inactiva y con `activo` verdadero lo
// reactiva. El auxiliar de farmacia solo ve los activos (FR-003: es la lista de la que elige al
// registrar una entrada); el administrador ve todos o filtra.
import { ProhibidoError, VersionEnConflictoError } from '../../../domain/errors/error-dominio';
import { ProveedorNoEncontradoError } from '../../../domain/errors/proveedor-no-encontrado.error';
import { Proveedor } from '../../../domain/model/catalogo/proveedor';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import { normalizarPaginacion, type Pagina } from '../../../domain/model/shared/paginacion';
import type {
  ConsultaDeProveedores,
  CrearProveedorComando,
  EditarProveedorComando,
  GestionarProveedoresUseCase,
  ProveedorCreado,
  ProveedorVista,
} from '../../../domain/ports/in/catalogo/gestionar-proveedores.use-case';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { ProveedorRepositoryPort } from '../../../domain/ports/out/catalogo/proveedor.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';

export class GestionarProveedoresService implements GestionarProveedoresUseCase {
  constructor(
    private readonly proveedores: ProveedorRepositoryPort,
    private readonly ids: GeneradorIdPort,
    private readonly reloj: RelojPort,
  ) {}

  async listar(
    actor: UsuarioAutenticado,
    consulta: ConsultaDeProveedores,
  ): Promise<Pagina<ProveedorVista>> {
    const clinicaId = this.clinicaDe(actor);
    const q = typeof consulta.q === 'string' ? consulta.q.trim() : '';
    const pedidoActivo = typeof consulta.activo === 'boolean' ? consulta.activo : undefined;
    // FR-003: quien no administra solo ve los activos, pida lo que pida.
    const activo = actor.roles.includes('ADMIN_CLINICA') ? pedidoActivo : true;
    const pagina = await this.proveedores.listar(
      clinicaId,
      { ...(q === '' ? {} : { q }), ...(activo === undefined ? {} : { activo }) },
      normalizarPaginacion(consulta),
    );
    return { ...pagina, items: pagina.items.map((p) => this.vista(p, actor)) };
  }

  async crear(actor: UsuarioAutenticado, comando: CrearProveedorComando): Promise<ProveedorCreado> {
    const clinicaId = this.clinicaDe(actor);
    const nuevo = Proveedor.crear(
      { ...comando, id: this.ids.nuevoId(), clinicaId },
      this.reloj.ahora(),
    );
    await this.proveedores.crear(nuevo, actor.usuarioId);
    return { proveedorId: nuevo.id, version: nuevo.version };
  }

  async editar(
    actor: UsuarioAutenticado,
    proveedorId: string,
    comando: EditarProveedorComando,
  ): Promise<ProveedorVista> {
    const clinicaId = this.clinicaDe(actor);
    const actual = await this.proveedores.buscar(clinicaId, proveedorId);
    if (!actual) throw new ProveedorNoEncontradoError();
    if (actual.version !== comando.version) throw new VersionEnConflictoError();
    const cambiado = actual.conDatos(comando, this.reloj.ahora());
    if (!(await this.proveedores.guardar(cambiado, actor.usuarioId))) {
      throw new VersionEnConflictoError();
    }
    const guardado = await this.proveedores.buscar(clinicaId, proveedorId);
    if (!guardado) throw new ProveedorNoEncontradoError();
    return this.vista(guardado, actor);
  }

  // Apoyo ---------------------------------------------------------------------------------------

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }

  private vista(p: Proveedor, actor: UsuarioAutenticado): ProveedorVista {
    return {
      proveedorId: p.id,
      nit: p.nit.numero,
      digitoVerificacion: p.nit.digitoVerificacion,
      razonSocial: p.razonSocial,
      contacto: p.contacto,
      email: p.email,
      telefono: p.telefono,
      direccion: p.direccion,
      ciudad: p.ciudad,
      diasEntrega: p.diasEntrega,
      activo: p.activo,
      version: p.version,
      actualizadoEn: p.actualizadoEn ? fechaConOffset(p.actualizadoEn, actor.zonaHoraria) : null,
    };
  }
}
