// Feature M0-002
// POST /admin/clinicas (US1, FR-001 a FR-003, FR-007): crea la clínica, su primera sede y su
// administrador en una sola transacción y entrega la contraseña temporal una única vez.
import { DatosInvalidosError } from '../../../domain/errors/error-dominio';
import { EmailDuplicadoError } from '../../../domain/errors/email-duplicado.error';
import { NitDuplicadoError } from '../../../domain/errors/nit-duplicado.error';
import { Clinica } from '../../../domain/model/clinicas/clinica';
import { Nit } from '../../../domain/model/clinicas/nit';
import { esPlan } from '../../../domain/model/clinicas/plan-suscripcion';
import { ZonaHoraria } from '../../../domain/model/clinicas/zona-horaria';
import { normalizarEmail } from '../../../domain/model/identidad/email';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import type {
  ClinicaRegistrada,
  RegistrarClinicaComando,
  RegistrarClinicaYSuscripcionUseCase,
} from '../../../domain/ports/in/clinicas/registrar-clinica-y-suscripcion.use-case';
import type { ClinicaRepositoryPort } from '../../../domain/ports/out/clinicas/clinica.repository.port';
import type { GeneradorContrasenaTemporalPort } from '../../../domain/ports/out/clinicas/generador-contrasena-temporal.port';
import type { GeneradorSecretosPort } from '../../../domain/ports/out/identidad/generador-secretos.port';
import type { HasheadorContrasenaPort } from '../../../domain/ports/out/identidad/hasheador-contrasena.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';

function textoONulo(valor: string | undefined): string | null {
  const limpio = valor?.trim() ?? '';
  return limpio === '' ? null : limpio;
}

export class RegistrarClinicaYSuscripcionService implements RegistrarClinicaYSuscripcionUseCase {
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly clinicas: ClinicaRepositoryPort,
    private readonly hasheador: HasheadorContrasenaPort,
    private readonly secretos: GeneradorSecretosPort,
    private readonly contrasenasTemporales: GeneradorContrasenaTemporalPort,
  ) {}

  async ejecutar(
    actor: UsuarioAutenticado,
    comando: RegistrarClinicaComando,
  ): Promise<ClinicaRegistrada> {
    const nit = Nit.desde(comando.nit);
    const zonaHoraria = ZonaHoraria.desde(comando.zonaHoraria);
    if (!esPlan(comando.plan)) {
      throw new DatosInvalidosError([{ campo: 'plan', problema: 'Debe ser BASICO o PRO' }]);
    }
    const email = normalizarEmail(comando.administrador.email);

    const clinica = Clinica.registrar({
      id: this.secretos.nuevoId(),
      razonSocial: comando.razonSocial.trim(),
      nombreComercial: comando.nombreComercial.trim(),
      nit,
      zonaHoraria,
      plan: comando.plan,
    });
    const sede = {
      id: this.secretos.nuevoId(),
      nombre: comando.primeraSede.nombre.trim(),
      direccion: textoONulo(comando.primeraSede.direccion),
      ciudad: textoONulo(comando.primeraSede.ciudad),
      telefono: textoONulo(comando.primeraSede.telefono),
    };
    // La contraseña temporal solo existe aquí y en la respuesta; a la base va únicamente su hash.
    const contrasenaTemporal = this.contrasenasTemporales.nueva();
    const administrador = {
      id: this.secretos.nuevoId(),
      email,
      nombre: comando.administrador.nombre.trim(),
      contrasenaHash: await this.hasheador.hashear(contrasenaTemporal),
    };

    await this.transaccion.ejecutar(async (tx) => {
      if (await this.clinicas.existeNit(clinica.nit, tx)) throw new NitDuplicadoError();
      if (await this.clinicas.existeEmail(email, tx)) throw new EmailDuplicadoError();
      await this.clinicas.registrar({ clinica, sede, administrador }, actor.usuarioId, tx);
    });

    return {
      clinicaId: clinica.id,
      sedeId: sede.id,
      administrador: { usuarioId: administrador.id, email, contrasenaTemporal },
    };
  }
}
