// Feature M0-004
// Feature M0-005
// Acceso a datos de usuarios en memoria (M0-004). Comparte con `UsuarioIdentidadMemoria` los
// usuarios de cada clínica, como la base de datos real: un usuario creado inicia sesión con su
// contraseña temporal, uno desactivado ya no entra y una contraseña restablecida rige al instante.
// La versión y los autores viven aparte (la identidad no los conoce) y se restauran con la
// transacción.
import { EmailDuplicadoError } from '../../src/domain/errors/email-duplicado.error';
import { Usuario as UsuarioIdentidad } from '../../src/domain/model/identidad/usuario';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../src/domain/model/shared/paginacion';
import { Usuario } from '../../src/domain/model/usuarios/usuario';
import type { ContextoTransaccion } from '../../src/domain/ports/out/transaccion.port';
import type {
  FiltroUsuariosLeidos,
  FiltroUsuariosPorRol,
  UsuarioLeido,
  UsuarioRepositoryPort,
} from '../../src/domain/ports/out/usuarios/usuario.repository.port';
import type { ClinicasMemoria } from './clinicas-memoria';
import type { UsuarioIdentidadMemoria } from './identidad-memoria';

interface MetaUsuario {
  version: number;
  creadoPor: string;
  actualizadoPor: string;
  creadoEn: Date;
  actualizadoEn: Date;
}

/** Copia un usuario de identidad cambiando solo lo indicado. */
function copiarIdentidad(
  u: UsuarioIdentidad,
  cambios: {
    nombre?: string;
    roles?: string[];
    sedes?: string[];
    tarjetaProfesional?: string | null;
    activo?: boolean;
    contrasenaHash?: string;
    debeCambiarContrasena?: boolean;
    intentosFallidos?: number;
    bloqueadoHasta?: Date | null;
  },
): UsuarioIdentidad {
  return new UsuarioIdentidad({
    id: u.id,
    clinica: u.clinica,
    email: u.email,
    nombre: cambios.nombre ?? u.nombre,
    contrasenaHash: cambios.contrasenaHash ?? u.contrasenaHash,
    roles: cambios.roles ?? u.roles,
    tarjetaProfesional:
      cambios.tarjetaProfesional !== undefined ? cambios.tarjetaProfesional : u.tarjetaProfesional,
    activo: cambios.activo ?? u.activo,
    debeCambiarContrasena: cambios.debeCambiarContrasena ?? u.debeCambiarContrasena,
    intentosFallidos: cambios.intentosFallidos ?? u.intentosFallidos,
    bloqueadoHasta:
      cambios.bloqueadoHasta !== undefined ? cambios.bloqueadoHasta : u.bloqueadoHasta,
    sedes: cambios.sedes ?? u.sedes,
  });
}

export class UsuariosMemoria implements UsuarioRepositoryPort {
  meta = new Map<string, MetaUsuario>();
  /** Para probar la carrera de dos altas con el mismo correo: la base rechaza la segunda. */
  duplicadoDeLaBase = false;
  /** Cuántos guardados devuelven `false` (otra persona se adelantó). */
  conflictosPendientes = 0;
  /** Para probar la atomicidad: falla DESPUÉS de haber guardado los datos del usuario. */
  falloDespuesDeGuardar: Error | null = null;
  /** Cuántas veces se contaron administradores (la regla del último administrador se evaluó). */
  conteosDeAdministradores = 0;

  constructor(
    private readonly identidad: UsuarioIdentidadMemoria,
    private readonly clinicas: ClinicasMemoria,
  ) {}

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén de metadatos. */
  guardar(): () => void {
    const copia = new Map(this.meta);
    return () => {
      this.meta = copia;
    };
  }

  private metaDe(id: string): MetaUsuario {
    return (
      this.meta.get(id) ?? {
        version: 1,
        creadoPor: 'semilla',
        actualizadoPor: 'semilla',
        creadoEn: new Date(0),
        actualizadoEn: new Date(0),
      }
    );
  }

  private aLeido(u: UsuarioIdentidad): UsuarioLeido {
    const m = this.metaDe(u.id);
    return {
      usuario: new Usuario({
        id: u.id,
        clinicaId: u.clinicaId!,
        email: u.email,
        nombre: u.nombre,
        roles: u.roles,
        sedes: [...u.sedes].sort(),
        tarjetaProfesional: u.tarjetaProfesional,
        activo: u.activo,
        version: m.version,
      }),
      creadoEn: m.creadoEn,
      actualizadoEn: m.actualizadoEn,
    };
  }

  private deLaClinica(clinicaId: string): UsuarioIdentidad[] {
    return [...this.identidad.usuarios.values()].filter((u) => u.clinicaId === clinicaId);
  }

  async listar(
    clinicaId: string,
    filtro: FiltroUsuariosLeidos,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<UsuarioLeido>> {
    const q = filtro.q?.toLowerCase();
    const coinciden = this.deLaClinica(clinicaId)
      .filter((u) => filtro.activo === undefined || u.activo === filtro.activo)
      .filter((u) => !filtro.rol || u.roles.includes(filtro.rol))
      .filter((u) => !q || u.nombre.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
      .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id));
    const desde = calcularDesplazamiento(paginacion);
    return crearPagina(
      coinciden.slice(desde, desde + paginacion.tamanoPagina).map((u) => this.aLeido(u)),
      coinciden.length,
      paginacion,
    );
  }

  async listarPorRol(clinicaId: string, filtro: FiltroUsuariosPorRol): Promise<UsuarioLeido[]> {
    return this.deLaClinica(clinicaId)
      .filter((u) => u.activo === filtro.activo)
      .filter((u) => u.roles.includes(filtro.rol))
      .filter((u) => !filtro.sedeId || u.sedes.includes(filtro.sedeId))
      .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id))
      .map((u) => this.aLeido(u));
  }

  async buscar(clinicaId: string, usuarioId: string): Promise<UsuarioLeido | null> {
    const u = this.identidad.usuarios.get(usuarioId);
    return u && u.clinicaId === clinicaId ? this.aLeido(u) : null;
  }

  async crear(
    usuario: Usuario,
    contrasenaHash: string,
    actorId: string,
    _tx: ContextoTransaccion,
  ): Promise<void> {
    const repetido = [...this.identidad.usuarios.values()].some((u) => u.email === usuario.email);
    if (repetido || this.duplicadoDeLaBase) throw new EmailDuplicadoError();
    const clinica = this.clinicas.filas.get(usuario.clinicaId)!.clinica;
    const ahora = new Date();
    this.identidad.agregar(
      new UsuarioIdentidad({
        id: usuario.id,
        clinica: { id: clinica.id, estado: clinica.estado, zonaHoraria: clinica.zonaHoraria },
        email: usuario.email,
        nombre: usuario.nombre,
        contrasenaHash,
        roles: usuario.roles,
        tarjetaProfesional: usuario.tarjetaProfesional,
        activo: usuario.activo,
        debeCambiarContrasena: true,
        intentosFallidos: 0,
        bloqueadoHasta: null,
        sedes: usuario.sedes,
      }),
    );
    this.meta.set(usuario.id, {
      version: 1,
      creadoPor: actorId,
      actualizadoPor: actorId,
      creadoEn: ahora,
      actualizadoEn: ahora,
    });
    if (this.falloDespuesDeGuardar) throw this.falloDespuesDeGuardar;
  }

  /** Reemplaza (nunca muta): la transacción restaura copias de los mapas. */
  private reemplazar(
    clinicaId: string,
    usuarioId: string,
    versionLeida: number | null,
    actorId: string,
    cambios: Parameters<typeof copiarIdentidad>[1],
  ): boolean {
    const u = this.identidad.usuarios.get(usuarioId);
    if (!u || u.clinicaId !== clinicaId) return false;
    if (versionLeida !== null) {
      if (this.conflictosPendientes > 0) {
        this.conflictosPendientes -= 1;
        return false;
      }
      if (this.metaDe(usuarioId).version !== versionLeida) return false;
    }
    const m = this.metaDe(usuarioId);
    this.identidad.agregar(copiarIdentidad(u, cambios));
    this.meta.set(usuarioId, {
      ...m,
      version: m.version + 1,
      actualizadoPor: actorId,
      actualizadoEn: new Date(),
    });
    if (this.falloDespuesDeGuardar) throw this.falloDespuesDeGuardar;
    return true;
  }

  async guardarDatos(usuario: Usuario, actorId: string): Promise<boolean> {
    return this.reemplazar(usuario.clinicaId, usuario.id, usuario.version, actorId, {
      nombre: usuario.nombre,
      roles: usuario.roles,
      sedes: usuario.sedes,
      tarjetaProfesional: usuario.tarjetaProfesional,
    });
  }

  async guardarEstado(usuario: Usuario, actorId: string): Promise<boolean> {
    return this.reemplazar(usuario.clinicaId, usuario.id, usuario.version, actorId, {
      activo: usuario.activo,
    });
  }

  async restablecerContrasena(
    clinicaId: string,
    usuarioId: string,
    contrasenaHash: string,
    actorId: string,
  ): Promise<boolean> {
    return this.reemplazar(clinicaId, usuarioId, null, actorId, {
      contrasenaHash,
      debeCambiarContrasena: true,
      intentosFallidos: 0,
      bloqueadoHasta: null,
    });
  }

  async contarAdministradoresActivos(
    clinicaId: string,
    exceptoUsuarioId: string | null,
  ): Promise<number> {
    this.conteosDeAdministradores += 1;
    return this.deLaClinica(clinicaId).filter(
      (u) => u.activo && u.roles.includes('ADMIN_CLINICA') && u.id !== exceptoUsuarioId,
    ).length;
  }

  autoresDe(usuarioId: string): { creadoPor: string; actualizadoPor: string } {
    const m = this.metaDe(usuarioId);
    return { creadoPor: m.creadoPor, actualizadoPor: m.actualizadoPor };
  }

  versionDe(usuarioId: string): number {
    return this.metaDe(usuarioId).version;
  }
}
