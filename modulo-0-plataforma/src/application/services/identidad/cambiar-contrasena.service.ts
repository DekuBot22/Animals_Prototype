// Feature M0-001
// POST /auth/cambiar-contrasena (US4, FR-006, FR-008): valida la política de la nueva y la
// contraseña actual, y guarda solo el hash.
import { ContrasenaActualIncorrectaError } from '../../../domain/errors/contrasena-actual-incorrecta.error';
import { NoAutenticadoError } from '../../../domain/errors/error-dominio';
import { ContrasenaPolicy } from '../../../domain/model/identidad/contrasena-policy';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import type {
  CambiarContrasenaComando,
  CambiarContrasenaUseCase,
} from '../../../domain/ports/in/identidad/cambiar-contrasena.use-case';
import type { HasheadorContrasenaPort } from '../../../domain/ports/out/identidad/hasheador-contrasena.port';
import type { UsuarioIdentidadRepositoryPort } from '../../../domain/ports/out/identidad/usuario-identidad.repository.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';

export class CambiarContrasenaService implements CambiarContrasenaUseCase {
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly usuarios: UsuarioIdentidadRepositoryPort,
    private readonly hasheador: HasheadorContrasenaPort,
  ) {}

  async ejecutar(actor: UsuarioAutenticado, comando: CambiarContrasenaComando): Promise<void> {
    ContrasenaPolicy.asegurar(comando.contrasenaNueva);

    const usuario = await this.usuarios.buscarPorId(actor.usuarioId, actor.clinicaId);
    if (!usuario) throw new NoAutenticadoError();
    const coincide = await this.hasheador.comparar(
      comando.contrasenaActual,
      usuario.contrasenaHash,
    );
    if (!coincide) throw new ContrasenaActualIncorrectaError();

    const hash = await this.hasheador.hashear(comando.contrasenaNueva);
    await this.transaccion.ejecutar((tx) =>
      this.usuarios.guardarContrasena(usuario.conContrasena(hash), tx),
    );
  }
}
