// Feature M2-007
import { CitaEnElPasadoError } from '../../../domain/errors/citas.error';
import {
  DatosInvalidosError,
  NoAutenticadoError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import { TransicionNoPermitidaError } from '../../../domain/errors/transicion-no-permitida.error';
import { exigirCitaEnSede, proyectarDetalle } from '../../../domain/model/citas/agenda';
import { cancelacionManual, type DatosCambioCita } from '../../../domain/model/citas/cambio-cita';
import { rangoDeCita } from '../../../domain/model/citas/cita';
import { validarInicioCita } from '../../../domain/model/citas/inicio-cita';
import { transicionDeCita } from '../../../domain/model/citas/transiciones-cita';
import { ValidadorEspacioCita } from '../../../domain/model/citas/validador-espacio-cita';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type {
  ReprogramarOCancelarCitaUseCase,
  SolicitudCancelacion,
  SolicitudReprogramacion,
} from '../../../domain/ports/in/citas/reprogramar-o-cancelar-cita.use-case';
import type {
  ActualizacionCita,
  CitaBloqueada,
  CitaCambioRepositoryPort,
} from '../../../domain/ports/out/citas/cita-cambio.repository.port';
import type { CitaRepositoryPort } from '../../../domain/ports/out/citas/cita.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { HorariosRepositoryPort } from '../../../domain/ports/out/horarios/horarios.repository.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';

type CambioPreparado = { actualizacion: ActualizacionCita; cambio: DatosCambioCita };

export class ReprogramarOCancelarCitaService implements ReprogramarOCancelarCitaUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly citas: Pick<CitaRepositoryPort, 'obtenerDetalleAgenda' | 'listarProgramadas'>,
    private readonly historial: CitaCambioRepositoryPort,
    private readonly horarios: Pick<HorariosRepositoryPort, 'obtenerAgenda' | 'listarBloqueos'>,
    private readonly transaccion: TransaccionPort,
    private readonly ahora: () => Date,
  ) {}

  reprogramar(citaId: string, solicitud: SolicitudReprogramacion) {
    return this.cambiar(citaId, solicitud.version, async (cita, clinicaId, usuarioId, tx) => {
      const estado = transicionDeCita('reprogramar', cita.estado);
      const anterior = cita.veterinarioId;
      if (!anterior || !cita.duracionMin) throw new TransicionNoPermitidaError();

      const veterinarioId = solicitud.veterinarioId ?? anterior;
      const inicio = validarInicioCita(solicitud.inicio, cita.zonaHoraria);
      if (inicio < this.ahora()) throw new CitaEnElPasadoError();
      if (inicio.getTime() === cita.inicio.getTime() && anterior === veterinarioId) {
        throw new DatosInvalidosError([
          { campo: 'inicio', problema: 'Seleccione otra hora o cambie el veterinario.' },
        ]);
      }

      const rango = rangoDeCita(inicio, cita.duracionMin);
      const agenda = await this.horarios.obtenerAgenda(clinicaId, veterinarioId, tx);
      const bloqueos = await this.horarios.listarBloqueos(
        clinicaId,
        { veterinarioId, desde: rango.inicio, hasta: rango.fin },
        tx,
      );
      const ocupadas = await this.citas.listarProgramadas(clinicaId, [veterinarioId], rango, tx);
      const veterinario = ValidadorEspacioCita.validar(
        agenda,
        cita.sedeId,
        rango,
        cita.zonaHoraria,
        bloqueos,
        ocupadas.filter((ocupada) => ocupada.citaId !== citaId),
      );

      const ahora = this.ahora();
      if (inicio < ahora) throw new CitaEnElPasadoError();
      return {
        actualizacion: { ...rango, estado, veterinario, usuarioId, ahora },
        cambio: {
          tipo: 'REPROGRAMACION',
          inicioAnterior: cita.inicio,
          inicioNuevo: inicio,
          veterinarioAnteriorId: anterior,
          veterinarioNuevoId: veterinarioId,
          motivo: null,
          observacion: solicitud.observacion?.trim() || null,
        },
      };
    });
  }

  cancelar(citaId: string, solicitud: SolicitudCancelacion) {
    return this.cambiar(citaId, solicitud.version, (cita, _clinicaId, usuarioId) => {
      const estado = transicionDeCita('cancelar', cita.estado);
      const { motivo, observacion } = cancelacionManual(solicitud.motivo, solicitud.observacion);
      return {
        actualizacion: { estado, motivo, usuarioId, ahora: this.ahora() },
        cambio: {
          tipo: 'CANCELACION',
          inicioAnterior: null,
          inicioNuevo: null,
          veterinarioAnteriorId: null,
          veterinarioNuevoId: null,
          motivo,
          observacion,
        },
      };
    });
  }

  async cambios(citaId: string) {
    const clinicaId = this.contexto.clinicaId();
    const { sedes, zonaHoraria } = this.contexto.obtener();
    exigirCitaEnSede(await this.citas.obtenerDetalleAgenda(clinicaId, citaId), sedes);
    const cambios = await this.historial.listarCambios(clinicaId, citaId);
    return {
      items: cambios.map(({ inicioAnterior, inicioNuevo, registradoEn, ...cambio }) => ({
        ...cambio,
        inicioAnterior: inicioAnterior ? fechaConOffset(inicioAnterior, zonaHoraria) : null,
        inicioNuevo: inicioNuevo ? fechaConOffset(inicioNuevo, zonaHoraria) : null,
        registradoEn: fechaConOffset(registradoEn, zonaHoraria),
      })),
    };
  }

  private cambiar(
    citaId: string,
    version: number,
    preparar: (
      cita: CitaBloqueada,
      clinicaId: string,
      usuarioId: string,
      tx: ContextoTransaccion,
    ) => CambioPreparado | Promise<CambioPreparado>,
  ) {
    const clinicaId = this.contexto.clinicaId();
    const { sedes, usuarioId, nombre, zonaHoraria } = this.contexto.obtener();
    if (!usuarioId) throw new NoAutenticadoError();

    return this.transaccion.ejecutar(async (tx) => {
      const cita = exigirCitaEnSede(await this.historial.bloquear(clinicaId, citaId, tx), sedes);
      if (cita.version !== version) throw new VersionEnConflictoError();
      const { actualizacion, cambio } = await preparar(cita, clinicaId, usuarioId, tx);
      await this.historial.actualizar(clinicaId, citaId, version, actualizacion, tx);
      await this.historial.registrar(
        {
          ...cambio,
          clinicaId,
          citaId,
          registradoPor: usuarioId,
          registradoPorNombre: nombre ?? null,
          registradoEn: actualizacion.ahora,
        },
        tx,
      );

      const detalle = exigirCitaEnSede(
        await this.citas.obtenerDetalleAgenda(clinicaId, citaId, tx),
        sedes,
      );
      const veterinario = detalle.veterinarioId
        ? await this.horarios.obtenerAgenda(clinicaId, detalle.veterinarioId, tx)
        : null;
      return proyectarDetalle(detalle, zonaHoraria, veterinario?.activoEnM0 ?? false);
    });
  }
}
