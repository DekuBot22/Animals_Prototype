// Feature M2-010
import { CitaNoEncontradaError } from '../../../domain/errors/cita-no-encontrada.error';
import { registrarAtencion } from '../../../domain/model/citas/cita-atendida';
import type {
  DatosAtencionFinalizada,
  MarcarCitaComoAtendidaUseCase,
} from '../../../domain/ports/in/citas/marcar-cita-como-atendida.use-case';
import type { CitaCambioRepositoryPort } from '../../../domain/ports/out/citas/cita-cambio.repository.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';

export class MarcarCitaComoAtendidaService implements MarcarCitaComoAtendidaUseCase {
  constructor(
    private readonly citas: Pick<CitaCambioRepositoryPort, 'bloquear' | 'actualizar'>,
    private readonly ahora: () => Date,
  ) {}

  async marcar(
    clinicaId: string,
    datos: DatosAtencionFinalizada,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const { citaId, atencionId, finalizadaEn, veterinarioUsuarioId } = datos;
    if (citaId == null) return;

    const cita = await this.citas.bloquear(clinicaId, citaId, tx);
    if (!cita) throw new CitaNoEncontradaError();
    if (registrarAtencion(cita.estado, cita.atencionId, atencionId) === 'IGNORAR') return;

    await this.citas.actualizar(
      clinicaId,
      citaId,
      cita.version,
      {
        estado: 'ATENDIDA',
        atencionId,
        atendidaEn: finalizadaEn,
        usuarioId: veterinarioUsuarioId,
        ahora: this.ahora(),
      },
      tx,
    );
  }
}
