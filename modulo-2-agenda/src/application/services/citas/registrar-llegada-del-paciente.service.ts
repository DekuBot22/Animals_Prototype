// Feature M2-008
import {
  NoAutenticadoError,
  SedeNoPermitidaError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import { exigirCitaEnSede } from '../../../domain/model/citas/agenda';
import {
  validarDiaDeLlegada,
  validarToleranciaInasistencia,
} from '../../../domain/model/citas/llegada';
import { transicionDeCita } from '../../../domain/model/citas/transiciones-cita';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type {
  RegistrarLlegadaDelPacienteUseCase,
  SolicitudLlegada,
} from '../../../domain/ports/in/citas/registrar-llegada-del-paciente.use-case';
import type {
  CitaBloqueada,
  CitaCambioRepositoryPort,
} from '../../../domain/ports/out/citas/cita-cambio.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';

interface CitaParaRecepcion {
  cita: CitaBloqueada;
  clinicaId: string;
  usuarioId: string;
  nombre?: string;
  zonaHoraria: string;
  tx: ContextoTransaccion;
}

export class RegistrarLlegadaDelPacienteService implements RegistrarLlegadaDelPacienteUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly cambios: Pick<
      CitaCambioRepositoryPort,
      'bloquear' | 'actualizar' | 'registrar'
    >,
    private readonly transaccion: TransaccionPort,
    private readonly ahora: () => Date,
  ) {}

  llegada(citaId: string, { version }: SolicitudLlegada) {
    return this.conCitaBloqueada(
      citaId,
      version,
      async ({ cita, clinicaId, usuarioId, zonaHoraria, tx }) => {
        const estado = transicionDeCita('llegada', cita.estado);
        const ahora = this.ahora();
        validarDiaDeLlegada(cita.inicio, ahora, zonaHoraria);
        await this.cambios.actualizar(clinicaId, citaId, version, { estado, usuarioId, ahora }, tx);
        return { estado, llegadaEn: fechaConOffset(ahora, zonaHoraria), version: version + 1 };
      },
    );
  }

  inasistencia(citaId: string, { version }: SolicitudLlegada) {
    return this.conCitaBloqueada(
      citaId,
      version,
      async ({ cita, clinicaId, usuarioId, nombre, tx }) => {
        const estado = transicionDeCita('inasistencia', cita.estado);
        const ahora = this.ahora();
        validarToleranciaInasistencia(cita.inicio, ahora);
        await this.cambios.actualizar(clinicaId, citaId, version, { estado, usuarioId, ahora }, tx);
        await this.cambios.registrar(
          {
            clinicaId,
            citaId,
            tipo: 'INASISTENCIA',
            inicioAnterior: cita.inicio,
            inicioNuevo: null,
            veterinarioAnteriorId: cita.veterinarioId,
            veterinarioNuevoId: null,
            motivo: null,
            observacion: null,
            registradoPor: usuarioId,
            registradoPorNombre: nombre ?? null,
            registradoEn: ahora,
          },
          tx,
        );
        return { estado, version: version + 1 };
      },
    );
  }

  private conCitaBloqueada<T>(
    citaId: string,
    version: number,
    trabajar: (datos: CitaParaRecepcion) => Promise<T>,
  ): Promise<T> {
    const clinicaId = this.contexto.clinicaId();
    const { usuarioId, nombre, sedeActiva, zonaHoraria } = this.contexto.obtener();
    if (!usuarioId) throw new NoAutenticadoError();
    if (!sedeActiva) throw new SedeNoPermitidaError();

    return this.transaccion.ejecutar(async (tx) => {
      const cita = exigirCitaEnSede(await this.cambios.bloquear(clinicaId, citaId, tx), [
        sedeActiva,
      ]);
      if (cita.version !== version) throw new VersionEnConflictoError();
      return trabajar({ cita, clinicaId, usuarioId, nombre, zonaHoraria, tx });
    });
  }
}
