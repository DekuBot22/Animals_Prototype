// Feature M4-006
// Caso de uso del servicio S-M4-01 «Consultar productos y existencias» (US1, FR-001 a FR-004, BR-001).
// Solo lectura: ningún método escribe. La clínica sale del token y la sede debe ser una de las del
// actor. «Vencido» se decide con el día de hoy en la zona de la clínica, tomado del puerto de reloj.
// Solo se ofrecen productos activos: un archivado responde como si no existiera.
import { ProductoNoEncontradoError } from '../../../domain/errors/producto-no-encontrado.error';
import {
  DatosInvalidosError,
  ProhibidoError,
  SedeNoPermitidaError,
  type DetalleError,
} from '../../../domain/errors/error-dominio';
import { CATEGORIAS, type Categoria, type Producto } from '../../../domain/model/catalogo/producto';
import {
  consolidarProductoConExistencia,
  tieneExistencia,
  type ProductoConExistencia,
} from '../../../domain/model/inventario/producto-con-existencia';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaLocal } from '../../../domain/model/shared/fechas';
import {
  calcularDesplazamiento,
  crearPagina,
  normalizarPaginacion,
  TAMANO_PAGINA_MAXIMO,
  type Pagina,
  type ParametrosPaginacion,
} from '../../../domain/model/shared/paginacion';
import type {
  ConsultaDeProductosYExistencias,
  ConsultarProductosYExistenciasUseCase,
  ProductoConExistenciaVista,
} from '../../../domain/ports/in/inventario/consultar-productos-y-existencias.use-case';
import type {
  FiltroDeProductos,
  ProductoRepositoryPort,
} from '../../../domain/ports/out/catalogo/producto.repository.port';
import type { LotesDeSedeRepositoryPort } from '../../../domain/ports/out/inventario/lotes-de-sede.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';

const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ConsultarProductosYExistenciasService
  implements ConsultarProductosYExistenciasUseCase
{
  constructor(
    private readonly productos: ProductoRepositoryPort,
    private readonly lotesDeSede: LotesDeSedeRepositoryPort,
    private readonly reloj: RelojPort,
  ) {}

  async consultar(
    actor: UsuarioAutenticado,
    sedeId: string,
    consulta: ConsultaDeProductosYExistencias,
  ): Promise<Pagina<ProductoConExistenciaVista>> {
    const clinicaId = this.clinicaDe(actor);
    this.sedeDe(actor, sedeId);
    const { filtro, soloConExistencia, paginacion } = this.parametrosDe(consulta);
    const hoy = fechaLocal(this.reloj.ahora(), actor.zonaHoraria);

    if (!soloConExistencia) {
      const pagina = await this.productos.listar(clinicaId, filtro, paginacion);
      const vistas = await this.conExistencia(clinicaId, sedeId, pagina.items, hoy);
      return { ...pagina, items: vistas.map(vista) };
    }
    // «Solo con existencia» depende de los lotes vigentes de hoy: se calcula sobre todo lo que cumple
    // el filtro y después se pagina.
    const todos = await this.todosLosActivos(clinicaId, filtro);
    const conExistencia = (await this.conExistencia(clinicaId, sedeId, todos, hoy)).filter(
      tieneExistencia,
    );
    const desde = calcularDesplazamiento(paginacion);
    return crearPagina(
      conExistencia.slice(desde, desde + paginacion.tamanoPagina).map(vista),
      conExistencia.length,
      paginacion,
    );
  }

  async detalle(
    actor: UsuarioAutenticado,
    sedeId: string,
    productoId: string,
  ): Promise<ProductoConExistenciaVista> {
    const clinicaId = this.clinicaDe(actor);
    this.sedeDe(actor, sedeId);
    // Un identificador que no es un uuid no puede ser el de ningún producto.
    if (!PATRON_UUID.test(productoId)) throw new ProductoNoEncontradoError();
    const producto = await this.productos.buscar(clinicaId, productoId);
    if (!producto || !producto.activo) throw new ProductoNoEncontradoError();
    const hoy = fechaLocal(this.reloj.ahora(), actor.zonaHoraria);
    const [unico] = await this.conExistencia(clinicaId, sedeId, [producto], hoy);
    return vista(unico);
  }

  private async conExistencia(
    clinicaId: string,
    sedeId: string,
    productos: readonly Producto[],
    hoy: string,
  ): Promise<ProductoConExistencia[]> {
    if (productos.length === 0) return [];
    const lotes = await this.lotesDeSede.listarDe(
      clinicaId,
      sedeId,
      productos.map((p) => p.id),
    );
    return productos.map((p) => consolidarProductoConExistencia(p, lotes.get(p.id) ?? [], hoy));
  }

  private async todosLosActivos(clinicaId: string, filtro: FiltroDeProductos): Promise<Producto[]> {
    const todos: Producto[] = [];
    for (let pagina = 1; ; pagina += 1) {
      const lectura = await this.productos.listar(clinicaId, filtro, {
        pagina,
        tamanoPagina: TAMANO_PAGINA_MAXIMO,
      });
      todos.push(...lectura.items);
      if (lectura.items.length === 0 || todos.length >= lectura.total) return todos;
    }
  }

  /** Valida todos los parámetros juntos: `DATOS_INVALIDOS` con el detalle de cada campo. */
  private parametrosDe(consulta: ConsultaDeProductosYExistencias): {
    filtro: FiltroDeProductos;
    soloConExistencia: boolean;
    paginacion: ParametrosPaginacion;
  } {
    const problemas: DetalleError[] = [];
    let q: string | undefined;
    if (consulta.q !== undefined && consulta.q !== null) {
      if (typeof consulta.q !== 'string' || consulta.q.length > 100) {
        problemas.push({ campo: 'q', problema: 'Debe ser un texto de hasta 100 caracteres' });
      } else if (consulta.q.trim() !== '') q = consulta.q.trim();
    }
    let categoria: Categoria | undefined;
    const c = consulta.categoria;
    if (c !== undefined && c !== null && c !== '') {
      if (typeof c === 'string' && (CATEGORIAS as readonly string[]).includes(c)) {
        categoria = c as Categoria;
      } else {
        problemas.push({
          campo: 'categoria',
          problema: `Debe ser uno de: ${CATEGORIAS.join(', ')}`,
        });
      }
    }
    let soloConExistencia = false;
    const s = consulta.soloConExistencia;
    if (s !== undefined && s !== null && s !== '') {
      if (s === true || s === 'true') soloConExistencia = true;
      else if (s !== false && s !== 'false') {
        problemas.push({ campo: 'soloConExistencia', problema: 'Debe ser true o false' });
      }
    }
    let paginacion: ParametrosPaginacion | undefined;
    try {
      paginacion = normalizarPaginacion(consulta);
    } catch (error) {
      if (error instanceof DatosInvalidosError) problemas.push(...(error.detalles ?? []));
      else throw error;
    }
    if (problemas.length > 0 || !paginacion) throw new DatosInvalidosError(problemas);
    return {
      filtro: { ...(q ? { q } : {}), ...(categoria ? { categoria } : {}) },
      soloConExistencia,
      paginacion,
    };
  }

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }

  /** La sede debe ser una de las del token (el guard ya lo comprueba; el servicio no se fía). */
  private sedeDe(actor: UsuarioAutenticado, sedeId: string): void {
    if (!actor.sedes.some((s) => s.toLowerCase() === sedeId.toLowerCase())) {
      throw new SedeNoPermitidaError();
    }
  }
}

/** Exactamente los campos del contrato de S-M4-01; el precio y las cantidades, como texto. */
function vista({
  producto: p,
  existenciaSede,
  lotes,
}: ProductoConExistencia): ProductoConExistenciaVista {
  return {
    productoId: p.id,
    codigo: p.codigo,
    nombre: p.nombre,
    presentacion: p.presentacion,
    categoria: p.categoria,
    unidad: p.unidad,
    requiereReceta: p.requiereReceta,
    facturableEnAtencion: p.facturableEnAtencion,
    manejaLote: p.manejaLote,
    precioBase: p.precioBase.texto,
    categoriaImpuesto: p.categoriaImpuesto,
    existenciaSede,
    lotes,
  };
}
