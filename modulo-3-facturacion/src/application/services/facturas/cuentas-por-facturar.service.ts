// Feature M3-010
import { SedeNoPermitidaError } from '../../../domain/errors/error-dominio';
import { TutorNoEncontradoError } from '../../../domain/errors/tutor-no-encontrado.error';
import type { CategoriaImpuesto } from '../../../domain/model/configuracion/tarifa-impuesto';
import { CalculadoraFactura } from '../../../domain/model/facturas/calculadora-factura';
import {
  agruparCargos,
  type CargoDeCuenta,
  type TutorDeCuenta,
} from '../../../domain/model/facturas/cuenta';
import { formatearImporte, type Decimales } from '../../../domain/model/shared/decimal-texto';
import { fechaConOffset, fechaLocal } from '../../../domain/model/shared/fechas';
import {
  crearPagina,
  normalizarPaginacion,
  type Pagina,
} from '../../../domain/model/shared/paginacion';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import type {
  CuentaDetalleRespuesta,
  CuentaResumenRespuesta,
} from '../../../domain/ports/in/facturas/facturar-cuenta.use-case';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { CargoFacturacionRepositoryPort } from '../../../domain/ports/out/facturas/cargo-facturacion.repository.port';
import type { EstanciasLiquidadasPort } from '../../../domain/ports/out/facturas/estancias-liquidadas.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';
import type { TarifasImpuestoService } from '../configuracion/tarifas-impuesto.service';

/** Sede activa de la petición (el guard de sede ya la validó). */
export function sedeActivaDe(contexto: ContextoPeticionPort): string {
  const { sedeActiva } = contexto.obtener();
  if (!sedeActiva) throw new SedeNoPermitidaError();
  return sedeActiva.toLowerCase();
}

/**
 * FR-001: las cuentas con cargos pendientes de la sede activa y su detalle por mascota, atención
 * y hospitalización. Los impuestos son un estimado con las tarifas de hoy; al emitir se fijan.
 */
export class CuentasPorFacturarService {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly cargos: CargoFacturacionRepositoryPort,
    private readonly tarifas: Pick<TarifasImpuestoService, 'porcentaje'>,
    private readonly estancias: EstanciasLiquidadasPort,
    private readonly transaccion: TransaccionPort,
    private readonly reloj: RelojPort,
  ) {}

  async listar(consulta: {
    q?: string;
    pagina?: number;
    tamanoPagina?: number;
  }): Promise<Pagina<CuentaResumenRespuesta>> {
    const clinicaId = this.contexto.clinicaId();
    const sedeId = sedeActivaDe(this.contexto);
    const paginacion = normalizarPaginacion(consulta);
    const q = consulta.q?.trim() || undefined;
    const { items, total } = await this.cargos.tutoresConPendientes(
      clinicaId,
      sedeId,
      q,
      paginacion,
    );
    if (items.length === 0) return crearPagina([], total, paginacion);

    const pendientes = await this.cargos.pendientesDeTutores(
      clinicaId,
      sedeId,
      items.map((tutor) => tutor.tutorId),
    );
    const { porcentajeDe, liquidadas } = await this.contextoDeEstimacion(clinicaId, pendientes);
    const cuentas = items.map((tutor): CuentaResumenRespuesta => {
      const propios = pendientes.filter((cargo) => cargo.tutorId === tutor.tutorId);
      const { totales } = CalculadoraFactura.calcular(propios, porcentajeDe);
      return {
        tutorId: tutor.tutorId,
        tutorNombre: tutor.nombre,
        tutorDocumento: documentoDe(tutor),
        cargosPendientes: propios.length,
        totalEstimado: totales.total,
        hospitalizacionEnCurso: propios.some(
          (cargo) => cargo.hospitalizacionId !== null && !liquidadas.has(cargo.hospitalizacionId),
        ),
      };
    });
    return crearPagina(cuentas, total, paginacion);
  }

  async detalle(tutorId: string): Promise<CuentaDetalleRespuesta> {
    if (!PATRON_UUID.test(tutorId)) throw new TutorNoEncontradoError();
    const id = tutorId.toLowerCase();
    const clinicaId = this.contexto.clinicaId();
    const sedeId = sedeActivaDe(this.contexto);
    const { zonaHoraria } = this.contexto.obtener();
    const pendientes = await this.cargos.pendientesDeTutores(clinicaId, sedeId, [id]);
    const tutor = await this.cargos.datosDelTutor(clinicaId, id);
    const respuestaTutor = tutor && {
      tutorId: tutor.tutorId,
      nombre: tutor.nombre,
      tipoDocumento: tutor.tipoDocumento,
      numeroDocumento: tutor.numeroDocumento,
    };
    if (pendientes.length === 0) {
      const cero = formatearImporte(0);
      return {
        tutor: respuestaTutor,
        grupos: [],
        totales: { subtotal: cero, totalRecargos: cero, totalImpuestos: cero, total: cero },
      };
    }
    const { porcentajeDe, liquidadas } = await this.contextoDeEstimacion(clinicaId, pendientes);
    const { lineas, totales } = CalculadoraFactura.calcular(pendientes, porcentajeDe);
    const grupos = agruparCargos(pendientes, lineas, liquidadas).map((grupo) => ({
      mascota: grupo.mascota,
      origen: grupo.origen,
      origenId: grupo.origenId,
      hospitalizacionId: grupo.hospitalizacionId,
      liquidada: grupo.liquidada,
      cargos: grupo.cargos.map(({ cargo, ...estimado }) => ({
        cargoId: cargo.cargoId,
        tipo: cargo.tipo,
        descripcion: cargo.descripcion,
        cantidad: cargo.cantidad,
        precioUnitario: cargo.precioUnitario,
        recargoTipo: cargo.recargoTipo,
        recargoValor: cargo.recargoValor,
        categoriaImpuesto: cargo.categoriaImpuesto,
        fechaServicio: fechaConOffset(cargo.fechaServicio, zonaHoraria),
        ...estimado,
      })),
    }));
    return { tutor: respuestaTutor, grupos, totales };
  }

  /** Tarifas de hoy (una consulta por categoría) y las hospitalizaciones que ya tienen alta. */
  private async contextoDeEstimacion(clinicaId: string, cargos: readonly CargoDeCuenta[]) {
    const { zonaHoraria } = this.contexto.obtener();
    const hoy = fechaLocal(this.reloj.ahora(), zonaHoraria);
    const porcentajes = new Map<CategoriaImpuesto, Decimales>();
    for (const { categoriaImpuesto } of cargos) {
      if (!porcentajes.has(categoriaImpuesto)) {
        porcentajes.set(
          categoriaImpuesto,
          await this.tarifas.porcentaje(clinicaId, categoriaImpuesto, hoy),
        );
      }
    }
    const hospitalizaciones = [
      ...new Set(cargos.flatMap((c) => (c.hospitalizacionId ? [c.hospitalizacionId] : []))),
    ];
    const liquidadas = new Set<string>();
    if (hospitalizaciones.length > 0) {
      await this.transaccion.ejecutar(async (tx) => {
        for (const hospitalizacionId of hospitalizaciones) {
          if (await this.estancias.liquidada(clinicaId, hospitalizacionId, tx)) {
            liquidadas.add(hospitalizacionId);
          }
        }
      });
    }
    return {
      porcentajeDe: (categoria: CategoriaImpuesto) => porcentajes.get(categoria)!,
      liquidadas,
    };
  }
}

function documentoDe(tutor: TutorDeCuenta): string | null {
  const partes = [tutor.tipoDocumento, tutor.numeroDocumento].filter(Boolean);
  return partes.length > 0 ? partes.join(' ') : null;
}
