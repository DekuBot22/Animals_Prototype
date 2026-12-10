// Feature M2-005
// Feature M2-007
// Feature M2-006
import { CitaNoEncontradaError } from '../../../domain/errors/cita-no-encontrada.error';
import { exigirCitaEnSede } from '../../../domain/model/citas/agenda';
import { CitaEnElPasadoError, ServicioNoAgendableError } from '../../../domain/errors/citas.error';
import { NoAutenticadoError, SedeNoPermitidaError } from '../../../domain/errors/error-dominio';
import { VeterinarioNoEncontradoError } from '../../../domain/errors/horarios.error';
import { calcularEnZona } from '../../../domain/model/citas/calcular-en-zona';
import {
  CalculadoraDisponibilidad,
  rangoDelDia,
} from '../../../domain/model/citas/calculadora-disponibilidad';
import { citaProgramada, citaUrgente, rangoDeCita } from '../../../domain/model/citas/cita';
import { MascotaAtendible } from '../../../domain/model/citas/mascota-atendible';
import {
  agendaEnSede,
  ValidadorEspacioCita,
} from '../../../domain/model/citas/validador-espacio-cita';
import { validarInicioCita } from '../../../domain/model/citas/inicio-cita';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type {
  AgendarCitaUseCase,
  ConsultaDisponibilidad,
  SolicitudCita,
  SolicitudUrgencia,
} from '../../../domain/ports/in/citas/agendar-cita.use-case';
import type { CitaRepositoryPort } from '../../../domain/ports/out/citas/cita.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { HorariosRepositoryPort } from '../../../domain/ports/out/horarios/horarios.repository.port';
import type { PacientesPort } from '../../../domain/ports/out/pacientes.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';

export class AgendarCitaService implements AgendarCitaUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly pacientes: Pick<PacientesPort, 'obtenerFicha' | 'obtenerServicio'>,
    private readonly horarios: Pick<
      HorariosRepositoryPort,
      'listarAgendas' | 'obtenerAgenda' | 'listarBloqueos'
    >,
    private readonly citas: Pick<
      CitaRepositoryPort,
      'listarProgramadas' | 'insertar' | 'obtenerDetalleAgenda'
    >,
    private readonly transaccion: TransaccionPort,
    private readonly ahora: () => Date,
  ) {}

  async disponibilidad({ servicioId, fecha, veterinarioId, citaId }: ConsultaDisponibilidad) {
    const { clinicaId, sedeId, zonaHoraria } = this.contextoDeSede();
    const dia = calcularEnZona('fecha', () => rangoDelDia(fecha, zonaHoraria));
    const [{ duracionMin, zonaDeHorario }, agendas] = await Promise.all([
      this.datosDeDisponibilidad(clinicaId, sedeId, servicioId, zonaHoraria, citaId),
      this.horarios.listarAgendas(clinicaId, sedeId),
    ]);
    const seleccionadas = agendas.filter(
      (agenda) => !veterinarioId || agenda.veterinarioId === veterinarioId,
    );
    const ahora = this.ahora();
    if (!seleccionadas.length || ahora >= dia.fin) return { duracionMin, espacios: [] };
    const [bloqueos, citas] = await Promise.all([
      this.horarios.listarBloqueos(clinicaId, { veterinarioId, desde: dia.inicio, hasta: dia.fin }),
      this.citas.listarProgramadas(
        clinicaId,
        seleccionadas.map((agenda) => agenda.veterinarioId),
        dia,
      ),
    ]);
    const datos = seleccionadas.map((agenda) => ({
      agenda,
      bloqueos: bloqueos.filter((bloqueo) => bloqueo.veterinarioId === agenda.veterinarioId),
      citas: citas.filter(
        (cita) => cita.veterinarioId === agenda.veterinarioId && cita.citaId !== citaId,
      ),
    }));
    const espacios = CalculadoraDisponibilidad.calcular(
      datos,
      sedeId,
      dia,
      zonaDeHorario,
      duracionMin,
      ahora,
    );
    return {
      duracionMin,
      espacios: espacios.map(({ inicio, fin, ...espacio }) => ({
        ...espacio,
        inicio: fechaConOffset(inicio, zonaHoraria),
        fin: fechaConOffset(fin, zonaHoraria),
      })),
    };
  }

  async agendar({
    mascotaId,
    servicioId,
    veterinarioId,
    inicio: textoInicio,
    motivo,
    notas,
  }: SolicitudCita) {
    const contexto = this.contextoDeSede();
    const { clinicaId, sedeId, zonaHoraria } = contexto;
    const inicio = validarInicioCita(textoInicio, zonaHoraria);
    if (inicio < this.ahora()) throw new CitaEnElPasadoError();
    const ficha = await this.fichaAtendible(mascotaId);
    const servicio = await this.servicioAgendable(servicioId);
    const rango = rangoDeCita(inicio, servicio.duracionMin);

    return this.transaccion.ejecutar(async (tx) => {
      const agenda = await this.horarios.obtenerAgenda(clinicaId, veterinarioId, tx);
      const bloqueos = await this.horarios.listarBloqueos(
        clinicaId,
        { veterinarioId, desde: rango.inicio, hasta: rango.fin },
        tx,
      );
      const ocupadas = await this.citas.listarProgramadas(clinicaId, [veterinarioId], rango, tx);
      const veterinario = ValidadorEspacioCita.validar(
        agenda,
        sedeId,
        rango,
        zonaHoraria,
        bloqueos,
        ocupadas,
      );
      const agendadaEn = this.ahora();
      if (inicio < agendadaEn) throw new CitaEnElPasadoError();
      const cita = citaProgramada(
        { ...contexto, agendadaEn, ficha, motivo, notas },
        inicio,
        veterinario,
        servicio,
      );
      const citaId = await this.citas.insertar(cita, tx);
      return {
        citaId,
        estado: 'PROGRAMADA' as const,
        inicio: fechaConOffset(cita.inicio, zonaHoraria),
        fin: fechaConOffset(cita.fin, zonaHoraria),
        version: 1,
      };
    });
  }

  async urgencia({ mascotaId, motivo, veterinarioId }: SolicitudUrgencia) {
    const contexto = this.contextoDeSede();
    const ficha = await this.fichaAtendible(mascotaId);
    return this.transaccion.ejecutar(async (tx) => {
      const veterinario = veterinarioId
        ? await this.horarios.obtenerAgenda(contexto.clinicaId, veterinarioId, tx)
        : null;
      if (veterinarioId && !agendaEnSede(veterinario, contexto.sedeId))
        throw new VeterinarioNoEncontradoError();
      const cita = citaUrgente(
        { ...contexto, ficha, motivo, agendadaEn: this.ahora() },
        veterinario,
      );
      const citaId = await this.citas.insertar(cita, tx);
      return { citaId, tipo: 'URGENCIA' as const, estado: 'EN_SALA' as const, version: 1 };
    });
  }

  private async datosDeDisponibilidad(
    clinicaId: string,
    sedeId: string,
    servicioId: string,
    zonaHoraria: string,
    citaId?: string,
  ) {
    if (!citaId) {
      const { duracionMin } = await this.servicioAgendable(servicioId);
      return { duracionMin, zonaDeHorario: zonaHoraria };
    }
    const cita = exigirCitaEnSede(await this.citas.obtenerDetalleAgenda(clinicaId, citaId), [
      sedeId,
    ]);
    if (cita.estado !== 'PROGRAMADA' || cita.servicioId !== servicioId) {
      throw new CitaNoEncontradaError();
    }
    return {
      duracionMin: (cita.fin.getTime() - cita.inicio.getTime()) / 60_000,
      zonaDeHorario: cita.zonaHoraria ?? zonaHoraria,
    };
  }

  private contextoDeSede() {
    const clinicaId = this.contexto.clinicaId();
    const { sedeActiva, usuarioId, zonaHoraria } = this.contexto.obtener();
    if (!sedeActiva) throw new SedeNoPermitidaError();
    if (!usuarioId) throw new NoAutenticadoError();
    return { clinicaId, sedeId: sedeActiva, usuarioId, zonaHoraria };
  }

  private async fichaAtendible(mascotaId: string) {
    const ficha = await this.pacientes.obtenerFicha(mascotaId);
    MascotaAtendible(ficha.mascota);
    return ficha;
  }

  private async servicioAgendable(servicioId: string) {
    const servicio = await this.pacientes.obtenerServicio(servicioId);
    if (!servicio.agendable) throw new ServicioNoAgendableError();
    return { ...servicio, servicioId };
  }
}
