// Feature M2-006
// Feature M2-007
import { SedeNoPermitidaError } from '../../../domain/errors/error-dominio';
import {
  Agenda,
  exigirCitaEnSede,
  proyectarCita,
  proyectarDetalle,
} from '../../../domain/model/citas/agenda';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type {
  ConsultaAgenda,
  ConsultarAgendaUseCase,
} from '../../../domain/ports/in/citas/consultar-agenda.use-case';
import type { CitaRepositoryPort } from '../../../domain/ports/out/citas/cita.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { HorariosRepositoryPort } from '../../../domain/ports/out/horarios/horarios.repository.port';

export class ConsultarAgendaService implements ConsultarAgendaUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly citas: Pick<CitaRepositoryPort, 'listarAgenda' | 'obtenerDetalleAgenda'>,
    private readonly horarios: Pick<
      HorariosRepositoryPort,
      'listarAgendas' | 'listarBloqueos' | 'obtenerAgenda'
    >,
  ) {}

  async listar({ desde, hasta, estado, veterinarioId }: ConsultaAgenda) {
    const clinicaId = this.contexto.clinicaId();
    const { sedeActiva, zonaHoraria } = this.contexto.obtener();
    if (!sedeActiva) throw new SedeNoPermitidaError();

    const { rango } = new Agenda(desde, hasta, zonaHoraria);
    const [citas, agendas, bloqueos] = await Promise.all([
      this.citas.listarAgenda(clinicaId, sedeActiva, rango, { estado, veterinarioId }),
      this.horarios.listarAgendas(clinicaId, sedeActiva, { incluirHistoricas: true }),
      this.horarios.listarBloqueos(clinicaId, {
        veterinarioId,
        desde: rango.inicio,
        hasta: rango.fin,
      }),
    ]);

    const activos = new Map(agendas.map((agenda) => [agenda.veterinarioId, agenda.activoEnM0]));
    const franjas = agendas.flatMap((agenda) => {
      if (veterinarioId && veterinarioId !== agenda.veterinarioId) return [];
      return agenda.franjas
        .filter((franja) => franja.sedeId === sedeActiva)
        .map(({ sedeId: _sedeId, ...franja }) => ({
          ...franja,
          veterinarioId: agenda.veterinarioId,
        }));
    });
    const veterinariosConFranja = new Set(franjas.map((franja) => franja.veterinarioId));
    const veterinarios = agendas
      .filter((agenda) => veterinariosConFranja.has(agenda.veterinarioId))
      .map(({ veterinarioId, nombre, activoEnM0 }) => ({
        veterinarioId,
        nombre,
        activo: activoEnM0,
      }));
    return {
      items: citas.map((cita) =>
        proyectarCita(cita, zonaHoraria, activos.get(cita.veterinarioId ?? '') ?? false),
      ),
      veterinarios,
      franjas,
      bloqueos: bloqueos
        .filter((bloqueo) => veterinariosConFranja.has(bloqueo.veterinarioId))
        .map(({ bloqueoId, veterinarioId, inicio, fin, motivo }) => ({
          bloqueoId,
          veterinarioId,
          inicio: fechaConOffset(inicio, zonaHoraria),
          fin: fechaConOffset(fin, zonaHoraria),
          motivo,
        })),
    };
  }

  async detalle(citaId: string) {
    const clinicaId = this.contexto.clinicaId();
    const { zonaHoraria, sedes } = this.contexto.obtener();
    const cita = exigirCitaEnSede(await this.citas.obtenerDetalleAgenda(clinicaId, citaId), sedes);
    const veterinario = cita.veterinarioId
      ? await this.horarios.obtenerAgenda(clinicaId, cita.veterinarioId)
      : null;
    return proyectarDetalle(cita, zonaHoraria, veterinario?.activoEnM0 ?? false);
  }
}
