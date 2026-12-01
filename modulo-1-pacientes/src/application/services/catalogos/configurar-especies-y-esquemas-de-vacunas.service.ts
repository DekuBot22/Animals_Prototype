// Feature M1-001
// Caso de uso «Configurar especies y esquemas de vacunas» (US1 y US2, FR-001 a FR-006). La clínica
// sale siempre del token del actor. Las escrituras van en una transacción; el reemplazo del
// esquema (cabecera + dosis) es atómico (NFR-001). Nada se borra (BR-002).
import {
  DatosInvalidosError,
  ProhibidoError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import { EspecieNoEncontradaError } from '../../../domain/errors/especie-no-encontrada.error';
import { RazaDuplicadaError } from '../../../domain/errors/raza-duplicada.error';
import { RazaNoEncontradaError } from '../../../domain/errors/raza-no-encontrada.error';
import { ESPECIES_POR_DEFECTO, Especie } from '../../../domain/model/catalogos/especie';
import { EsquemaVacunacion } from '../../../domain/model/catalogos/esquema-vacunacion';
import { Raza } from '../../../domain/model/catalogos/raza';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type {
  ActualizarEspecieComando,
  ActualizarRazaComando,
  ConfigurarEspeciesYEsquemasDeVacunasUseCase,
  CrearEspecieComando,
  CrearRazaComando,
  EspecieVista,
  EsquemaVista,
  ListaEspeciesVista,
  RazaVista,
  ReemplazarEsquemaComando,
} from '../../../domain/ports/in/catalogos/configurar-especies-y-esquemas-de-vacunas.use-case';
import type { EspecieRepositoryPort } from '../../../domain/ports/out/catalogos/especie.repository.port';
import type { EsquemaDosisRepositoryPort } from '../../../domain/ports/out/catalogos/esquema-dosis.repository.port';
import type {
  CabeceraEsquemaLeida,
  EsquemaVacunacionRepositoryPort,
} from '../../../domain/ports/out/catalogos/esquema-vacunacion.repository.port';
import type { RazaRepositoryPort } from '../../../domain/ports/out/catalogos/raza.repository.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';

export class ConfigurarEspeciesYEsquemasDeVacunasService
  implements ConfigurarEspeciesYEsquemasDeVacunasUseCase
{
  /** Clínicas cuya siembra ya se aseguró en este proceso (la siembra en sí es idempotente). */
  private readonly sembradas = new Set<string>();

  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly especies: EspecieRepositoryPort,
    private readonly razas: RazaRepositoryPort,
    private readonly esquemas: EsquemaVacunacionRepositoryPort,
    private readonly dosis: EsquemaDosisRepositoryPort,
    private readonly ids: GeneradorIdPort,
  ) {}

  // US1 · Especies y razas ----------------------------------------------------------------------

  async listarEspecies(
    actor: UsuarioAutenticado,
    filtro: { incluirInactivas: boolean },
  ): Promise<ListaEspeciesVista> {
    const clinicaId = await this.clinicaListaDe(actor);
    if (filtro.incluirInactivas && !actor.roles.includes('ADMIN_CLINICA')) {
      throw new ProhibidoError('Solo el administrador de la clínica puede ver las inactivas.');
    }
    const [todasLasEspecies, todasLasRazas] = await Promise.all([
      this.especies.listar(clinicaId),
      this.razas.listar(clinicaId),
    ]);
    // FR-005: a las pantallas de mascotas solo se ofrece lo activo; una especie inactiva oculta todo.
    const items = todasLasEspecies
      .filter((e) => filtro.incluirInactivas || e.activa)
      .map((e) =>
        this.vistaDeEspecie(
          e,
          todasLasRazas.filter(
            (r) => r.especieId === e.id && (filtro.incluirInactivas || r.activa),
          ),
        ),
      );
    return { items };
  }

  async crearEspecie(
    actor: UsuarioAutenticado,
    comando: CrearEspecieComando,
  ): Promise<EspecieVista> {
    const clinicaId = await this.clinicaListaDe(actor);
    const nueva = Especie.crear({
      id: this.ids.nuevoId(),
      clinicaId,
      codigo: comando.codigo,
      nombre: comando.nombre,
    });
    await this.especies.crear(nueva);
    return this.vistaDeEspecieActual(clinicaId, nueva.id);
  }

  async actualizarEspecie(
    actor: UsuarioAutenticado,
    especieId: string,
    comando: ActualizarEspecieComando,
  ): Promise<EspecieVista> {
    const clinicaId = await this.clinicaListaDe(actor);
    await this.transaccion.ejecutar(async (tx) => {
      const actual = await this.especies.buscar(clinicaId, especieId, tx);
      if (!actual) throw new EspecieNoEncontradaError();
      if (actual.version !== comando.version) throw new VersionEnConflictoError();
      const cambiada = actual.conDatos({ nombre: comando.nombre, activa: comando.activa });
      if (!(await this.especies.guardar(cambiada, tx))) throw new VersionEnConflictoError();
    });
    return this.vistaDeEspecieActual(clinicaId, especieId);
  }

  async crearRaza(
    actor: UsuarioAutenticado,
    especieId: string,
    comando: CrearRazaComando,
  ): Promise<RazaVista> {
    const clinicaId = await this.clinicaListaDe(actor);
    const nueva = await this.transaccion.ejecutar(async (tx) => {
      if (!(await this.especies.buscar(clinicaId, especieId, tx))) {
        throw new EspecieNoEncontradaError();
      }
      const raza = Raza.crear({
        id: this.ids.nuevoId(),
        clinicaId,
        especieId,
        nombre: comando.nombre,
      });
      await this.asegurarNombreLibre(raza, null, tx);
      await this.razas.crear(raza, tx);
      return raza;
    });
    return this.vistaDeRazaActual(clinicaId, nueva.id);
  }

  async actualizarRaza(
    actor: UsuarioAutenticado,
    razaId: string,
    comando: ActualizarRazaComando,
  ): Promise<RazaVista> {
    const clinicaId = await this.clinicaListaDe(actor);
    await this.transaccion.ejecutar(async (tx) => {
      const actual = await this.razas.buscar(clinicaId, razaId, tx);
      if (!actual) throw new RazaNoEncontradaError();
      if (actual.version !== comando.version) throw new VersionEnConflictoError();
      const cambiada = actual.conDatos({ nombre: comando.nombre, activa: comando.activa });
      await this.asegurarNombreLibre(cambiada, razaId, tx);
      if (!(await this.razas.guardar(cambiada, tx))) throw new VersionEnConflictoError();
    });
    return this.vistaDeRazaActual(clinicaId, razaId);
  }

  // US2 · Esquema de vacunación -----------------------------------------------------------------

  async obtenerEsquema(actor: UsuarioAutenticado, especieId: string): Promise<EsquemaVista> {
    const clinicaId = await this.clinicaListaDe(actor);
    if (!(await this.especies.buscar(clinicaId, especieId))) throw new EspecieNoEncontradaError();
    return this.vistaDeEsquemaActual(clinicaId, especieId, actor.zonaHoraria);
  }

  async reemplazarEsquema(
    actor: UsuarioAutenticado,
    especieId: string,
    comando: ReemplazarEsquemaComando,
  ): Promise<EsquemaVista> {
    const clinicaId = await this.clinicaListaDe(actor);
    // Todo ocurre en una sola transacción: o queda el esquema nuevo completo o sigue el anterior.
    await this.transaccion.ejecutar(async (tx) => {
      if (!(await this.especies.buscar(clinicaId, especieId, tx))) {
        throw new EspecieNoEncontradaError();
      }
      const cabecera = await this.esquemas.buscarPorEspecie(clinicaId, especieId, tx);
      if (!cabecera) {
        // Sin esquema guardado no hay versión que comparar (se acepta omitida o en 0).
        if (comando.version !== undefined && comando.version !== 0) {
          throw new VersionEnConflictoError();
        }
        const nuevo = EsquemaVacunacion.crear(
          {
            id: this.ids.nuevoId(),
            clinicaId,
            especieId,
            nombre: comando.nombre,
            dosis: comando.dosis,
          },
          () => this.ids.nuevoId(),
        );
        await this.esquemas.crear(nuevo.cabecera, actor.usuarioId, tx);
        await this.dosis.guardar(clinicaId, nuevo.id, nuevo.dosis, tx);
        return;
      }
      if (comando.version === undefined) {
        throw new DatosInvalidosError([
          { campo: 'version', problema: 'La versión es obligatoria si el esquema ya existe' },
        ]);
      }
      if (comando.version !== cabecera.version) throw new VersionEnConflictoError();
      const actual = await this.cargarEsquema(cabecera, tx);
      const nuevo = actual.reemplazarCon({ nombre: comando.nombre, dosis: comando.dosis }, () =>
        this.ids.nuevoId(),
      );
      if (!(await this.esquemas.guardar(nuevo.cabecera, actor.usuarioId, tx))) {
        throw new VersionEnConflictoError();
      }
      await this.dosis.guardar(clinicaId, nuevo.id, nuevo.dosis, tx);
    });
    return this.vistaDeEsquemaActual(clinicaId, especieId, actor.zonaHoraria);
  }

  // Apoyo ---------------------------------------------------------------------------------------

  /** La clínica es la del token; además asegura la siembra (FR-001) en el primer acceso. */
  private async clinicaListaDe(actor: UsuarioAutenticado): Promise<string> {
    if (!actor.clinicaId) throw new ProhibidoError();
    if (!this.sembradas.has(actor.clinicaId)) {
      await this.especies.sembrar(
        ESPECIES_POR_DEFECTO.map((e) =>
          Especie.crear({
            id: this.ids.nuevoId(),
            clinicaId: actor.clinicaId as string,
            codigo: e.codigo,
            nombre: e.nombre,
          }),
        ),
      );
      this.sembradas.add(actor.clinicaId);
    }
    return actor.clinicaId;
  }

  /** Los nombres de raza se comparan sin distinguir mayúsculas, también contra las inactivas. */
  private async asegurarNombreLibre(
    raza: Raza,
    exceptoRazaId: string | null,
    tx: ContextoTransaccion,
  ): Promise<void> {
    if (
      await this.razas.existeNombre(raza.clinicaId, raza.especieId, raza.nombre, exceptoRazaId, tx)
    ) {
      throw new RazaDuplicadaError();
    }
  }

  private async cargarEsquema(
    cabecera: CabeceraEsquemaLeida,
    tx?: ContextoTransaccion,
  ): Promise<EsquemaVacunacion> {
    const dosis = await this.dosis.listar(cabecera.clinicaId, cabecera.id, tx);
    return new EsquemaVacunacion(cabecera, dosis);
  }

  private async vistaDeEspecieActual(clinicaId: string, especieId: string): Promise<EspecieVista> {
    const especie = await this.especies.buscar(clinicaId, especieId);
    if (!especie) throw new EspecieNoEncontradaError();
    const razas = (await this.razas.listar(clinicaId)).filter((r) => r.especieId === especieId);
    return this.vistaDeEspecie(especie, razas);
  }

  private async vistaDeRazaActual(clinicaId: string, razaId: string): Promise<RazaVista> {
    const raza = await this.razas.buscar(clinicaId, razaId);
    if (!raza) throw new RazaNoEncontradaError();
    return this.vistaDeRaza(raza);
  }

  private async vistaDeEsquemaActual(
    clinicaId: string,
    especieId: string,
    zonaHoraria: string,
  ): Promise<EsquemaVista> {
    const cabecera = await this.esquemas.buscarPorEspecie(clinicaId, especieId);
    if (!cabecera) {
      return { especieId, nombre: null, version: 0, actualizadoEn: null, dosis: [] };
    }
    const esquema = await this.cargarEsquema(cabecera);
    return {
      especieId,
      nombre: esquema.nombre,
      version: esquema.version,
      actualizadoEn: fechaConOffset(cabecera.actualizadoEn, zonaHoraria),
      dosis: esquema.dosis.map((d) => ({
        dosisCodigo: d.dosisCodigo,
        nombre: d.nombre,
        orden: d.orden,
        edadMinimaSemanas: d.edadMinimaSemanas,
        intervaloDias: d.intervaloDias,
        activa: d.activa,
      })),
    };
  }

  private vistaDeEspecie(especie: Especie, razas: Raza[]): EspecieVista {
    return {
      especieId: especie.id,
      codigo: especie.codigo,
      nombre: especie.nombre,
      activa: especie.activa,
      version: especie.version,
      razas: razas.map((r) => this.vistaDeRaza(r)),
    };
  }

  private vistaDeRaza(raza: Raza): RazaVista {
    return { razaId: raza.id, nombre: raza.nombre, activa: raza.activa, version: raza.version };
  }
}
