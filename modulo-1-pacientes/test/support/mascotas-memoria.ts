// Feature M1-004
// Dobles en memoria del acceso a datos de mascotas, del historial de tutor y del contador del número
// de historia: las pruebas unitarias y e2e no usan Prisma. Reproducen lo que hace la base: filtro
// por clínica, unicidad del microchip y del número de historia por clínica, control de versión y
// rollback de la transacción (el contador también se revierte, como `FOR UPDATE` + rollback).
import { MicrochipDuplicadoError } from '../../src/domain/errors/microchip-duplicado.error';
import type { HistorialTutor } from '../../src/domain/model/registro/historial-tutor';
import { Mascota } from '../../src/domain/model/registro/mascota';
import type { ConsecutivoPort } from '../../src/domain/ports/out/consecutivo.port';
import type { MascotaTutorHistorialRepositoryPort } from '../../src/domain/ports/out/registro/mascota-tutor-historial.repository.port';
import type { MascotaRepositoryPort } from '../../src/domain/ports/out/registro/mascota.repository.port';

export class AlmacenMascotas {
  mascotas = new Map<string, Mascota>();
  /** Quién creó y quién guardó por última vez cada mascota. */
  auditoria = new Map<string, { creadoPor: string; actualizadoPor: string }>();
  historial: HistorialTutor[] = [];
  /** `contador_consecutivo`: clave `clinicaId|tipo`. */
  contadores = new Map<string, number>();
  /** Cuántos `guardar` devuelven `false` (otra persona se adelantó). */
  conflictosPendientes = 0;
  /** Para probar la atomicidad: falla al escribir el historial (después de guardar la mascota). */
  falloAlAgregarHistorial: Error | null = null;

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén (contador incluido). */
  guardar(): () => void {
    const mascotas = new Map(this.mascotas);
    const auditoria = new Map(this.auditoria);
    const historial = [...this.historial];
    const contadores = new Map(this.contadores);
    return () => {
      this.mascotas = mascotas;
      this.auditoria = auditoria;
      this.historial = historial;
      this.contadores = contadores;
    };
  }
}

export class MascotasMemoria implements MascotaRepositoryPort {
  constructor(private readonly almacen: AlmacenMascotas) {}

  async buscar(clinicaId: string, mascotaId: string): Promise<Mascota | null> {
    const m = this.almacen.mascotas.get(mascotaId);
    return m && m.clinicaId === clinicaId ? m : null;
  }

  async listarPorTutor(clinicaId: string, tutorId: string): Promise<Mascota[]> {
    return [...this.almacen.mascotas.values()]
      .filter((m) => m.clinicaId === clinicaId && m.tutorId === tutorId)
      .sort(
        (a, b) =>
          a.nombre.localeCompare(b.nombre) || a.numeroHistoria.localeCompare(b.numeroHistoria),
      );
  }

  async contarActivasPorTutor(clinicaId: string, tutorIds: string[]): Promise<Map<string, number>> {
    const cuentas = new Map<string, number>(tutorIds.map((id) => [id, 0]));
    for (const m of this.almacen.mascotas.values()) {
      if (m.clinicaId === clinicaId && m.estado === 'ACTIVA' && cuentas.has(m.tutorId)) {
        cuentas.set(m.tutorId, (cuentas.get(m.tutorId) ?? 0) + 1);
      }
    }
    return cuentas;
  }

  async crear(mascota: Mascota, creadoPor: string): Promise<void> {
    this.exigirMicrochipLibre(mascota);
    const repetido = [...this.almacen.mascotas.values()].some(
      (m) => m.clinicaId === mascota.clinicaId && m.numeroHistoria === mascota.numeroHistoria,
    );
    if (repetido) throw new Error('uq_mascota_clinica_historia: número de historia repetido');
    this.almacen.mascotas.set(mascota.id, mascota);
    this.almacen.auditoria.set(mascota.id, { creadoPor, actualizadoPor: creadoPor });
  }

  async guardar(mascota: Mascota, actualizadoPor: string): Promise<boolean> {
    const actual = this.almacen.mascotas.get(mascota.id);
    if (!actual || actual.clinicaId !== mascota.clinicaId || actual.version !== mascota.version) {
      return false;
    }
    if (this.almacen.conflictosPendientes > 0) {
      this.almacen.conflictosPendientes -= 1;
      return false;
    }
    this.exigirMicrochipLibre(mascota);
    this.almacen.mascotas.set(
      mascota.id,
      new Mascota({
        ...mascota,
        numeroHistoria: actual.numeroHistoria,
        version: actual.version + 1,
      }),
    );
    const auditoria = this.almacen.auditoria.get(mascota.id);
    this.almacen.auditoria.set(mascota.id, {
      creadoPor: auditoria?.creadoPor ?? actualizadoPor,
      actualizadoPor,
    });
    return true;
  }

  private exigirMicrochipLibre(mascota: Mascota): void {
    if (mascota.microchip === null) return;
    const repetido = [...this.almacen.mascotas.values()].some(
      (m) =>
        m.id !== mascota.id &&
        m.clinicaId === mascota.clinicaId &&
        m.microchip === mascota.microchip,
    );
    if (repetido) throw new MicrochipDuplicadoError();
  }
}

export class HistorialTutorMemoria implements MascotaTutorHistorialRepositoryPort {
  constructor(private readonly almacen: AlmacenMascotas) {}

  async agregar(historial: HistorialTutor): Promise<void> {
    if (this.almacen.falloAlAgregarHistorial) throw this.almacen.falloAlAgregarHistorial;
    this.almacen.historial.push(historial);
  }

  async listarPorMascota(clinicaId: string, mascotaId: string): Promise<HistorialTutor[]> {
    return this.almacen.historial
      .filter((h) => h.clinicaId === clinicaId && h.mascotaId === mascotaId)
      .sort((a, b) => b.cambiadoEn.getTime() - a.cambiadoEn.getTime());
  }
}

/** `contador_consecutivo` en memoria: una fila por clínica y tipo, que se revierte con la transacción. */
export class ConsecutivoMemoria implements ConsecutivoPort {
  /** Cuántas veces se pidió un número (para probar que un dato malo no gasta el contador). */
  llamadas = 0;

  constructor(private readonly almacen: AlmacenMascotas) {}

  async siguiente(clinicaId: string, tipo: string): Promise<number> {
    this.llamadas += 1;
    const clave = `${clinicaId}|${tipo}`;
    const siguiente = (this.almacen.contadores.get(clave) ?? 0) + 1;
    this.almacen.contadores.set(clave, siguiente);
    return siguiente;
  }
}
