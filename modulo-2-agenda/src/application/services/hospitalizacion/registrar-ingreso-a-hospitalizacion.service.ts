// Feature M2-012
import { NoAutenticadoError, SedeNoPermitidaError } from '../../../domain/errors/error-dominio';
import { JaulaNoEncontradaError } from '../../../domain/errors/jaulas.error';
import { MascotaYaHospitalizadaError } from '../../../domain/errors/mascota-ya-hospitalizada.error';
import { MascotaAtendible } from '../../../domain/model/citas/mascota-atendible';
import {
  abrirHospitalizacion,
  exigirJaulaActiva,
  validarDatosIngreso,
  verificarCompatibilidadDeIngreso,
} from '../../../domain/model/hospitalizacion/hospitalizacion';
import { abrirTramo } from '../../../domain/model/hospitalizacion/tramo';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type { RegistrarIngresoAHospitalizacionUseCase } from '../../../domain/ports/in/hospitalizacion/registrar-ingreso-a-hospitalizacion.use-case';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { HospitalizacionRepositoryPort } from '../../../domain/ports/out/hospitalizacion/hospitalizacion.repository.port';
import type { JaulaRepositoryPort } from '../../../domain/ports/out/hospitalizacion/jaula.repository.port';
import type { OcupacionJaulasPort } from '../../../domain/ports/out/hospitalizacion/ocupacion-jaulas.port';
import type { TramoHospitalizacionRepositoryPort } from '../../../domain/ports/out/hospitalizacion/tramo-hospitalizacion.repository.port';
import type { PacientesPort } from '../../../domain/ports/out/pacientes.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';

export class RegistrarIngresoAHospitalizacionService
  implements RegistrarIngresoAHospitalizacionUseCase
{
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly pacientes: Pick<PacientesPort, 'obtenerFicha'>,
    private readonly jaulas: Pick<JaulaRepositoryPort, 'bloquear'>,
    private readonly hospitalizaciones: HospitalizacionRepositoryPort,
    private readonly tramos: TramoHospitalizacionRepositoryPort,
    private readonly ocupacion: OcupacionJaulasPort,
    private readonly transaccion: TransaccionPort,
    private readonly ahora: () => Date,
  ) {}

  async registrar(solicitud: Record<string, unknown>) {
    const ingreso = validarDatosIngreso(solicitud);
    const {
      sedeActiva: sedeId,
      usuarioId: veterinarioId,
      nombre: veterinarioNombre,
      zonaHoraria,
    } = this.contexto.obtener();
    const clinicaId = this.contexto.clinicaId();
    if (!sedeId) throw new SedeNoPermitidaError();
    if (!veterinarioId || veterinarioNombre === undefined) throw new NoAutenticadoError();
    const ficha = await this.pacientes.obtenerFicha(ingreso.mascotaId);
    MascotaAtendible(ficha.mascota);

    return this.transaccion.ejecutar(async (tx) => {
      const { mascotaId, jaulaId, infeccioso } = ingreso;
      const jaula = await this.jaulas.bloquear(clinicaId, jaulaId, tx);
      if (!jaula || jaula.datos.sedeId !== sedeId) throw new JaulaNoEncontradaError();
      jaula.verificarNoArchivada();
      if (await this.hospitalizaciones.existeActiva(clinicaId, mascotaId, tx)) {
        throw new MascotaYaHospitalizadaError();
      }
      exigirJaulaActiva(jaula);
      const ocupadas = await this.ocupacion.listarOcupadas(clinicaId, sedeId, [jaulaId], tx);
      verificarCompatibilidadDeIngreso(
        jaula,
        ocupadas.has(jaulaId),
        ficha.mascota.tamano,
        infeccioso,
      );
      const ingresoEn = this.ahora();
      const hospitalizacion = abrirHospitalizacion(
        { clinicaId, sedeId, veterinarioId, veterinarioNombre },
        ficha,
        ingreso,
        ingresoEn,
      );
      const hospitalizacionId = await this.hospitalizaciones.insertar(hospitalizacion, tx);
      const tramo = abrirTramo(hospitalizacionId, jaula, ingresoEn);
      const tramoId = await this.tramos.insertar(tramo, tx);
      return {
        hospitalizacionId,
        tramoId,
        ingresoEn: fechaConOffset(ingresoEn, zonaHoraria),
        version: hospitalizacion.version,
      };
    });
  }
}
