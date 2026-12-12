// Feature M2-002
// Feature M2-012
import {
  NoAutenticadoError,
  SedeNoPermitidaError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import { SedeNoEncontradaError } from '../../../domain/errors/horarios.error';
import { JaulaNoEncontradaError } from '../../../domain/errors/jaulas.error';
import { HistorialTarifa } from '../../../domain/model/hospitalizacion/historial-tarifa';
import {
  Jaula,
  type AreaJaula,
  type CamposJaula,
  type EstadoJaula,
} from '../../../domain/model/hospitalizacion/jaula';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type {
  GestionarJaulasYTarifasDeEstanciaUseCase,
  JaulaOperativa,
} from '../../../domain/ports/in/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.use-case';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { JaulaRepositoryPort } from '../../../domain/ports/out/hospitalizacion/jaula.repository.port';
import type { JaulaTarifaHistorialRepositoryPort } from '../../../domain/ports/out/hospitalizacion/jaula-tarifa-historial.repository.port';
import type { OcupacionJaulasPort } from '../../../domain/ports/out/hospitalizacion/ocupacion-jaulas.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';

function vistaOperativa(jaula: Jaula, ocupada: boolean): JaulaOperativa {
  const { jaulaId, codigo, area, tamanoMaximo, tarifaNoche, categoriaImpuesto, estado } =
    jaula.datos;
  return { jaulaId, codigo, area, tamanoMaximo, tarifaNoche, categoriaImpuesto, estado, ocupada };
}

export class GestionarJaulasYTarifasDeEstanciaService
  implements GestionarJaulasYTarifasDeEstanciaUseCase
{
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly jaulas: JaulaRepositoryPort,
    private readonly historial: JaulaTarifaHistorialRepositoryPort,
    private readonly ocupacion: OcupacionJaulasPort,
    private readonly transaccion: TransaccionPort,
  ) {}

  async listarAdministrativas(sedeId: string, incluirArchivadas = false) {
    const clinicaId = this.contexto.clinicaId();
    const jaulas = await this.jaulas.listar(clinicaId, { sedeId, incluirArchivadas });
    const ocupadas = await this.ocupadas(clinicaId, sedeId, jaulas);
    return {
      items: jaulas.map((jaula) => ({
        ...vistaOperativa(jaula, ocupadas.has(jaula.datos.jaulaId)),
        version: jaula.datos.version,
      })),
    };
  }

  async crear(sedeId: string, campos: CamposJaula) {
    const clinicaId = this.contexto.clinicaId();
    const usuarioId = this.usuarioId();
    const datos = Jaula.validarCampos(campos);
    if (!(await this.jaulas.sedeActiva(clinicaId, sedeId))) throw new SedeNoEncontradaError();
    const { jaulaId, version } = (await this.jaulas.crear(clinicaId, sedeId, datos, usuarioId))
      .datos;
    return { jaulaId, version };
  }

  async editar(jaulaId: string, version: number, campos: CamposJaula) {
    const clinicaId = this.contexto.clinicaId();
    const usuarioId = this.usuarioId();
    return this.transaccion.ejecutar(async (tx) => {
      const actual = await this.bloquearJaula(clinicaId, jaulaId, tx);
      actual.verificarNoArchivada();
      const ocupadas = await this.ocupacion.listarOcupadas(
        clinicaId,
        actual.datos.sedeId,
        [jaulaId],
        tx,
      );
      const editada = actual.editar(campos, version, ocupadas.has(jaulaId));
      await this.guardar(editada, version, usuarioId, tx);
      const cambio = HistorialTarifa.registrar(actual, editada, usuarioId);
      if (cambio) await this.historial.agregar(cambio, tx);
      return { version: editada.datos.version };
    });
  }

  async cambiarEstado(jaulaId: string, version: number, estado: EstadoJaula) {
    const clinicaId = this.contexto.clinicaId();
    const usuarioId = this.usuarioId();
    return this.transaccion.ejecutar(async (tx) => {
      const actual = await this.bloquearJaula(clinicaId, jaulaId, tx);
      actual.verificarNoArchivada();
      const ocupadas = await this.ocupacion.listarOcupadas(
        clinicaId,
        actual.datos.sedeId,
        [jaulaId],
        tx,
      );
      const cambiada = actual.cambiarEstado(estado, version, ocupadas.has(jaulaId));
      if (cambiada !== actual) await this.guardar(cambiada, version, usuarioId, tx);
      return { version: cambiada.datos.version };
    });
  }

  async listarHistorial(jaulaId: string) {
    const clinicaId = this.contexto.clinicaId();
    const { zonaHoraria } = this.contexto.obtener();
    await this.buscarJaula(clinicaId, jaulaId);
    const entradas = await this.historial.listarHistorial(clinicaId, jaulaId);
    return {
      items: entradas.map((entrada) => ({
        historialId: entrada.historialId,
        tarifaAnterior: entrada.tarifaAnterior,
        tarifaNueva: entrada.tarifaNueva,
        categoriaAnterior: entrada.categoriaAnterior,
        categoriaNueva: entrada.categoriaNueva,
        cambiadoPor: entrada.cambiadoPor,
        cambiadoEn: fechaConOffset(entrada.cambiadoEn, zonaHoraria),
      })),
    };
  }

  async listarOperativas({
    area,
    soloDisponibles,
  }: {
    area?: AreaJaula;
    soloDisponibles?: boolean;
  }) {
    const clinicaId = this.contexto.clinicaId();
    const { sedeActiva } = this.contexto.obtener();
    if (!sedeActiva) throw new SedeNoPermitidaError();
    const jaulas = await this.jaulas.listar(clinicaId, { sedeId: sedeActiva, area });
    const ocupadas = await this.ocupadas(clinicaId, sedeActiva, jaulas);
    const candidatas = soloDisponibles
      ? jaulas.filter(({ datos }) => datos.estado === 'ACTIVA' && !ocupadas.has(datos.jaulaId))
      : jaulas;
    return {
      items: candidatas.map((jaula) => vistaOperativa(jaula, ocupadas.has(jaula.datos.jaulaId))),
    };
  }

  private ocupadas(
    clinicaId: string,
    sedeId: string,
    jaulas: Jaula[],
  ): Promise<ReadonlySet<string>> {
    const ids = jaulas
      .filter(({ datos }) => datos.estado !== 'ARCHIVADA')
      .map(({ datos }) => datos.jaulaId);
    return ids.length
      ? this.ocupacion.listarOcupadas(clinicaId, sedeId, ids)
      : Promise.resolve(new Set());
  }

  private async buscarJaula(clinicaId: string, jaulaId: string): Promise<Jaula> {
    const jaula = await this.jaulas.buscar(clinicaId, jaulaId);
    if (!jaula) throw new JaulaNoEncontradaError();
    return jaula;
  }

  private async bloquearJaula(
    clinicaId: string,
    jaulaId: string,
    tx: ContextoTransaccion,
  ): Promise<Jaula> {
    const jaula = await this.jaulas.bloquear(clinicaId, jaulaId, tx);
    if (!jaula) throw new JaulaNoEncontradaError();
    return jaula;
  }

  private async guardar(
    jaula: Jaula,
    version: number,
    usuarioId: string,
    tx: ContextoTransaccion,
  ): Promise<void> {
    if (!(await this.jaulas.guardar(jaula, version, usuarioId, tx)))
      throw new VersionEnConflictoError();
  }

  private usuarioId(): string {
    const { usuarioId } = this.contexto.obtener();
    if (!usuarioId) throw new NoAutenticadoError();
    return usuarioId;
  }
}
