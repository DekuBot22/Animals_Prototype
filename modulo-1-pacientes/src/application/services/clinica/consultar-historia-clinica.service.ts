// Feature M1-013
// Feature M1-014
// Caso de uso «Consultar historia clínica» (US1, FR-001 a FR-004): solo lectura, sin transacción ni
// avisos. La clínica sale del token; una mascota de otra clínica «no existe». La mascota fallecida se
// consulta igual (caso límite). Pide a cada fuente (solo a las del filtro de tipo) sus primeros
// `pagina * tamanoPagina` registros, los une en `HistoriaClinica` y corta la página; la primera
// página nunca recorre más que unos pocos registros por fuente (NFR-001). M1-014: cada atención de la
// página trae sus adendas (una sola lectura por página), debajo de ella; no cambian el total ni los
// filtros (el filtro por tipo es sobre los registros, y las adendas viajan con su atención).
import { ProhibidoError } from '../../../domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../../domain/errors/mascota-no-encontrada.error';
import {
  exigirPaginaRecorrible,
  HistoriaClinica,
  registroDeAtencion,
  registroDeConsentimiento,
  registroDeReceta,
  registroDeVacuna,
  validarFiltroDeHistoria,
  type FuenteOrdenada,
  type PuntoDePeso,
  type RegistroDeHistoria,
  type TipoDeRegistro,
} from '../../../domain/model/clinica/historia-clinica';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import { normalizarPaginacion } from '../../../domain/model/shared/paginacion';
import type {
  AdendaDeHistoriaVista,
  ConsultaDeHistoria,
  ConsultarHistoriaClinicaUseCase,
  HistoriaClinicaVista,
} from '../../../domain/ports/in/clinica/consultar-historia-clinica.use-case';
import type {
  ConsultaDeFuente,
  HistoriaClinicaRepositoryPort,
} from '../../../domain/ports/out/clinica/historia-clinica.repository.port';
import type { AdendaRepositoryPort } from '../../../domain/ports/out/clinica/adenda.repository.port';
import type { MascotaRepositoryPort } from '../../../domain/ports/out/registro/mascota.repository.port';

export class ConsultarHistoriaClinicaService implements ConsultarHistoriaClinicaUseCase {
  constructor(
    private readonly historia: HistoriaClinicaRepositoryPort,
    private readonly mascotas: MascotaRepositoryPort,
    private readonly adendas: AdendaRepositoryPort,
  ) {}

  async consultar(
    actor: UsuarioAutenticado,
    mascotaId: string,
    consulta: ConsultaDeHistoria,
  ): Promise<HistoriaClinicaVista> {
    const clinicaId = this.clinicaDe(actor);
    const filtro = validarFiltroDeHistoria(consulta, actor.zonaHoraria);
    const paginacion = normalizarPaginacion(consulta);
    const limite = exigirPaginaRecorrible(paginacion);

    const mascota = await this.mascotas.buscar(clinicaId, mascotaId);
    if (!mascota) throw new MascotaNoEncontradaError();

    const base: ConsultaDeFuente = {
      clinicaId,
      mascotaId,
      desde: filtro.desde,
      hasta: filtro.hasta,
      limite,
    };
    const pide = (tipo: TipoDeRegistro) => filtro.tipos.includes(tipo);
    const fuente = <T>(
      tipo: TipoDeRegistro,
      leer: () => Promise<{ total: number; filas: T[] }>,
      aRegistro: (fila: T) => RegistroDeHistoria,
    ): Promise<FuenteOrdenada> =>
      pide(tipo)
        ? leer().then((f) => ({ total: f.total, registros: f.filas.map(aRegistro) }))
        : Promise.resolve({ total: 0, registros: [] });

    const [atenciones, vacunas, recetas, consentimientos, curva] = await Promise.all([
      fuente('ATENCION', () => this.historia.atenciones(base), registroDeAtencion),
      fuente('VACUNA', () => this.historia.vacunas(base), registroDeVacuna),
      fuente(
        'RECETA',
        () => this.historia.recetas(base),
        (r) => registroDeReceta(r.receta, r.cantidadDeItems),
      ),
      fuente('CONSENTIMIENTO', () => this.historia.consentimientos(base), registroDeConsentimiento),
      this.historia.curvaDePeso(clinicaId, mascotaId),
    ]);

    const historia = HistoriaClinica.componer(
      [atenciones, vacunas, recetas, consentimientos],
      curva,
      paginacion,
    );
    const zona = actor.zonaHoraria;
    const pagina = historia.pagina(paginacion);
    const adendasPorAtencion = await this.adendasDe(
      clinicaId,
      pagina.items.filter((r) => r.tipo === 'ATENCION').map((r) => r.referenciaId),
      zona,
    );
    return {
      items: pagina.items.map((r) => ({
        tipo: r.tipo,
        fecha: fechaConOffset(r.fecha, zona),
        resumen: r.resumen,
        referenciaId: r.referenciaId,
        atencionId: r.atencionId,
        veterinarioNombre: r.veterinarioNombre,
        detalle: r.detalle,
        ...(r.tipo === 'ATENCION' ? { adendas: adendasPorAtencion.get(r.referenciaId) ?? [] } : {}),
      })),
      pagina: pagina.pagina,
      tamanoPagina: pagina.tamanoPagina,
      total: pagina.total,
      curvaPeso: historia.curvaDePeso.map((p: PuntoDePeso) => ({
        atencionId: p.atencionId,
        fecha: fechaConOffset(p.fecha, zona),
        pesoKg: p.pesoKg,
      })),
    };
  }

  /** Las adendas de las atenciones de la página, agrupadas por atención y en orden de creación. */
  private async adendasDe(
    clinicaId: string,
    atencionIds: string[],
    zona: string,
  ): Promise<Map<string, AdendaDeHistoriaVista[]>> {
    const porAtencion = new Map<string, AdendaDeHistoriaVista[]>();
    for (const a of await this.adendas.listarPorAtenciones(clinicaId, atencionIds)) {
      const lista = porAtencion.get(a.atencionId) ?? [];
      lista.push({
        adendaId: a.id,
        texto: a.texto,
        autorId: a.autorId,
        autorNombre: a.autorNombre,
        creadaEn: fechaConOffset(a.creadaEn, zona),
      });
      porAtencion.set(a.atencionId, lista);
    }
    return porAtencion;
  }

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }
}
