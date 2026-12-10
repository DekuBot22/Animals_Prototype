// Feature M2-001
// Feature M2-005
import {
  DependenciaNoDisponibleError,
  NoAutenticadoError,
  SedeNoPermitidaError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import {
  BloqueoNoEncontradoError,
  CitasEnBloqueoError,
  SedeNoEncontradaError,
  VeterinarioNoEncontradoError,
} from '../../../domain/errors/horarios.error';
import {
  AgendaVeterinario,
  horarioCubre,
  type AgendaGuardada,
} from '../../../domain/model/horarios/agenda-veterinario';
import { Bloqueo, type DatosBloqueo } from '../../../domain/model/horarios/bloqueo';
import {
  citaSeCruzaConRango,
  esCitaActiva,
  resumirCita,
} from '../../../domain/model/horarios/cita-en-agenda';
import type { DatosFranja } from '../../../domain/model/horarios/franja';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type { GestionarHorariosDeVeterinariosUseCase } from '../../../domain/ports/in/horarios/gestionar-horarios-de-veterinarios.use-case';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { CitasEnRangoPort } from '../../../domain/ports/out/horarios/citas-en-rango.port';
import type {
  FiltroBloqueos,
  HorariosRepositoryPort,
} from '../../../domain/ports/out/horarios/horarios.repository.port';
import type { PlataformaPort } from '../../../domain/ports/out/plataforma.port';

export class GestionarHorariosDeVeterinariosService
  implements GestionarHorariosDeVeterinariosUseCase
{
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly horarios: HorariosRepositoryPort,
    private readonly plataforma: PlataformaPort,
    private readonly citas: CitasEnRangoPort,
    private readonly ahora: () => Date,
  ) {}

  async listarAdministracion() {
    const clinicaId = this.contexto.clinicaId();
    const zona = this.contexto.obtener().zonaHoraria;
    const instante = this.ahora();
    const datosM0 = await Promise.all([
      this.plataforma.veterinariosActivos(),
      this.plataforma.sedes(),
    ]).catch((error: unknown) => {
      if (
        !(error instanceof DependenciaNoDisponibleError) ||
        error.codigo !== 'PLATAFORMA_NO_DISPONIBLE'
      )
        throw error;
      return null;
    });
    if (datosM0) await this.horarios.sincronizarVeterinarios(clinicaId, datosM0[0], instante);

    const [agendas, copia] = await Promise.all([
      this.horarios.listarAgendas(clinicaId),
      datosM0 ? null : this.horarios.leerClinicaSedes(clinicaId),
    ]);
    const sedes = datosM0?.[1] ?? copia?.sedes ?? [];
    const ultimo = datosM0 ? instante : ultimaSincronizacion(agendas);
    return {
      origen: datosM0 ? ('PLATAFORMA' as const) : ('COPIA_LOCAL' as const),
      sincronizadoEn: ultimo ? fechaConOffset(ultimo, zona) : null,
      sedes: sedes.map(({ sedeId, nombre, activa }) => ({ sedeId, nombre, activa })),
      items: agendas
        .filter((agenda) => agenda.activoEnM0 || agenda.franjas.length > 0)
        .map(({ sincronizadoEn: _sincronizadoEn, ...agenda }) => agenda),
    };
  }

  async reemplazarFranjas(veterinarioId: string, franjas: DatosFranja[], version?: number) {
    const clinicaId = this.contexto.clinicaId();
    const zona = this.contexto.obtener().zonaHoraria;
    const instante = this.ahora();
    const [activos, sedes] = await Promise.all([
      this.plataforma.veterinariosActivos(),
      this.plataforma.sedes(),
    ]);
    const veterinario = activos.find((usuario) => usuario.veterinarioId === veterinarioId);
    if (franjas.length > 0) {
      if (!veterinario) throw new VeterinarioNoEncontradoError();
      const asignadas = new Set(veterinario.sedes);
      const permitidas = new Set(
        sedes
          .filter((sede) => sede.activa && asignadas.has(sede.sedeId))
          .map((sede) => sede.sedeId),
      );
      if (franjas.some((franja) => !permitidas.has(franja.sedeId)))
        throw new SedeNoEncontradaError();
    }

    const nuevas = AgendaVeterinario.reemplazarFranjas(franjas);
    const actual = await this.horarios.obtenerAgenda(clinicaId, veterinarioId);
    if (!veterinario && !actual) throw new VeterinarioNoEncontradoError();
    const versionActual = actual?.version ?? 0;
    if (version !== undefined ? version !== versionActual : (actual?.franjas.length ?? 0) > 0) {
      throw new VersionEnConflictoError();
    }

    const citas = await this.citas.listar({ clinicaId, veterinarioId, desde: instante });
    const citasFueraDeHorario = citas
      .filter(
        (cita) =>
          cita.tipo === 'PROGRAMADA' &&
          cita.estado === 'PROGRAMADA' &&
          !horarioCubre(nuevas, cita.sedeId, cita, zona),
      )
      .map((cita) => resumirCita(cita, zona));
    return {
      version: veterinario
        ? await this.horarios.reemplazarFranjas(
            clinicaId,
            veterinario,
            nuevas,
            versionActual,
            instante,
          )
        : await this.horarios.quitarFranjas(clinicaId, veterinarioId, versionActual),
      citasFueraDeHorario,
    };
  }

  async listarSedeActiva() {
    const clinicaId = this.contexto.clinicaId();
    const { sedeActiva } = this.contexto.obtener();
    if (!sedeActiva) throw new SedeNoPermitidaError();
    const agendas = await this.horarios.listarAgendas(clinicaId, sedeActiva);
    return { items: agendas.map(({ veterinarioId, nombre }) => ({ veterinarioId, nombre })) };
  }

  async listarBloqueos(filtro: FiltroBloqueos) {
    const clinicaId = this.contexto.clinicaId();
    const { zonaHoraria } = this.contexto.obtener();
    const bloqueos = await this.horarios.listarBloqueos(clinicaId, filtro);
    return {
      items: bloqueos.map(({ inicio, fin, creadoEn, ...bloqueo }) => ({
        ...bloqueo,
        inicio: fechaConOffset(inicio, zonaHoraria),
        fin: fechaConOffset(fin, zonaHoraria),
        creadoEn: fechaConOffset(creadoEn, zonaHoraria),
      })),
    };
  }

  async registrarBloqueo(datos: DatosBloqueo) {
    const clinicaId = this.contexto.clinicaId();
    const { usuarioId, zonaHoraria } = this.contexto.obtener();
    if (!usuarioId) throw new NoAutenticadoError();
    const { datos: bloqueo } = new Bloqueo(datos);
    const agenda = await this.horarios.obtenerAgenda(clinicaId, bloqueo.veterinarioId);
    if (!agenda?.activoEnM0 || !agenda.franjas.length) throw new VeterinarioNoEncontradoError();

    const citas = await this.citas.listar({
      clinicaId,
      veterinarioId: bloqueo.veterinarioId,
      desde: bloqueo.inicio,
      hasta: bloqueo.fin,
    });
    const activas = citas.filter(
      (cita) => esCitaActiva(cita) && citaSeCruzaConRango(cita, bloqueo),
    );
    if (activas.length)
      throw new CitasEnBloqueoError(activas.map((cita) => resumirCita(cita, zonaHoraria)));

    return { bloqueoId: await this.horarios.agregarBloqueo(clinicaId, usuarioId, bloqueo) };
  }

  async eliminarBloqueo(bloqueoId: string) {
    if (!(await this.horarios.eliminarBloqueo(this.contexto.clinicaId(), bloqueoId))) {
      throw new BloqueoNoEncontradoError();
    }
  }

  async sincronizarPlataforma() {
    const clinicaId = this.contexto.clinicaId();
    const instante = this.ahora();
    const [clinica, sedes] = await Promise.all([
      this.plataforma.clinica(clinicaId),
      this.plataforma.sedes(),
    ]);
    const datos = { clinica, sedes };
    await this.horarios.sincronizarClinicaSedes(clinicaId, datos, instante);
    return datos;
  }
}

function ultimaSincronizacion(agendas: AgendaGuardada[]): Date | null {
  return agendas.reduce<Date | null>(
    (ultima, agenda) =>
      !ultima || agenda.sincronizadoEn > ultima ? agenda.sincronizadoEn : ultima,
    null,
  );
}
