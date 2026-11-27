// Feature M0-001
// Inicio de sesión con correo y contraseña (US1, FR-001 a FR-003, FR-008).
//
// Todo el intento corre en una transacción con la fila del usuario bloqueada: el conteo de fallos
// no se pierde ni se duplica con intentos simultáneos. Los rechazos NO lanzan dentro de la
// transacción (revertiría el intento fallido que acaba de contarse): se devuelven como resultado
// y se lanzan después de confirmar.
import { CredencialesInvalidasError } from '../../../domain/errors/credenciales-invalidas.error';
import type { ErrorDominio } from '../../../domain/errors/error-dominio';
import { UsuarioBloqueadoError } from '../../../domain/errors/usuario-bloqueado.error';
import { normalizarEmail } from '../../../domain/model/identidad/email';
import { SesionNavegador } from '../../../domain/model/identidad/sesion-navegador';
import type { Usuario } from '../../../domain/model/identidad/usuario';
import type {
  IniciarSesionComando,
  IniciarSesionUseCase,
  ResultadoInicioSesion,
} from '../../../domain/ports/in/identidad/iniciar-sesion.use-case';
import type { EmisorTokenPort } from '../../../domain/ports/out/identidad/emisor-token.port';
import type { GeneradorSecretosPort } from '../../../domain/ports/out/identidad/generador-secretos.port';
import type { HasheadorContrasenaPort } from '../../../domain/ports/out/identidad/hasheador-contrasena.port';
import type { RelojPort } from '../../../domain/ports/out/identidad/reloj.port';
import type { SesionSsoRepositoryPort } from '../../../domain/ports/out/identidad/sesion-sso.repository.port';
import type { UsuarioIdentidadRepositoryPort } from '../../../domain/ports/out/identidad/usuario-identidad.repository.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';
import { emitirSesion } from './emitir-sesion';

type Intento =
  | { ok: true; usuario: Usuario; sesion: SesionNavegador }
  | { ok: false; error: ErrorDominio };

export class IniciarSesionService implements IniciarSesionUseCase {
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly usuarios: UsuarioIdentidadRepositoryPort,
    private readonly sesiones: SesionSsoRepositoryPort,
    private readonly hasheador: HasheadorContrasenaPort,
    private readonly emisor: EmisorTokenPort,
    private readonly secretos: GeneradorSecretosPort,
    private readonly reloj: RelojPort,
  ) {}

  async ejecutar(comando: IniciarSesionComando): Promise<ResultadoInicioSesion> {
    const email = normalizarEmail(comando.email);
    const ahora = this.reloj.ahora();

    const intento = await this.transaccion.ejecutar((tx) =>
      this.intentar(email, comando.contrasena, ahora, tx),
    );
    if (!intento.ok) throw intento.error;

    const respuesta = await emitirSesion(intento.usuario, this.emisor, ahora);
    return {
      respuesta,
      sesionNavegador: { id: intento.sesion.id, expiraEn: intento.sesion.expiraEn },
    };
  }

  private async intentar(
    email: string,
    contrasena: string,
    ahora: Date,
    tx: Parameters<UsuarioIdentidadRepositoryPort['bloquearPorEmail']>[1],
  ): Promise<Intento> {
    const encontrado = await this.usuarios.bloquearPorEmail(email, tx);
    if (!encontrado) {
      await this.hasheador.compararConHashFalso(contrasena);
      return { ok: false, error: new CredencialesInvalidasError() };
    }

    const usuario = encontrado.sinBloqueoVencido(ahora);
    if (usuario.estaBloqueado(ahora)) return { ok: false, error: new UsuarioBloqueadoError() };

    const coincide = await this.hasheador.comparar(contrasena, usuario.contrasenaHash);
    if (!coincide) {
      const fallido = usuario.conIntentoFallido(ahora);
      await this.usuarios.guardarIntentos(fallido, tx);
      // El intento que dispara el bloqueo ya avisa del bloqueo (SC-003).
      return {
        ok: false,
        error: fallido.estaBloqueado(ahora)
          ? new UsuarioBloqueadoError()
          : new CredencialesInvalidasError(),
      };
    }

    try {
      usuario.asegurarQuePuedeIngresar();
    } catch (error) {
      return { ok: false, error: error as ErrorDominio };
    }

    const ingresado = usuario.conIngresoExitoso();
    if (ingresado !== encontrado) await this.usuarios.guardarIntentos(ingresado, tx);
    const sesion = SesionNavegador.crear(
      this.secretos.nuevoId(),
      ingresado.id,
      ingresado.clinicaId,
      ahora,
    );
    await this.sesiones.crear(sesion, tx);
    return { ok: true, usuario: ingresado, sesion };
  }
}
