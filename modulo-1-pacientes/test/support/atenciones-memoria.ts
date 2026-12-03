// Feature M1-009
// Feature M1-010
// Feature M1-011
// Dobles en memoria del acceso a datos de atenciones, servicios e insumos aplicados, y un reloj fijo:
// las pruebas unitarias y e2e no usan Prisma. Reproducen lo que hace la base: filtro por clínica,
// índice único parcial de la cita, control de versión y estado BORRADOR en el `where`, borrado de un
// borrador con sus líneas y rollback de la transacción (`AlmacenAtenciones.guardar`).
import { CitaYaTieneAtencionError } from '../../src/domain/errors/cita-ya-tiene-atencion.error';
import { Atencion } from '../../src/domain/model/clinica/atencion';
import { LineaInsumo, LineaServicio } from '../../src/domain/model/clinica/linea-servicio-insumo';
import type { AtencionInsumoRepositoryPort } from '../../src/domain/ports/out/clinica/atencion-insumo.repository.port';
import type { AtencionServicioRepositoryPort } from '../../src/domain/ports/out/clinica/atencion-servicio.repository.port';
import type { AtencionRepositoryPort } from '../../src/domain/ports/out/clinica/atencion.repository.port';
import type { RelojPort } from '../../src/domain/ports/out/reloj.port';

export class AlmacenAtenciones {
  atenciones = new Map<string, Atencion>();
  /** M1-011: ON DELETE CASCADE al descartar un borrador (la receta se va con él). */
  alDescartarBorrador?: (atencionId: string) => void;
  /** M1-010: simula a otra transacción que cambia la atención antes de que esta tome su bloqueo. */
  antesDeBloquear?: () => void;
  serviciosDeAtencion: LineaServicio[] = [];
  insumosDeAtencion: LineaInsumo[] = [];
  /** Quién creó y quién guardó por última vez cada atención. */
  auditoria = new Map<string, { creadoPor: string; actualizadoPor: string }>();
  /** Cuántos `guardar` devuelven `false` (otra persona se adelantó). */
  conflictosPendientes = 0;
  /** Cuántas veces se escribió una atención (para probar que un rechazo no escribe nada). */
  escrituras = 0;
  /** Para probar la atomicidad: falla al congelar los precios (después de leer, antes de finalizar). */
  falloAlCongelarPrecios: Error | null = null;

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén. */
  guardar(): () => void {
    const atenciones = new Map(this.atenciones);
    const servicios = [...this.serviciosDeAtencion];
    const insumos = [...this.insumosDeAtencion];
    const auditoria = new Map(this.auditoria);
    return () => {
      this.atenciones = atenciones;
      this.serviciosDeAtencion = servicios;
      this.insumosDeAtencion = insumos;
      this.auditoria = auditoria;
    };
  }
}

export class AtencionesMemoria implements AtencionRepositoryPort {
  constructor(private readonly almacen: AlmacenAtenciones) {}

  async buscar(clinicaId: string, atencionId: string): Promise<Atencion | null> {
    const a = this.almacen.atenciones.get(atencionId);
    return a && a.clinicaId === clinicaId ? a : null;
  }

  async buscarPorCita(clinicaId: string, citaId: string): Promise<Atencion | null> {
    return (
      [...this.almacen.atenciones.values()].find(
        (a) => a.clinicaId === clinicaId && a.citaId === citaId,
      ) ?? null
    );
  }

  async listarBorradoresDe(clinicaId: string, veterinarioId: string): Promise<Atencion[]> {
    return [...this.almacen.atenciones.values()]
      .filter(
        (a) =>
          a.clinicaId === clinicaId && a.veterinarioId === veterinarioId && a.estado === 'BORRADOR',
      )
      .sort((a, b) => b.iniciadaEn.getTime() - a.iniciadaEn.getTime() || a.id.localeCompare(b.id));
  }

  async crear(atencion: Atencion, creadoPor: string): Promise<void> {
    const repetida =
      atencion.citaId !== null &&
      [...this.almacen.atenciones.values()].some(
        (a) => a.clinicaId === atencion.clinicaId && a.citaId === atencion.citaId,
      );
    if (repetida) throw new CitaYaTieneAtencionError();
    this.almacen.escrituras += 1;
    this.almacen.atenciones.set(atencion.id, atencion);
    this.almacen.auditoria.set(atencion.id, { creadoPor, actualizadoPor: creadoPor });
  }

  async guardar(atencion: Atencion, actualizadoPor: string): Promise<boolean> {
    const actual = this.almacen.atenciones.get(atencion.id);
    if (
      !actual ||
      actual.clinicaId !== atencion.clinicaId ||
      actual.version !== atencion.version ||
      actual.estado !== 'BORRADOR'
    ) {
      return false;
    }
    if (this.almacen.conflictosPendientes > 0) {
      this.almacen.conflictosPendientes -= 1;
      return false;
    }
    this.almacen.escrituras += 1;
    this.almacen.atenciones.set(
      atencion.id,
      new Atencion({ ...atencion, version: actual.version + 1 }),
    );
    const auditoria = this.almacen.auditoria.get(atencion.id);
    this.almacen.auditoria.set(atencion.id, {
      creadoPor: auditoria?.creadoPor ?? actualizadoPor,
      actualizadoPor,
    });
    return true;
  }

  /** M1-010: el bloqueo de la fila (aquí no hay concurrencia real): solo dice si sigue en borrador. */
  async bloquearBorrador(clinicaId: string, atencionId: string): Promise<boolean> {
    // Prueba de carrera: otra transacción termina justo antes de que esta tome el bloqueo.
    const antes = this.almacen.antesDeBloquear;
    this.almacen.antesDeBloquear = undefined;
    antes?.();
    const actual = this.almacen.atenciones.get(atencionId);
    return !!actual && actual.clinicaId === clinicaId && actual.estado === 'BORRADOR';
  }

  async eliminarBorrador(clinicaId: string, atencionId: string): Promise<boolean> {
    const actual = this.almacen.atenciones.get(atencionId);
    if (!actual || actual.clinicaId !== clinicaId || actual.estado !== 'BORRADOR') return false;
    this.almacen.atenciones.delete(atencionId);
    this.almacen.serviciosDeAtencion = this.almacen.serviciosDeAtencion.filter(
      (l) => l.atencionId !== atencionId,
    );
    this.almacen.insumosDeAtencion = this.almacen.insumosDeAtencion.filter(
      (l) => l.atencionId !== atencionId,
    );
    this.almacen.auditoria.delete(atencionId);
    this.almacen.alDescartarBorrador?.(atencionId);
    return true;
  }
}

export class AtencionServiciosMemoria implements AtencionServicioRepositoryPort {
  constructor(private readonly almacen: AlmacenAtenciones) {}

  async listarPorAtencion(clinicaId: string, atencionId: string): Promise<LineaServicio[]> {
    return this.almacen.serviciosDeAtencion.filter(
      (l) => l.clinicaId === clinicaId && l.atencionId === atencionId,
    );
  }

  async agregar(linea: LineaServicio): Promise<void> {
    this.almacen.serviciosDeAtencion.push(linea);
  }

  async eliminar(clinicaId: string, atencionId: string, lineaId: string): Promise<boolean> {
    if (this.almacen.atenciones.get(atencionId)?.estado !== 'BORRADOR') return false;
    const antes = this.almacen.serviciosDeAtencion.length;
    this.almacen.serviciosDeAtencion = this.almacen.serviciosDeAtencion.filter(
      (l) => !(l.id === lineaId && l.clinicaId === clinicaId && l.atencionId === atencionId),
    );
    return this.almacen.serviciosDeAtencion.length < antes;
  }

  async congelarPrecios(
    clinicaId: string,
    atencionId: string,
    precios: ReadonlyMap<string, string>,
  ): Promise<void> {
    if (this.almacen.falloAlCongelarPrecios) throw this.almacen.falloAlCongelarPrecios;
    const atencion = this.almacen.atenciones.get(atencionId);
    if (!atencion || atencion.clinicaId !== clinicaId || atencion.estado !== 'BORRADOR') return;
    this.almacen.serviciosDeAtencion = this.almacen.serviciosDeAtencion.map((linea) => {
      const precio = precios.get(linea.id);
      return linea.clinicaId === clinicaId && linea.atencionId === atencionId && precio
        ? linea.conPrecioCongelado(precio)
        : linea;
    });
  }
}

export class AtencionInsumosMemoria implements AtencionInsumoRepositoryPort {
  constructor(private readonly almacen: AlmacenAtenciones) {}

  async listarPorAtencion(clinicaId: string, atencionId: string): Promise<LineaInsumo[]> {
    return this.almacen.insumosDeAtencion.filter(
      (l) => l.clinicaId === clinicaId && l.atencionId === atencionId,
    );
  }

  async agregar(linea: LineaInsumo): Promise<void> {
    this.almacen.insumosDeAtencion.push(linea);
  }

  async eliminar(clinicaId: string, atencionId: string, lineaId: string): Promise<boolean> {
    if (this.almacen.atenciones.get(atencionId)?.estado !== 'BORRADOR') return false;
    const antes = this.almacen.insumosDeAtencion.length;
    this.almacen.insumosDeAtencion = this.almacen.insumosDeAtencion.filter(
      (l) => !(l.id === lineaId && l.clinicaId === clinicaId && l.atencionId === atencionId),
    );
    return this.almacen.insumosDeAtencion.length < antes;
  }
}

/** Reloj de prueba: una hora fija que la prueba mueve a mano (lección 4: nada depende de la hora real). */
export class RelojFijo implements RelojPort {
  constructor(private instante: Date) {}

  ahora(): Date {
    return this.instante;
  }

  fijar(instante: Date): void {
    this.instante = instante;
  }

  avanzarMinutos(minutos: number): void {
    this.instante = new Date(this.instante.getTime() + minutos * 60_000);
  }
}
