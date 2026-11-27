// Feature M0-001
// POST /auth/cerrar-sesion: revoca la sesión de navegador. Las sesiones ya entregadas a las apps
// (los tokens de 60 min) vencen solas.
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import type { CerrarSesionUseCase } from '../../../domain/ports/in/identidad/cerrar-sesion.use-case';
import type { RelojPort } from '../../../domain/ports/out/identidad/reloj.port';
import type { SesionSsoRepositoryPort } from '../../../domain/ports/out/identidad/sesion-sso.repository.port';

export class CerrarSesionService implements CerrarSesionUseCase {
  constructor(
    private readonly sesiones: SesionSsoRepositoryPort,
    private readonly reloj: RelojPort,
  ) {}

  async ejecutar(actor: UsuarioAutenticado, sesionNavegadorId?: string): Promise<void> {
    if (!sesionNavegadorId) return;
    await this.sesiones.revocar(
      sesionNavegadorId,
      actor.usuarioId,
      actor.clinicaId,
      this.reloj.ahora(),
    );
  }
}
