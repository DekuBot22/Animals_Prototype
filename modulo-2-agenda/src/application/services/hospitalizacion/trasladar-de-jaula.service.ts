// Feature M2-014
import {
  DatosInvalidosError,
  NoAutenticadoError,
  SedeNoPermitidaError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import { HospitalizacionNoEncontradaError } from '../../../domain/errors/hospitalizacion-no-encontrada.error';
import { JaulaNoEncontradaError } from '../../../domain/errors/jaulas.error';
import {
  exigirJaulaActiva,
  verificarCompatibilidadDeIngreso,
} from '../../../domain/model/hospitalizacion/hospitalizacion';
import { abrirTramo } from '../../../domain/model/hospitalizacion/tramo';
import {
  exigirAvanceDelTramo,
  exigirEstanciaTrasladable,
  exigirOtraJaula,
  infecciosoDelTraslado,
  validarTraslado,
} from '../../../domain/model/hospitalizacion/traslado';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import type { TrasladarDeJaulaUseCase } from '../../../domain/ports/in/hospitalizacion/trasladar-de-jaula.use-case';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { JaulaRepositoryPort } from '../../../domain/ports/out/hospitalizacion/jaula.repository.port';
import type { OcupacionJaulasPort } from '../../../domain/ports/out/hospitalizacion/ocupacion-jaulas.port';
import type { TramoHospitalizacionRepositoryPort } from '../../../domain/ports/out/hospitalizacion/tramo-hospitalizacion.repository.port';
import type { TrasladoRepositoryPort } from '../../../domain/ports/out/hospitalizacion/traslado.repository.port';
import type { PacientesPort } from '../../../domain/ports/out/pacientes.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';

export class TrasladarDeJaulaService implements TrasladarDeJaulaUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly pacientes: Pick<PacientesPort, 'obtenerFicha'>,
    private readonly jaulas: Pick<JaulaRepositoryPort, 'bloquear'>,
    private readonly traslados: TrasladoRepositoryPort,
    private readonly tramos: TramoHospitalizacionRepositoryPort,
    private readonly ocupacion: OcupacionJaulasPort,
    private readonly transaccion: TransaccionPort,
    private readonly ahora: () => Date,
  ) {}

  async trasladar(hospitalizacionId: string, solicitud: Record<string, unknown>) {
    const traslado = validarTraslado(solicitud);
    if (!PATRON_UUID.test(hospitalizacionId)) {
      throw new DatosInvalidosError([
        { campo: 'hospitalizacionId', problema: 'Indique un identificador válido.' },
      ]);
    }
    hospitalizacionId = hospitalizacionId.toLowerCase();
    const { sedeActiva: sedeId, usuarioId, zonaHoraria } = this.contexto.obtener();
    if (!sedeId) throw new SedeNoPermitidaError();
    if (!usuarioId) throw new NoAutenticadoError();
    const clinicaId = this.contexto.clinicaId();
    const estancia = { clinicaId, sedeId, hospitalizacionId };
    const previa = await this.traslados.buscarEstancia(estancia);
    if (!previa) throw new HospitalizacionNoEncontradaError();
    exigirEstanciaTrasladable(previa, traslado.version);
    const { mascota } = await this.pacientes.obtenerFicha(previa.mascotaId);

    return this.transaccion.ejecutar(async (tx) => {
      const estado = await this.traslados.bloquear(estancia, tx);
      if (!estado) throw new HospitalizacionNoEncontradaError();
      exigirEstanciaTrasladable(estado, traslado.version);
      const abierto = await this.traslados.leerTramoAbierto(estancia, tx);
      if (!abierto) throw new VersionEnConflictoError();
      const infeccioso = infecciosoDelTraslado(estado.infeccioso, traslado.infeccioso);

      const { jaulaId } = traslado;
      exigirOtraJaula(abierto.jaulaId, jaulaId);
      const jaula = await this.jaulas.bloquear(clinicaId, jaulaId, tx);
      if (!jaula || jaula.datos.sedeId !== sedeId) throw new JaulaNoEncontradaError();
      jaula.verificarNoArchivada();
      exigirJaulaActiva(jaula);

      const ocupadas = await this.ocupacion.listarOcupadas(clinicaId, sedeId, [jaulaId], tx);
      verificarCompatibilidadDeIngreso(jaula, ocupadas.has(jaulaId), mascota.tamano, infeccioso);

      const ahora = this.ahora();
      exigirAvanceDelTramo(abierto.desde, ahora);
      await this.traslados.cerrarTramo(clinicaId, abierto.id, ahora, tx);
      const tramoId = await this.tramos.insertar(
        { ...abrirTramo(hospitalizacionId, jaula, ahora), motivoTraslado: traslado.motivo },
        tx,
      );
      const version = await this.traslados.actualizarEstancia(
        estancia,
        { infeccioso, ahora, usuarioId },
        tx,
      );
      return { tramoId, desde: fechaConOffset(ahora, zonaHoraria), version };
    });
  }
}
