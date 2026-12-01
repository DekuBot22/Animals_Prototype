// Feature M1-002
// Feature M1-007
// Dobles en memoria de los puertos de servicios y de su historial de precios: las pruebas unitarias
// y e2e no usan Prisma. Reproducen lo que hace la base: filtro por clínica, índice único parcial
// (clínica, código) entre los no archivados, control de versión y rollback de la transacción
// (`AlmacenServicios.guardar`, para `TransaccionMemoria.registrar`).
import { CodigoServicioDuplicadoError } from '../../src/domain/errors/codigo-servicio-duplicado.error';
import type { HistorialPrecio } from '../../src/domain/model/catalogos/historial-precio';
import { ServicioClinico } from '../../src/domain/model/catalogos/servicio-clinico';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../src/domain/model/shared/paginacion';
import type { ServicioPrecioHistorialRepositoryPort } from '../../src/domain/ports/out/catalogos/servicio-precio-historial.repository.port';
import type {
  FiltroDeServicios,
  FiltroDelCatalogo,
  ServicioRepositoryPort,
} from '../../src/domain/ports/out/catalogos/servicio.repository.port';

export class AlmacenServicios {
  servicios = new Map<string, ServicioClinico>();
  historial: HistorialPrecio[] = [];
  /** Para probar la atomicidad: falla DESPUÉS de haber guardado el servicio. */
  falloAlAgregarHistorial: Error | null = null;
  /** Cuántos `guardar` devuelven `false` (otra persona se adelantó). */
  conflictosPendientes = 0;
  /** Quién y cuándo guardó cada servicio (auditoría). */
  auditoria = new Map<string, { creadoPor: string; actualizadoPor: string }>();

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén. */
  guardar(): () => void {
    const servicios = new Map(this.servicios);
    const historial = [...this.historial];
    const auditoria = new Map(this.auditoria);
    return () => {
      this.servicios = servicios;
      this.historial = historial;
      this.auditoria = auditoria;
    };
  }

  consumirConflicto(): boolean {
    if (this.conflictosPendientes <= 0) return false;
    this.conflictosPendientes -= 1;
    return true;
  }
}

export class ServiciosMemoria implements ServicioRepositoryPort {
  constructor(private readonly almacen: AlmacenServicios) {}

  async listar(
    clinicaId: string,
    filtro: FiltroDeServicios,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<ServicioClinico>> {
    const q = filtro.q?.toLowerCase();
    const coinciden = [...this.almacen.servicios.values()]
      .filter((s) => s.clinicaId === clinicaId)
      .filter((s) => filtro.incluirArchivados || !s.archivado)
      .filter((s) => !filtro.categoria || s.categoria === filtro.categoria)
      .filter((s) => !q || s.nombre.toLowerCase().includes(q) || s.codigo.toLowerCase().includes(q))
      .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id));
    const desde = calcularDesplazamiento(paginacion);
    return crearPagina(
      coinciden.slice(desde, desde + paginacion.tamanoPagina),
      coinciden.length,
      paginacion,
    );
  }

  async listarActivos(clinicaId: string, filtro: FiltroDelCatalogo): Promise<ServicioClinico[]> {
    const q = filtro.q?.toLowerCase();
    return [...this.almacen.servicios.values()]
      .filter((s) => s.clinicaId === clinicaId && s.activo && !s.archivado)
      .filter((s) => filtro.agendable === undefined || s.agendable === filtro.agendable)
      .filter((s) => !filtro.categoria || s.categoria === filtro.categoria)
      .filter((s) => !q || s.nombre.toLowerCase().includes(q) || s.codigo.toLowerCase().includes(q))
      .sort((a, b) => a.nombre.localeCompare(b.nombre) || a.id.localeCompare(b.id));
  }

  async buscar(clinicaId: string, servicioId: string): Promise<ServicioClinico | null> {
    const s = this.almacen.servicios.get(servicioId);
    return s && s.clinicaId === clinicaId ? this.conFecha(s) : null;
  }

  async buscarNoArchivado(clinicaId: string, servicioId: string): Promise<ServicioClinico | null> {
    const s = await this.buscar(clinicaId, servicioId);
    return s && !s.archivado ? s : null;
  }

  async crear(servicio: ServicioClinico, creadoPor: string): Promise<void> {
    const repetido = [...this.almacen.servicios.values()].some(
      (s) => s.clinicaId === servicio.clinicaId && s.codigo === servicio.codigo && !s.archivado,
    );
    if (repetido) throw new CodigoServicioDuplicadoError();
    this.almacen.servicios.set(servicio.id, this.conFecha(servicio));
    this.almacen.auditoria.set(servicio.id, { creadoPor, actualizadoPor: creadoPor });
  }

  async guardar(servicio: ServicioClinico, actualizadoPor: string): Promise<boolean> {
    const actual = this.almacen.servicios.get(servicio.id);
    if (
      !actual ||
      actual.clinicaId !== servicio.clinicaId ||
      actual.version !== servicio.version ||
      actual.archivado
    ) {
      return false;
    }
    if (this.almacen.consumirConflicto()) return false;
    this.almacen.servicios.set(
      servicio.id,
      new ServicioClinico({ ...servicio, version: actual.version + 1, actualizadoEn: new Date() }),
    );
    const auditoria = this.almacen.auditoria.get(servicio.id);
    this.almacen.auditoria.set(servicio.id, {
      creadoPor: auditoria?.creadoPor ?? actualizadoPor,
      actualizadoPor,
    });
    return true;
  }

  private conFecha(s: ServicioClinico): ServicioClinico {
    return s.actualizadoEn ? s : new ServicioClinico({ ...s, actualizadoEn: new Date() });
  }
}

export class HistorialPreciosMemoria implements ServicioPrecioHistorialRepositoryPort {
  constructor(private readonly almacen: AlmacenServicios) {}

  async agregar(entrada: HistorialPrecio): Promise<void> {
    if (this.almacen.falloAlAgregarHistorial) throw this.almacen.falloAlAgregarHistorial;
    // La base pone `cambiado_en = now()`.
    const guardada = Object.assign(Object.create(Object.getPrototypeOf(entrada)), entrada, {
      cambiadoEn: new Date(),
    }) as HistorialPrecio;
    this.almacen.historial.push(guardada);
  }

  async listar(clinicaId: string, servicioId: string): Promise<HistorialPrecio[]> {
    return this.almacen.historial
      .filter((h) => h.clinicaId === clinicaId && h.servicioId === servicioId)
      .reverse();
  }
}
