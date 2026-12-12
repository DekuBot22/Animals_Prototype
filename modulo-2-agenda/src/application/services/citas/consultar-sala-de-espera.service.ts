// Feature M2-009
import {
  NoAutenticadoError,
  SedeNoPermitidaError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import { NoEsQuienAtiendeError } from '../../../domain/errors/no-es-quien-atiende.error';
import { exigirCitaEnSede } from '../../../domain/model/citas/agenda';
import { SalaEspera } from '../../../domain/model/citas/sala-espera';
import { transicionDeCita } from '../../../domain/model/citas/transiciones-cita';
import type {
  ConsultarSalaDeEsperaUseCase,
  SolicitudSalaEspera,
} from '../../../domain/ports/in/citas/consultar-sala-de-espera.use-case';
import type {
  CitaBloqueada,
  CitaCambioRepositoryPort,
} from '../../../domain/ports/out/citas/cita-cambio.repository.port';
import type { SalaEsperaRepositoryPort } from '../../../domain/ports/out/citas/sala-espera.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';

interface CitaParaSala {
  cita: CitaBloqueada;
  clinicaId: string;
  usuarioId: string;
  nombre: string;
  tx: ContextoTransaccion;
}

export class ConsultarSalaDeEsperaService implements ConsultarSalaDeEsperaUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly sala: SalaEsperaRepositoryPort,
    private readonly cambios: Pick<CitaCambioRepositoryPort, 'bloquear' | 'actualizar'>,
    private readonly transaccion: TransaccionPort,
    private readonly ahora: () => Date,
    private readonly pacientesFrontUrl: string,
  ) {}

  async listar() {
    const clinicaId = this.contexto.clinicaId();
    const { sedeActiva, zonaHoraria } = this.contexto.obtener();
    if (!sedeActiva) throw new SedeNoPermitidaError();

    const sala = new SalaEspera(this.ahora(), zonaHoraria);
    const citas = await this.sala.listar(clinicaId, sedeActiva, sala.rango);
    return { items: sala.proyectar(citas) };
  }

  atender(citaId: string, { version }: SolicitudSalaEspera) {
    return this.conCitaBloqueada(citaId, async ({ cita, clinicaId, usuarioId, nombre, tx }) => {
      const estado = transicionDeCita('tomar', cita.estado);
      exigirVersion(cita, version);
      const parametros = new URLSearchParams({ mascotaId: cita.mascotaId, citaId });
      const urlAtencion = this.pacientesFrontUrl.replace(/\/+$/, '') + '/atenciones?' + parametros;
      await this.cambios.actualizar(
        clinicaId,
        citaId,
        version,
        {
          estado,
          usuarioId,
          ahora: this.ahora(),
          atiende: { veterinarioId: usuarioId, nombre },
        },
        tx,
      );
      return { estado, urlAtencion, version: version + 1 };
    });
  }

  devolver(citaId: string, { version }: SolicitudSalaEspera) {
    return this.conCitaBloqueada(citaId, async ({ cita, clinicaId, usuarioId, tx }) => {
      const estado = transicionDeCita('devolver', cita.estado);
      if (cita.atiendeVeterinarioId !== usuarioId) throw new NoEsQuienAtiendeError();
      exigirVersion(cita, version);
      await this.cambios.actualizar(
        clinicaId,
        citaId,
        version,
        {
          estado,
          usuarioId,
          ahora: this.ahora(),
          desdeAtencion: true,
        },
        tx,
      );
      return { estado, version: version + 1 };
    });
  }

  private conCitaBloqueada<T>(
    citaId: string,
    trabajar: (datos: CitaParaSala) => Promise<T>,
  ): Promise<T> {
    const clinicaId = this.contexto.clinicaId();
    const { usuarioId, nombre, sedeActiva } = this.contexto.obtener();
    if (!usuarioId || nombre === undefined) throw new NoAutenticadoError();
    if (!sedeActiva) throw new SedeNoPermitidaError();

    return this.transaccion.ejecutar(async (tx) => {
      const cita = exigirCitaEnSede(await this.cambios.bloquear(clinicaId, citaId, tx), [
        sedeActiva,
      ]);
      return trabajar({ cita, clinicaId, usuarioId, nombre, tx });
    });
  }
}

function exigirVersion(cita: CitaBloqueada, version: number) {
  if (cita.version !== version) throw new VersionEnConflictoError();
}
