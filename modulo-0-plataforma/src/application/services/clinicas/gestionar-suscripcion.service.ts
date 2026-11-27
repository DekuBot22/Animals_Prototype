// Feature M0-002
// PATCH /admin/clinicas/{clinicaId}/estado y /plan (US2, FR-004, FR-005, FR-007). Control de
// concurrencia por versión: si otra persona modificó la clínica, `VERSION_EN_CONFLICTO`.
import { ClinicaNoEncontradaError } from '../../../domain/errors/clinica-no-encontrada.error';
import { DatosInvalidosError, VersionEnConflictoError } from '../../../domain/errors/error-dominio';
import type { EstadoClinica } from '../../../domain/model/clinicas/clinica';
import type { FichaClinica } from '../../../domain/model/clinicas/ficha-clinica';
import { esPlan } from '../../../domain/model/clinicas/plan-suscripcion';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import type { ClinicaVista } from '../../../domain/ports/in/clinicas/consultar-clinicas.use-case';
import type {
  CambiarEstadoComando,
  CambiarPlanComando,
  GestionarSuscripcionUseCase,
} from '../../../domain/ports/in/clinicas/gestionar-suscripcion.use-case';
import type { ClinicaRepositoryPort } from '../../../domain/ports/out/clinicas/clinica.repository.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';
import { aClinicaVista } from './vista-clinica';

export class GestionarSuscripcionService implements GestionarSuscripcionUseCase {
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly clinicas: ClinicaRepositoryPort,
  ) {}

  async cambiarEstado(
    actor: UsuarioAutenticado,
    clinicaId: string,
    comando: CambiarEstadoComando,
  ): Promise<ClinicaVista> {
    if (comando.estado !== 'ACTIVA' && comando.estado !== 'SUSPENDIDA') {
      throw new DatosInvalidosError([
        { campo: 'estado', problema: 'Debe ser ACTIVA o SUSPENDIDA' },
      ]);
    }
    const estado: EstadoClinica = comando.estado;

    await this.transaccion.ejecutar(async (tx) => {
      const ficha = await this.leerParaCambiar(clinicaId, comando.version, tx);
      // Pedir el estado que ya tiene no cambia nada (ni la versión).
      if (ficha.clinica.estado === estado) return;
      const nueva =
        estado === 'SUSPENDIDA'
          ? ficha.clinica.suspender(comando.motivo)
          : ficha.clinica.reactivar();
      if (!(await this.clinicas.guardarEstado(nueva, actor.usuarioId, tx)))
        throw new VersionEnConflictoError();
    });
    return this.vistaActual(clinicaId);
  }

  async cambiarPlan(
    actor: UsuarioAutenticado,
    clinicaId: string,
    comando: CambiarPlanComando,
  ): Promise<ClinicaVista> {
    if (!esPlan(comando.plan)) {
      throw new DatosInvalidosError([{ campo: 'plan', problema: 'Debe ser BASICO o PRO' }]);
    }
    const plan = comando.plan;

    await this.transaccion.ejecutar(async (tx) => {
      const ficha = await this.leerParaCambiar(clinicaId, comando.version, tx);
      if (ficha.clinica.plan === plan) return;
      // FR-005: el uso se mide dentro de la misma transacción que guarda el plan.
      const nueva = ficha.clinica.conPlan(plan, {
        sedesActivas: ficha.sedesActivas,
        usuariosActivos: ficha.usuariosActivos,
      });
      if (!(await this.clinicas.guardarPlan(nueva, actor.usuarioId, tx)))
        throw new VersionEnConflictoError();
    });
    return this.vistaActual(clinicaId);
  }

  private async leerParaCambiar(
    clinicaId: string,
    version: number,
    tx: ContextoTransaccion,
  ): Promise<FichaClinica> {
    const ficha = await this.clinicas.buscarFicha(clinicaId, tx);
    if (!ficha) throw new ClinicaNoEncontradaError();
    if (ficha.clinica.version !== version) throw new VersionEnConflictoError();
    return ficha;
  }

  private async vistaActual(clinicaId: string): Promise<ClinicaVista> {
    const ficha = await this.clinicas.buscarFicha(clinicaId);
    if (!ficha) throw new ClinicaNoEncontradaError();
    return aClinicaVista(ficha);
  }
}
