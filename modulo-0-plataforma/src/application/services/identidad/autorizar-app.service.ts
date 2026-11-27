// Feature M0-001
// GET /auth/autorizar (US3, FR-005): con sesión de navegador vigente entrega un código de un solo
// uso (60 s) a una app de la lista permitida; sin sesión manda a iniciar sesión.
import { VolverANoPermitidoError } from '../../../domain/errors/volver-a-no-permitido.error';
import type { AppsPermitidas } from '../../../domain/model/identidad/apps-permitidas';
import { CodigoAutorizacion } from '../../../domain/model/identidad/codigo-autorizacion';
import type {
  AutorizarAppComando,
  AutorizarAppUseCase,
  ResultadoAutorizacion,
} from '../../../domain/ports/in/identidad/autorizar-app.use-case';
import type { CodigoAutorizacionRepositoryPort } from '../../../domain/ports/out/identidad/codigo-autorizacion.repository.port';
import type { GeneradorSecretosPort } from '../../../domain/ports/out/identidad/generador-secretos.port';
import type { RelojPort } from '../../../domain/ports/out/identidad/reloj.port';
import type { SesionSsoRepositoryPort } from '../../../domain/ports/out/identidad/sesion-sso.repository.port';
import type { UsuarioIdentidadRepositoryPort } from '../../../domain/ports/out/identidad/usuario-identidad.repository.port';

export class AutorizarAppService implements AutorizarAppUseCase {
  constructor(
    private readonly apps: AppsPermitidas,
    private readonly sesiones: SesionSsoRepositoryPort,
    private readonly usuarios: UsuarioIdentidadRepositoryPort,
    private readonly codigos: CodigoAutorizacionRepositoryPort,
    private readonly secretos: GeneradorSecretosPort,
    private readonly reloj: RelojPort,
  ) {}

  async ejecutar(comando: AutorizarAppComando): Promise<ResultadoAutorizacion> {
    // La URL de retorno se valida siempre, haya sesión o no: nunca se redirige a un sitio ajeno.
    if (!this.apps.permite(comando.volverA)) throw new VolverANoPermitidoError();

    const ahora = this.reloj.ahora();
    const sesion = comando.sesionNavegadorId
      ? await this.sesiones.buscarPorId(comando.sesionNavegadorId)
      : null;
    if (!sesion || !sesion.estaVigente(ahora)) return { tipo: 'LOGIN' };

    // Un usuario desactivado o de una clínica suspendida ya no puede entrar por el inicio único.
    const usuario = await this.usuarios.buscarPorId(sesion.usuarioId, sesion.clinicaId);
    if (!usuario || !usuario.activo || usuario.clinica?.estado === 'SUSPENDIDA') {
      return { tipo: 'LOGIN' };
    }

    const codigo = this.secretos.nuevoCodigo();
    await this.codigos.crear(
      CodigoAutorizacion.crear(
        this.secretos.hashear(codigo),
        usuario.id,
        usuario.clinicaId,
        comando.volverA,
        ahora,
      ),
    );
    const url = new URL(comando.volverA);
    url.searchParams.set('codigo', codigo);
    return { tipo: 'CODIGO', url: url.toString() };
  }
}
