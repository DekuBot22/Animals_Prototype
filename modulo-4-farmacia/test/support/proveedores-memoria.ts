// Feature M4-001
// Doble en memoria del puerto de proveedores: las pruebas unitarias y e2e no usan Prisma.
// Reproduce lo que hace la base: filtro por clínica, índice único (clínica, NIT), control de
// versión (la versión sube en uno al guardar) y auditoría (quién creó y quién cambió).
import { ProveedorDuplicadoError } from '../../src/domain/errors/proveedor-duplicado.error';
import { normalizarNit } from '../../src/domain/model/catalogo/nit';
import { Proveedor } from '../../src/domain/model/catalogo/proveedor';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../src/domain/model/shared/paginacion';
import type {
  FiltroDeProveedores,
  ProveedorRepositoryPort,
} from '../../src/domain/ports/out/catalogo/proveedor.repository.port';

export class AlmacenProveedores {
  proveedores = new Map<string, Proveedor>();
  auditoria = new Map<string, { creadoPor: string; actualizadoPor: string }>();
  /** Cuántos `guardar` devuelven `false` (otra persona se adelantó). */
  conflictosPendientes = 0;
  /** Cuántos `crear` fallan como una carrera: el índice único salta aunque `buscar` no lo vio. */
  carrerasPendientes = 0;

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén. */
  guardar(): () => void {
    const proveedores = new Map(this.proveedores);
    const auditoria = new Map(this.auditoria);
    return () => {
      this.proveedores = proveedores;
      this.auditoria = auditoria;
    };
  }
}

export class ProveedoresMemoria implements ProveedorRepositoryPort {
  constructor(private readonly almacen: AlmacenProveedores) {}

  async listar(
    clinicaId: string,
    filtro: FiltroDeProveedores,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<Proveedor>> {
    const q = filtro.q?.toLowerCase();
    const nit = filtro.q ? normalizarNit(filtro.q) : '';
    const coinciden = [...this.almacen.proveedores.values()]
      .filter((p) => p.clinicaId === clinicaId)
      .filter((p) => filtro.activo === undefined || p.activo === filtro.activo)
      .filter(
        (p) =>
          !q ||
          p.razonSocial.toLowerCase().includes(q) ||
          (p.contacto ?? '').toLowerCase().includes(q) ||
          (nit !== '' && p.nit.numero.includes(nit)),
      )
      .sort((a, b) => a.razonSocial.localeCompare(b.razonSocial) || a.id.localeCompare(b.id));
    const desde = calcularDesplazamiento(paginacion);
    return crearPagina(
      coinciden.slice(desde, desde + paginacion.tamanoPagina),
      coinciden.length,
      paginacion,
    );
  }

  async buscar(clinicaId: string, proveedorId: string): Promise<Proveedor | null> {
    const p = this.almacen.proveedores.get(proveedorId);
    return p && p.clinicaId === clinicaId ? p : null;
  }

  async crear(proveedor: Proveedor, creadoPor: string): Promise<void> {
    const repetido = [...this.almacen.proveedores.values()].some(
      (p) => p.clinicaId === proveedor.clinicaId && p.nit.numero === proveedor.nit.numero,
    );
    if (repetido || this.almacen.carrerasPendientes > 0) {
      if (this.almacen.carrerasPendientes > 0) this.almacen.carrerasPendientes -= 1;
      throw new ProveedorDuplicadoError();
    }
    this.almacen.proveedores.set(proveedor.id, proveedor);
    this.almacen.auditoria.set(proveedor.id, { creadoPor, actualizadoPor: creadoPor });
  }

  async guardar(proveedor: Proveedor, actualizadoPor: string): Promise<boolean> {
    if (this.almacen.conflictosPendientes > 0) {
      this.almacen.conflictosPendientes -= 1;
      return false;
    }
    const actual = this.almacen.proveedores.get(proveedor.id);
    if (
      !actual ||
      actual.clinicaId !== proveedor.clinicaId ||
      actual.version !== proveedor.version
    ) {
      return false;
    }
    const otroConElNit = [...this.almacen.proveedores.values()].some(
      (p) =>
        p.id !== proveedor.id &&
        p.clinicaId === proveedor.clinicaId &&
        p.nit.numero === proveedor.nit.numero,
    );
    if (otroConElNit) throw new ProveedorDuplicadoError();
    this.almacen.proveedores.set(
      proveedor.id,
      new Proveedor({ ...proveedor, version: proveedor.version + 1 }),
    );
    const aud = this.almacen.auditoria.get(proveedor.id);
    this.almacen.auditoria.set(proveedor.id, {
      creadoPor: aud?.creadoPor ?? actualizadoPor,
      actualizadoPor,
    });
    return true;
  }
}
