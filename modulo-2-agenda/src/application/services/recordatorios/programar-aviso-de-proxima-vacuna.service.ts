// Feature M2-016
// Feature M2-011
import { crearAvisoVacuna } from '../../../domain/model/recordatorios/aviso-vacuna';
import type {
  ProgramarAvisoDeProximaVacunaUseCase,
  VacunaAplicada,
} from '../../../domain/ports/in/recordatorios/programar-aviso-de-proxima-vacuna.use-case';
import type { BloqueosAgendaPort } from '../../../domain/ports/out/citas/bloqueos-agenda.port';
import type { MascotaInactivadaRepositoryPort } from '../../../domain/ports/out/citas/mascota-inactivada.repository.port';
import type { AvisoVacunaRepositoryPort } from '../../../domain/ports/out/recordatorios/aviso-vacuna.repository.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';

export class ProgramarAvisoDeProximaVacunaService implements ProgramarAvisoDeProximaVacunaUseCase {
  constructor(
    private readonly avisos: AvisoVacunaRepositoryPort,
    private readonly reloj: () => Date,
    private readonly bloqueos: Pick<BloqueosAgendaPort, 'bloquearMascota'>,
    private readonly inactivaciones: Pick<MascotaInactivadaRepositoryPort, 'existe'>,
  ) {}

  async programar(aplicacion: VacunaAplicada, tx: ContextoTransaccion): Promise<void> {
    await this.bloqueos.bloquearMascota(aplicacion, tx);
    if (await this.avisos.existeAplicacion(aplicacion, tx)) return;
    if (await this.avisos.existeAplicacionPosterior(aplicacion, tx)) return;

    await this.avisos.reemplazarPendientes(aplicacion, tx);
    const { proximaDosisFecha } = aplicacion;
    if (proximaDosisFecha === null || (await this.inactivaciones.existe(aplicacion, tx))) return;

    await this.avisos.insertar(
      crearAvisoVacuna({ ...aplicacion, proximaDosisFecha }, this.reloj()),
      tx,
    );
  }
}
