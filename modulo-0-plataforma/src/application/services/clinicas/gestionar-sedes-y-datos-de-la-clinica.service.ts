// Feature M0-003
// GET/PUT /admin/clinica y GET/POST/PUT/PATCH /admin/sedes (US1 y US2, FR-001 a FR-005).
// La clínica sale siempre del token del administrador (NFR-001). Altas y reactivaciones bloquean la
// fila de la clínica dentro de la transacción: el conteo de sedes activas y el cambio son atómicos.
import { ClinicaNoEncontradaError } from '../../../domain/errors/clinica-no-encontrada.error';
import { ProhibidoError, VersionEnConflictoError } from '../../../domain/errors/error-dominio';
import { SedeDuplicadaError } from '../../../domain/errors/sede-duplicada.error';
import { SedeNoEncontradaError } from '../../../domain/errors/sede-no-encontrada.error';
import { UsuarioSinSedesError } from '../../../domain/errors/usuario-sin-sedes.error';
import type { FichaClinica } from '../../../domain/model/clinicas/ficha-clinica';
import { asegurarCupoDeSede } from '../../../domain/model/clinicas/plan-suscripcion';
import { Sede } from '../../../domain/model/clinicas/sede';
import { ZonaHoraria } from '../../../domain/model/clinicas/zona-horaria';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type {
  ActualizarClinicaComando,
  CambiarEstadoSedeComando,
  ClinicaEditableVista,
  CrearSedeComando,
  EditarSedeComando,
  GestionarSedesYDatosDeLaClinicaUseCase,
  SedeVista,
} from '../../../domain/ports/in/clinicas/gestionar-sedes-y-datos-de-la-clinica.use-case';
import type { ClinicaRepositoryPort } from '../../../domain/ports/out/clinicas/clinica.repository.port';
import type {
  SedeLeida,
  SedeRepositoryPort,
} from '../../../domain/ports/out/clinicas/sede.repository.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';
import type { GeneradorSecretosPort } from '../../../domain/ports/out/identidad/generador-secretos.port';

export class GestionarSedesYDatosDeLaClinicaService
  implements GestionarSedesYDatosDeLaClinicaUseCase
{
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly clinicas: ClinicaRepositoryPort,
    private readonly sedes: SedeRepositoryPort,
    private readonly secretos: GeneradorSecretosPort,
  ) {}

  // US2 · Datos de la clínica -------------------------------------------------------------------

  async obtenerClinica(actor: UsuarioAutenticado): Promise<ClinicaEditableVista> {
    return this.vistaDeLaClinica(await this.clinicaDe(actor));
  }

  async actualizarClinica(
    actor: UsuarioAutenticado,
    comando: ActualizarClinicaComando,
  ): Promise<ClinicaEditableVista> {
    const clinicaId = this.clinicaIdDe(actor);
    const zonaHoraria = ZonaHoraria.desde(comando.zonaHoraria);

    await this.transaccion.ejecutar(async (tx) => {
      const ficha = await this.clinicas.buscarFicha(clinicaId, tx);
      if (!ficha) throw new ClinicaNoEncontradaError();
      if (ficha.clinica.version !== comando.version) throw new VersionEnConflictoError();
      const nueva = ficha.clinica.conDatos({
        nombreComercial: comando.nombreComercial,
        telefono: comando.telefono,
        direccion: comando.direccion,
        ciudad: comando.ciudad,
        zonaHoraria,
      });
      if (!(await this.clinicas.guardarDatos(nueva, actor.usuarioId, tx)))
        throw new VersionEnConflictoError();
    });
    return this.vistaDeLaClinica(await this.clinicaDe(actor));
  }

  // US1 · Sedes ---------------------------------------------------------------------------------

  async listarSedes(actor: UsuarioAutenticado): Promise<{ items: SedeVista[] }> {
    const clinicaId = this.clinicaIdDe(actor);
    const ficha = await this.clinicaDe(actor);
    const leidas = await this.sedes.listar(clinicaId);
    return { items: leidas.map((l) => this.vistaDeSede(l, ficha.clinica.zonaHoraria)) };
  }

  async crearSede(actor: UsuarioAutenticado, comando: CrearSedeComando): Promise<SedeVista> {
    const clinicaId = this.clinicaIdDe(actor);
    const nueva = Sede.crear({
      id: this.secretos.nuevoId(),
      clinicaId,
      nombre: comando.nombre,
      direccion: comando.direccion,
      ciudad: comando.ciudad,
      telefono: comando.telefono,
    });

    await this.transaccion.ejecutar(async (tx) => {
      const ficha = await this.clinicas.bloquearFicha(clinicaId, tx);
      if (!ficha) throw new ClinicaNoEncontradaError();
      await this.asegurarNombreLibre(clinicaId, nueva.nombre, null, tx);
      // FR-002: las sedes se cuentan con la fila de la clínica bloqueada.
      asegurarCupoDeSede(ficha.clinica.plan, ficha.sedesActivas);
      await this.sedes.crear(nueva, actor.usuarioId, tx);
    });
    return this.vistaDeSedeActual(actor, nueva.id);
  }

  async editarSede(
    actor: UsuarioAutenticado,
    sedeId: string,
    comando: EditarSedeComando,
  ): Promise<SedeVista> {
    const clinicaId = this.clinicaIdDe(actor);

    await this.transaccion.ejecutar(async (tx) => {
      const leida = await this.sedes.buscar(clinicaId, sedeId, tx);
      if (!leida) throw new SedeNoEncontradaError();
      if (leida.sede.version !== comando.version) throw new VersionEnConflictoError();
      const cambiada = leida.sede.conDatos({
        nombre: comando.nombre,
        direccion: comando.direccion,
        ciudad: comando.ciudad,
        telefono: comando.telefono,
      });
      await this.asegurarNombreLibre(clinicaId, cambiada.nombre, sedeId, tx);
      if (!(await this.sedes.guardarDatos(cambiada, actor.usuarioId, tx)))
        throw new VersionEnConflictoError();
    });
    return this.vistaDeSedeActual(actor, sedeId);
  }

  async cambiarEstadoSede(
    actor: UsuarioAutenticado,
    sedeId: string,
    comando: CambiarEstadoSedeComando,
  ): Promise<SedeVista> {
    const clinicaId = this.clinicaIdDe(actor);

    await this.transaccion.ejecutar(async (tx) => {
      const ficha = await this.clinicas.bloquearFicha(clinicaId, tx);
      if (!ficha) throw new ClinicaNoEncontradaError();
      const leida = await this.sedes.buscar(clinicaId, sedeId, tx);
      if (!leida) throw new SedeNoEncontradaError();
      if (leida.sede.version !== comando.version) throw new VersionEnConflictoError();
      // Pedir el estado que ya tiene no cambia nada (ni la versión).
      if (leida.sede.activa === comando.activa) return;

      if (comando.activa) {
        // FR-002: reactivar también cuenta contra el límite del plan.
        asegurarCupoDeSede(ficha.clinica.plan, ficha.sedesActivas);
        await this.guardarEstado(leida.sede.reactivar(), actor, tx);
        return;
      }

      // FR-003: ningún usuario activo puede quedar sin sedes activas.
      const sinSedes = await this.sedes.contarUsuariosQueQuedanSinSedes(clinicaId, sedeId, tx);
      if (sinSedes > 0) throw new UsuarioSinSedesError();
      // BR-001: aunque ningún usuario dependa de ella, la última sede activa no se desactiva.
      if (ficha.sedesActivas <= 1) {
        throw new UsuarioSinSedesError('La clínica debe conservar al menos una sede activa.');
      }
      await this.guardarEstado(leida.sede.desactivar(), actor, tx);
    });
    return this.vistaDeSedeActual(actor, sedeId);
  }

  // Apoyo ---------------------------------------------------------------------------------------

  /** La clínica es la del token. Un token sin clínica (superadministrador) no administra una. */
  private clinicaIdDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }

  private async clinicaDe(actor: UsuarioAutenticado): Promise<FichaClinica> {
    const ficha = await this.clinicas.buscarFicha(this.clinicaIdDe(actor));
    if (!ficha) throw new ClinicaNoEncontradaError();
    return ficha;
  }

  /** Caso límite: los nombres de sede se comparan sin distinguir mayúsculas. */
  private async asegurarNombreLibre(
    clinicaId: string,
    nombre: string,
    exceptoSedeId: string | null,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const existentes = await this.sedes.listar(clinicaId, tx);
    const repetida = existentes.some(
      (l) => l.sede.id !== exceptoSedeId && l.sede.tieneElMismoNombreQue(nombre),
    );
    if (repetida) throw new SedeDuplicadaError();
  }

  private async guardarEstado(
    sede: Sede,
    actor: UsuarioAutenticado,
    tx: ContextoTransaccion,
  ): Promise<void> {
    if (!(await this.sedes.guardarEstado(sede, actor.usuarioId, tx)))
      throw new VersionEnConflictoError();
  }

  private async vistaDeSedeActual(actor: UsuarioAutenticado, sedeId: string): Promise<SedeVista> {
    const ficha = await this.clinicaDe(actor);
    const leida = await this.sedes.buscar(this.clinicaIdDe(actor), sedeId);
    if (!leida) throw new SedeNoEncontradaError();
    return this.vistaDeSede(leida, ficha.clinica.zonaHoraria);
  }

  private vistaDeSede(leida: SedeLeida, zonaHoraria: string): SedeVista {
    const { sede } = leida;
    return {
      sedeId: sede.id,
      nombre: sede.nombre,
      direccion: sede.direccion,
      ciudad: sede.ciudad,
      telefono: sede.telefono,
      activa: sede.activa,
      version: sede.version,
      actualizadoEn: fechaConOffset(leida.actualizadoEn, zonaHoraria),
    };
  }

  private vistaDeLaClinica(ficha: FichaClinica): ClinicaEditableVista {
    const { clinica } = ficha;
    return {
      clinicaId: clinica.id,
      nombreComercial: clinica.nombreComercial,
      telefono: clinica.telefono,
      direccion: clinica.direccion,
      ciudad: clinica.ciudad,
      zonaHoraria: clinica.zonaHoraria,
      plan: clinica.plan,
      version: clinica.version,
      actualizadoEn: fechaConOffset(ficha.actualizadoEn, clinica.zonaHoraria),
    };
  }
}
