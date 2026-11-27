// Feature M0-001
// GET /auth/yo (FR-007): los datos del usuario del token. Roles, sedes y zona horaria son los de la
// sesión (BR-003: los cambios se reflejan en la siguiente sesión); el correo y la bandera de
// cambio de contraseña se leen al momento. Un usuario desactivado conserva el acceso hasta que
// su sesión vence (caso límite de la spec), por eso aquí no se mira `activo`.
import { NoAutenticadoError } from '../../../domain/errors/error-dominio';
import type { DatosUsuarioActual } from '../../../domain/model/identidad/respuesta-sesion';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import type { ConsultarUsuarioActualUseCase } from '../../../domain/ports/in/identidad/consultar-usuario-actual.use-case';
import type { UsuarioIdentidadRepositoryPort } from '../../../domain/ports/out/identidad/usuario-identidad.repository.port';

export class ConsultarUsuarioActualService implements ConsultarUsuarioActualUseCase {
  constructor(private readonly usuarios: UsuarioIdentidadRepositoryPort) {}

  async ejecutar(actor: UsuarioAutenticado): Promise<DatosUsuarioActual> {
    const usuario = await this.usuarios.buscarPorId(actor.usuarioId, actor.clinicaId);
    if (!usuario) throw new NoAutenticadoError();
    return {
      usuarioId: actor.usuarioId,
      nombre: actor.nombre,
      email: usuario.email,
      clinicaId: actor.clinicaId,
      roles: actor.roles,
      sedes: actor.sedes,
      zonaHoraria: actor.zonaHoraria,
      debeCambiarContrasena: usuario.debeCambiarContrasena,
    };
  }
}
