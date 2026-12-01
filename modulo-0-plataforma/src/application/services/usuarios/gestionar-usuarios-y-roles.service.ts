// Feature M0-004
// GET/POST/PUT/PATCH /admin/usuarios y POST /admin/usuarios/{id}/restablecer-contrasena (US1 y US2,
// FR-001 a FR-007). La clínica sale siempre del token del administrador (NFR-001). Toda operación
// que cambia cuántos usuarios activos o cuántos administradores activos tiene la clínica bloquea la
// fila de la clínica dentro de la transacción (`FOR UPDATE`): el conteo y el cambio son atómicos y
// dos operaciones simultáneas no superan el límite del plan ni dejan la clínica sin administrador.
import { ClinicaNoEncontradaError } from '../../../domain/errors/clinica-no-encontrada.error';
import { EmailDuplicadoError } from '../../../domain/errors/email-duplicado.error';
import {
  DatosInvalidosError,
  ProhibidoError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import { SedeInactivaError } from '../../../domain/errors/sede-inactiva.error';
import { UltimoAdministradorError } from '../../../domain/errors/ultimo-administrador.error';
import { UsuarioNoEncontradoError } from '../../../domain/errors/usuario-no-encontrado.error';
import { UsuarioSinSedesError } from '../../../domain/errors/usuario-sin-sedes.error';
import { asegurarCupoDeUsuario } from '../../../domain/model/clinicas/plan-suscripcion';
import { normalizarEmail } from '../../../domain/model/identidad/email';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import {
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../../domain/model/shared/paginacion';
import { ROLES_ASIGNABLES, Usuario } from '../../../domain/model/usuarios/usuario';
import type {
  CambiarEstadoUsuarioComando,
  CrearUsuarioComando,
  EditarUsuarioComando,
  FiltroUsuarios,
  GestionarUsuariosYRolesUseCase,
  UsuarioCreado,
  UsuarioVista,
} from '../../../domain/ports/in/usuarios/gestionar-usuarios-y-roles.use-case';
import type { ClinicaRepositoryPort } from '../../../domain/ports/out/clinicas/clinica.repository.port';
import type { GeneradorContrasenaTemporalPort } from '../../../domain/ports/out/clinicas/generador-contrasena-temporal.port';
import type { SedeRepositoryPort } from '../../../domain/ports/out/clinicas/sede.repository.port';
import type { GeneradorSecretosPort } from '../../../domain/ports/out/identidad/generador-secretos.port';
import type { HasheadorContrasenaPort } from '../../../domain/ports/out/identidad/hasheador-contrasena.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';
import type {
  UsuarioLeido,
  UsuarioRepositoryPort,
} from '../../../domain/ports/out/usuarios/usuario.repository.port';

export class GestionarUsuariosYRolesService implements GestionarUsuariosYRolesUseCase {
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly clinicas: ClinicaRepositoryPort,
    private readonly sedes: SedeRepositoryPort,
    private readonly usuarios: UsuarioRepositoryPort,
    private readonly hasheador: HasheadorContrasenaPort,
    private readonly secretos: GeneradorSecretosPort,
    private readonly contrasenasTemporales: GeneradorContrasenaTemporalPort,
  ) {}

  // US1 · Crear y editar ------------------------------------------------------------------------

  async listar(
    actor: UsuarioAutenticado,
    filtro: FiltroUsuarios,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<UsuarioVista>> {
    const clinicaId = this.clinicaIdDe(actor);
    if (filtro.rol !== undefined && !(ROLES_ASIGNABLES as readonly string[]).includes(filtro.rol)) {
      throw new DatosInvalidosError([
        { campo: 'rol', problema: `Debe ser uno de: ${ROLES_ASIGNABLES.join(', ')}` },
      ]);
    }
    const zonaHoraria = await this.zonaHorariaDe(clinicaId);
    const q = filtro.q?.trim();
    const pagina = await this.usuarios.listar(
      clinicaId,
      { q: q === '' ? undefined : q, rol: filtro.rol, activo: filtro.activo },
      paginacion,
    );
    return crearPagina(
      pagina.items.map((leido) => this.vistaDe(leido, zonaHoraria)),
      pagina.total,
      paginacion,
    );
  }

  async crear(actor: UsuarioAutenticado, comando: CrearUsuarioComando): Promise<UsuarioCreado> {
    const clinicaId = this.clinicaIdDe(actor);
    // Los correos se guardan normalizados (decisión de M0-001: `normalizarEmail`).
    const email = normalizarEmail(comando.email ?? '');
    if (email === '') {
      throw new DatosInvalidosError([{ campo: 'email', problema: 'El correo es obligatorio' }]);
    }
    const nuevo = Usuario.crear({
      id: this.secretos.nuevoId(),
      clinicaId,
      email,
      nombre: comando.nombre,
      roles: comando.roles,
      sedes: comando.sedes,
      tarjetaProfesional: comando.tarjetaProfesional,
    });
    // La contraseña temporal solo existe aquí y en la respuesta; a la base va únicamente su hash.
    const contrasenaTemporal = this.contrasenasTemporales.nueva();
    const contrasenaHash = await this.hasheador.hashear(contrasenaTemporal);

    await this.transaccion.ejecutar(async (tx) => {
      const ficha = await this.clinicas.bloquearFicha(clinicaId, tx);
      if (!ficha) throw new ClinicaNoEncontradaError();
      if (await this.clinicas.existeEmail(email, tx)) throw new EmailDuplicadoError();
      await this.asegurarSedesAsignables(clinicaId, nuevo.sedes, [], tx);
      // FR-005: los usuarios activos se cuentan con la fila de la clínica bloqueada.
      asegurarCupoDeUsuario(ficha.clinica.plan, ficha.usuariosActivos);
      await this.usuarios.crear(nuevo, contrasenaHash, actor.usuarioId, tx);
    });
    return { usuarioId: nuevo.id, contrasenaTemporal };
  }

  async editar(
    actor: UsuarioAutenticado,
    usuarioId: string,
    comando: EditarUsuarioComando,
  ): Promise<UsuarioVista> {
    const clinicaId = this.clinicaIdDe(actor);

    await this.transaccion.ejecutar(async (tx) => {
      const ficha = await this.clinicas.bloquearFicha(clinicaId, tx);
      if (!ficha) throw new ClinicaNoEncontradaError();
      const leido = await this.usuarios.buscar(clinicaId, usuarioId, tx);
      if (!leido) throw new UsuarioNoEncontradoError();
      if (leido.usuario.version !== comando.version) throw new VersionEnConflictoError();

      const cambiado = leido.usuario.conDatos({
        nombre: comando.nombre,
        roles: comando.roles,
        sedes: comando.sedes,
        tarjetaProfesional: comando.tarjetaProfesional,
      });
      // Una sede inactiva que el usuario ya tenía puede quedarse; asignar una nueva inactiva, no.
      await this.asegurarSedesAsignables(clinicaId, cambiado.sedes, leido.usuario.sedes, tx);
      // FR-004: quitar el rol al último administrador activo deja la clínica sin administrador.
      if (leido.usuario.esAdministradorActivo && !cambiado.esAdministradorActivo) {
        await this.asegurarOtroAdministrador(clinicaId, usuarioId, tx);
      }
      if (!(await this.usuarios.guardarDatos(cambiado, actor.usuarioId, tx))) {
        throw new VersionEnConflictoError();
      }
    });
    return this.vistaActual(clinicaId, usuarioId);
  }

  // US2 · Desactivar y restablecer --------------------------------------------------------------

  async cambiarEstado(
    actor: UsuarioAutenticado,
    usuarioId: string,
    comando: CambiarEstadoUsuarioComando,
  ): Promise<UsuarioVista> {
    const clinicaId = this.clinicaIdDe(actor);

    await this.transaccion.ejecutar(async (tx) => {
      const ficha = await this.clinicas.bloquearFicha(clinicaId, tx);
      if (!ficha) throw new ClinicaNoEncontradaError();
      const leido = await this.usuarios.buscar(clinicaId, usuarioId, tx);
      if (!leido) throw new UsuarioNoEncontradoError();
      if (leido.usuario.version !== comando.version) throw new VersionEnConflictoError();
      // Pedir el estado que ya tiene no cambia nada (ni la versión).
      if (leido.usuario.activo === comando.activo) return;

      if (comando.activo) {
        // FR-005 y caso límite: reactivar también cuenta contra el límite del plan.
        asegurarCupoDeUsuario(ficha.clinica.plan, ficha.usuariosActivos);
        await this.asegurarUnaSedeActiva(clinicaId, leido.usuario.sedes, tx);
        await this.guardarEstado(leido.usuario.reactivar(), actor, tx);
        return;
      }
      // FR-004: el último administrador activo no se desactiva.
      if (leido.usuario.esAdministradorActivo) {
        await this.asegurarOtroAdministrador(clinicaId, usuarioId, tx);
      }
      await this.guardarEstado(leido.usuario.desactivar(), actor, tx);
    });
    return this.vistaActual(clinicaId, usuarioId);
  }

  async restablecerContrasena(
    actor: UsuarioAutenticado,
    usuarioId: string,
  ): Promise<{ contrasenaTemporal: string }> {
    const clinicaId = this.clinicaIdDe(actor);
    if (!(await this.usuarios.buscar(clinicaId, usuarioId))) throw new UsuarioNoEncontradoError();

    const contrasenaTemporal = this.contrasenasTemporales.nueva();
    const contrasenaHash = await this.hasheador.hashear(contrasenaTemporal);
    await this.transaccion.ejecutar(async (tx) => {
      const guardada = await this.usuarios.restablecerContrasena(
        clinicaId,
        usuarioId,
        contrasenaHash,
        actor.usuarioId,
        tx,
      );
      if (!guardada) throw new UsuarioNoEncontradoError();
    });
    return { contrasenaTemporal };
  }

  // Apoyo ---------------------------------------------------------------------------------------

  /** La clínica es la del token. Un token sin clínica (superadministrador) no administra una. */
  private clinicaIdDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }

  private async zonaHorariaDe(clinicaId: string): Promise<string> {
    const ficha = await this.clinicas.buscarFicha(clinicaId);
    if (!ficha) throw new ClinicaNoEncontradaError();
    return ficha.clinica.zonaHoraria;
  }

  /**
   * FR-002: las sedes existen en la clínica y están activas, y hay al menos una activa. Una sede
   * inactiva que ya tenía el usuario (`yaAsignadas`) puede conservarse; una nueva, no.
   */
  private async asegurarSedesAsignables(
    clinicaId: string,
    sedeIds: string[],
    yaAsignadas: string[],
    tx: ContextoTransaccion,
  ): Promise<void> {
    const delaClinica = new Map(
      (await this.sedes.listar(clinicaId, tx)).map((l) => [l.sede.id, l.sede]),
    );
    if (sedeIds.some((id) => !delaClinica.has(id))) {
      throw new DatosInvalidosError([
        { campo: 'sedes', problema: 'Incluye una sede que no existe en la clínica' },
      ]);
    }
    const inactivas = sedeIds.filter((id) => !delaClinica.get(id)!.activa);
    if (inactivas.some((id) => !yaAsignadas.includes(id))) throw new SedeInactivaError();
    if (inactivas.length === sedeIds.length) {
      throw new SedeInactivaError('El usuario necesita al menos una sede activa.');
    }
  }

  /** Reactivar: el usuario necesita al menos una sede activa para poder entrar. */
  private async asegurarUnaSedeActiva(
    clinicaId: string,
    sedeIds: string[],
    tx: ContextoTransaccion,
  ): Promise<void> {
    const delaClinica = await this.sedes.listar(clinicaId, tx);
    const tieneActiva = delaClinica.some((l) => l.sede.activa && sedeIds.includes(l.sede.id));
    if (!tieneActiva) {
      throw new UsuarioSinSedesError(
        'El usuario no tiene ninguna sede activa; asígnele una antes de reactivarlo.',
      );
    }
  }

  private async asegurarOtroAdministrador(
    clinicaId: string,
    usuarioId: string,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const otros = await this.usuarios.contarAdministradoresActivos(clinicaId, usuarioId, tx);
    if (otros === 0) throw new UltimoAdministradorError();
  }

  private async guardarEstado(
    usuario: Usuario,
    actor: UsuarioAutenticado,
    tx: ContextoTransaccion,
  ): Promise<void> {
    if (!(await this.usuarios.guardarEstado(usuario, actor.usuarioId, tx))) {
      throw new VersionEnConflictoError();
    }
  }

  private async vistaActual(clinicaId: string, usuarioId: string): Promise<UsuarioVista> {
    const zonaHoraria = await this.zonaHorariaDe(clinicaId);
    const leido = await this.usuarios.buscar(clinicaId, usuarioId);
    if (!leido) throw new UsuarioNoEncontradoError();
    return this.vistaDe(leido, zonaHoraria);
  }

  private vistaDe(leido: UsuarioLeido, zonaHoraria: string): UsuarioVista {
    const { usuario } = leido;
    return {
      usuarioId: usuario.id,
      nombre: usuario.nombre,
      email: usuario.email,
      roles: usuario.roles,
      sedes: usuario.sedes,
      tarjetaProfesional: usuario.tarjetaProfesional,
      activo: usuario.activo,
      version: usuario.version,
      actualizadoEn: fechaConOffset(leido.actualizadoEn, zonaHoraria),
    };
  }
}
