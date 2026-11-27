// Feature M0-001
// POST /auth/token (US3, FR-005): canjea el código de un solo uso por la sesión de la app.
import { CodigoAutorizacionInvalidoError } from '../../../domain/errors/codigo-autorizacion-invalido.error';
import type { RespuestaSesion } from '../../../domain/model/identidad/respuesta-sesion';
import type { CanjearCodigoUseCase } from '../../../domain/ports/in/identidad/canjear-codigo.use-case';
import type { CodigoAutorizacionRepositoryPort } from '../../../domain/ports/out/identidad/codigo-autorizacion.repository.port';
import type { EmisorTokenPort } from '../../../domain/ports/out/identidad/emisor-token.port';
import type { GeneradorSecretosPort } from '../../../domain/ports/out/identidad/generador-secretos.port';
import type { RelojPort } from '../../../domain/ports/out/identidad/reloj.port';
import type { UsuarioIdentidadRepositoryPort } from '../../../domain/ports/out/identidad/usuario-identidad.repository.port';
import { emitirSesion } from './emitir-sesion';

export class CanjearCodigoService implements CanjearCodigoUseCase {
  constructor(
    private readonly codigos: CodigoAutorizacionRepositoryPort,
    private readonly usuarios: UsuarioIdentidadRepositoryPort,
    private readonly emisor: EmisorTokenPort,
    private readonly secretos: GeneradorSecretosPort,
    private readonly reloj: RelojPort,
  ) {}

  async ejecutar(codigo: string): Promise<RespuestaSesion> {
    const ahora = this.reloj.ahora();
    const consumido = await this.codigos.consumir(this.secretos.hashear(codigo), ahora);
    if (!consumido) throw new CodigoAutorizacionInvalidoError();

    const usuario = await this.usuarios.buscarPorId(consumido.usuarioId, consumido.clinicaId);
    if (!usuario) throw new CodigoAutorizacionInvalidoError();
    // Canjear emite una sesión nueva: aplica las mismas reglas que iniciar sesión (FR-003).
    usuario.asegurarQuePuedeIngresar();
    return emitirSesion(usuario, this.emisor, ahora);
  }
}
