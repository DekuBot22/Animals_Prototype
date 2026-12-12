// Feature M2-011
import {
  MOTIVO_CANCELACION_POR_INACTIVACION,
  registrarCancelacionPorInactivacion,
  type CancelacionInactivacion,
} from '../../../domain/model/citas/cancelacion-inactivacion';
import type { CancelarCitasDeMascotaInactivaUseCase } from '../../../domain/ports/in/citas/cancelar-citas-de-mascota-inactiva.use-case';
import type { BloqueosAgendaPort } from '../../../domain/ports/out/citas/bloqueos-agenda.port';
import type { CitaCambioRepositoryPort } from '../../../domain/ports/out/citas/cita-cambio.repository.port';
import type { MascotaInactivadaRepositoryPort } from '../../../domain/ports/out/citas/mascota-inactivada.repository.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';

export class CancelarCitasDeMascotaInactivaService
  implements CancelarCitasDeMascotaInactivaUseCase
{
  constructor(
    private readonly inactivaciones: MascotaInactivadaRepositoryPort,
    private readonly citas: Pick<CitaCambioRepositoryPort, 'actualizar' | 'registrar'>,
    private readonly bloqueos: Pick<BloqueosAgendaPort, 'bloquearMascota'>,
    private readonly reloj: () => Date,
  ) {}

  async cancelar(inactivacion: CancelacionInactivacion, tx: ContextoTransaccion): Promise<void> {
    const { clinicaId, mascotaId } = inactivacion;
    const mascota = { clinicaId, mascotaId };
    // M2-007 toma primero la fila de la cita y luego el bloqueo de mascota.
    const citas = await this.inactivaciones.bloquearCitas(mascota, tx);
    await this.bloqueos.bloquearMascota(mascota, tx);

    const ahora = this.reloj();
    await this.inactivaciones.registrar(inactivacion, ahora, tx);
    for (const cita of citas) {
      await this.citas.actualizar(
        clinicaId,
        cita.id,
        cita.version,
        {
          estado: 'CANCELADA',
          motivo: MOTIVO_CANCELACION_POR_INACTIVACION,
          usuarioId: cita.actualizadoPor,
          ahora,
        },
        tx,
      );
      await this.citas.registrar(
        registrarCancelacionPorInactivacion(clinicaId, cita.id, ahora),
        tx,
      );
    }
    await this.inactivaciones.cancelarAvisos(mascota, ahora, tx);
    await this.inactivaciones.marcarHospitalizacion(inactivacion, ahora, tx);
  }
}
