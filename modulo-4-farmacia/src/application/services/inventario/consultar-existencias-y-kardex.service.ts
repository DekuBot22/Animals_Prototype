// Feature M4-004
// Caso de uso «Consultar existencias y kardex» (US1 y US2, FR-001 a FR-003). Solo lectura. La clínica
// sale del token y la sede debe ser una de las del actor. «Vencido» se decide con el día de hoy en la
// zona de la clínica, tomado del puerto de reloj.
import { ProductoNoEncontradoError } from '../../../domain/errors/producto-no-encontrado.error';
import {
  DatosInvalidosError,
  ProhibidoError,
  SedeNoPermitidaError,
  type DetalleError,
} from '../../../domain/errors/error-dominio';
import { CATEGORIAS, type Categoria } from '../../../domain/model/catalogo/producto';
import {
  consolidarExistencia,
  estaBajoMinimo,
} from '../../../domain/model/inventario/existencia-disponible';
import { diaSiguiente, validarConsultaDeKardex } from '../../../domain/model/inventario/kardex';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset, fechaLocal, inicioDelDiaLocal } from '../../../domain/model/shared/fechas';
import {
  calcularDesplazamiento,
  crearPagina,
  normalizarPaginacion,
  type Pagina,
} from '../../../domain/model/shared/paginacion';
import type {
  ConsultaDeExistencias,
  ConsultaDeKardex,
  ConsultarExistenciasYKardexUseCase,
  ExistenciaVista,
  MovimientoDeKardexVista,
} from '../../../domain/ports/in/inventario/consultar-existencias-y-kardex.use-case';
import type { ProductoRepositoryPort } from '../../../domain/ports/out/catalogo/producto.repository.port';
import type {
  ExistenciasRepositoryPort,
  FiltroDeExistencias,
  ProductoConLotes,
} from '../../../domain/ports/out/inventario/existencias.repository.port';
import type { KardexRepositoryPort } from '../../../domain/ports/out/inventario/kardex.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';

export class ConsultarExistenciasYKardexService implements ConsultarExistenciasYKardexUseCase {
  constructor(
    private readonly productos: ProductoRepositoryPort,
    private readonly existenciasDeSede: ExistenciasRepositoryPort,
    private readonly kardexDeSede: KardexRepositoryPort,
    private readonly reloj: RelojPort,
  ) {}

  async existencias(
    actor: UsuarioAutenticado,
    sedeId: string,
    consulta: ConsultaDeExistencias,
  ): Promise<Pagina<ExistenciaVista>> {
    const clinicaId = this.clinicaDe(actor);
    this.sedeDe(actor, sedeId);
    const { filtro, soloBajoMinimo } = this.filtroDe(consulta);
    const paginacion = normalizarPaginacion(consulta);
    const hoy = fechaLocal(this.reloj.ahora(), actor.zonaHoraria);
    const vista = (p: ProductoConLotes): ExistenciaVista => {
      const { existencia, lotes } = consolidarExistencia(p.lotes, hoy);
      return {
        productoId: p.productoId,
        codigo: p.codigo,
        nombre: p.nombre,
        unidad: p.unidad,
        stockMinimo: p.stockMinimo,
        existencia,
        bajoMinimo: estaBajoMinimo(existencia, p.stockMinimo),
        lotes,
      };
    };

    if (!soloBajoMinimo) {
      const pagina = await this.existenciasDeSede.listar(clinicaId, sedeId, filtro, paginacion);
      return { ...pagina, items: pagina.items.map(vista) };
    }
    // «Bajo el mínimo» depende de los lotes vigentes de hoy: se calcula sobre todo lo que cumple el
    // filtro y después se pagina.
    const bajos = (await this.existenciasDeSede.listarTodos(clinicaId, sedeId, filtro))
      .map(vista)
      .filter((v) => v.bajoMinimo);
    const desde = calcularDesplazamiento(paginacion);
    return crearPagina(
      bajos.slice(desde, desde + paginacion.tamanoPagina),
      bajos.length,
      paginacion,
    );
  }

  async kardex(
    actor: UsuarioAutenticado,
    sedeId: string,
    consulta: ConsultaDeKardex,
  ): Promise<Pagina<MovimientoDeKardexVista>> {
    const clinicaId = this.clinicaDe(actor);
    this.sedeDe(actor, sedeId);
    // Orden de errores: forma y rango (400) → producto (404).
    const valida = validarConsultaDeKardex(consulta);
    const paginacion = normalizarPaginacion(consulta);
    const producto = await this.productos.buscar(clinicaId, valida.productoId);
    if (!producto || !producto.activo) throw new ProductoNoEncontradoError();

    const zona = actor.zonaHoraria;
    const pagina = await this.kardexDeSede.listar(
      clinicaId,
      sedeId,
      producto.id,
      {
        desde: inicioDelDiaLocal(valida.desde, zona),
        hasta: inicioDelDiaLocal(diaSiguiente(valida.hasta), zona),
        ...(valida.loteId ? { loteId: valida.loteId } : {}),
      },
      paginacion,
    );
    return {
      ...pagina,
      items: pagina.items.map(({ movimiento: m, codigoLote }) => ({
        movimientoId: m.id,
        ocurridoEn: fechaConOffset(m.ocurridoEn, zona),
        tipo: m.tipo,
        origenTipo: m.origenTipo,
        origenId: m.origenId,
        referencia: m.referencia,
        loteId: m.loteId,
        codigoLote,
        cantidad: m.cantidad,
        saldoLote: m.saldoLote,
        costoUnitario: m.costoUnitario,
        registradoPor: m.registradoPor,
      })),
    };
  }

  private filtroDe(consulta: ConsultaDeExistencias): {
    filtro: FiltroDeExistencias;
    soloBajoMinimo: boolean;
  } {
    const problemas: DetalleError[] = [];
    let q: string | undefined;
    if (consulta.q !== undefined && consulta.q !== null) {
      if (typeof consulta.q !== 'string' || consulta.q.length > 100) {
        problemas.push({ campo: 'q', problema: 'Debe ser un texto de hasta 100 caracteres' });
      } else if (consulta.q.trim() !== '') q = consulta.q.trim();
    }
    let categoria: Categoria | undefined;
    if (
      consulta.categoria !== undefined &&
      consulta.categoria !== null &&
      consulta.categoria !== ''
    ) {
      if (
        typeof consulta.categoria === 'string' &&
        (CATEGORIAS as readonly string[]).includes(consulta.categoria)
      ) {
        categoria = consulta.categoria as Categoria;
      } else {
        problemas.push({
          campo: 'categoria',
          problema: `Debe ser uno de: ${CATEGORIAS.join(', ')}`,
        });
      }
    }
    let soloBajoMinimo = false;
    const sb = consulta.soloBajoMinimo;
    if (sb !== undefined && sb !== null && sb !== '') {
      if (sb === true || sb === 'true') soloBajoMinimo = true;
      else if (sb !== false && sb !== 'false') {
        problemas.push({ campo: 'soloBajoMinimo', problema: 'Debe ser true o false' });
      }
    }
    if (problemas.length > 0) throw new DatosInvalidosError(problemas);
    return {
      filtro: { ...(q ? { q } : {}), ...(categoria ? { categoria } : {}) },
      soloBajoMinimo,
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
