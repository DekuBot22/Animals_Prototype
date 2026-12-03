// Feature M1-011
// Dobles en memoria del acceso a datos de recetas e ítems. Reproducen lo que hace la base: filtro por
// clínica, el índice único `(clinica_id, atencion_id)` y `(clinica_id, codigo)`, el control de versión
// y el estado BORRADOR en el `where`, el borrado en cascada con el borrador de la atención y el
// rollback de la transacción (`guardar`).
import { VersionEnConflictoError } from '../../src/domain/errors/error-dominio';
import type { ItemReceta } from '../../src/domain/model/clinica/item-receta';
import { Receta } from '../../src/domain/model/clinica/receta';
import type { RecetaItemRepositoryPort } from '../../src/domain/ports/out/clinica/receta-item.repository.port';
import type { RecetaRepositoryPort } from '../../src/domain/ports/out/clinica/receta.repository.port';

export class AlmacenRecetas {
  recetas = new Map<string, Receta>();
  /** Ítems por receta, en el orden en que se escribieron. */
  items = new Map<string, ItemReceta[]>();
  /** Cuántas veces se escribió una receta (para probar que un rechazo no escribe nada). */
  escrituras = 0;
  /** Para probar la atomicidad: falla al emitir (después de tomar el consecutivo). */
  falloAlEmitir: Error | null = null;

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén. */
  guardar(): () => void {
    const recetas = new Map(this.recetas);
    const items = new Map<string, ItemReceta[]>([...this.items].map(([k, v]) => [k, [...v]]));
    return () => {
      this.recetas = recetas;
      this.items = items;
    };
  }

  /** ON DELETE CASCADE: la receta se va con el borrador de su atención. */
  alDescartarAtencion(atencionId: string): void {
    for (const [id, receta] of [...this.recetas]) {
      if (receta.atencionId === atencionId) {
        this.recetas.delete(id);
        this.items.delete(id);
      }
    }
  }
}

export class RecetasMemoria implements RecetaRepositoryPort {
  constructor(private readonly almacen: AlmacenRecetas) {}

  async buscarPorAtencion(clinicaId: string, atencionId: string): Promise<Receta | null> {
    return (
      [...this.almacen.recetas.values()].find(
        (r) => r.clinicaId === clinicaId && r.atencionId === atencionId,
      ) ?? null
    );
  }

  async buscar(clinicaId: string, recetaId: string): Promise<Receta | null> {
    const r = this.almacen.recetas.get(recetaId);
    return r && r.clinicaId === clinicaId ? r : null;
  }

  async crear(receta: Receta): Promise<void> {
    const repetida = [...this.almacen.recetas.values()].some(
      (r) => r.clinicaId === receta.clinicaId && r.atencionId === receta.atencionId,
    );
    if (repetida) throw new VersionEnConflictoError();
    this.almacen.escrituras += 1;
    this.almacen.recetas.set(receta.id, receta);
  }

  async guardarBorrador(receta: Receta): Promise<boolean> {
    const actual = this.almacen.recetas.get(receta.id);
    if (
      !actual ||
      actual.clinicaId !== receta.clinicaId ||
      actual.version !== receta.version ||
      actual.estado !== 'BORRADOR'
    ) {
      return false;
    }
    this.almacen.escrituras += 1;
    this.almacen.recetas.set(receta.id, new Receta({ ...receta, version: actual.version + 1 }));
    return true;
  }

  async emitir(receta: Receta): Promise<boolean> {
    if (this.almacen.falloAlEmitir) throw this.almacen.falloAlEmitir;
    const actual = this.almacen.recetas.get(receta.id);
    if (
      !actual ||
      actual.clinicaId !== receta.clinicaId ||
      actual.version !== receta.version ||
      actual.estado !== 'BORRADOR'
    ) {
      return false;
    }
    // Índice único (clinica_id, codigo).
    const repetido = [...this.almacen.recetas.values()].some(
      (r) => r.clinicaId === receta.clinicaId && r.codigo !== null && r.codigo === receta.codigo,
    );
    if (repetido) throw new Error('Índice único uq_receta_clinica_codigo violado');
    this.almacen.escrituras += 1;
    this.almacen.recetas.set(receta.id, new Receta({ ...receta, version: actual.version + 1 }));
    return true;
  }

  async eliminarBorrador(clinicaId: string, atencionId: string): Promise<boolean> {
    const receta = [...this.almacen.recetas.values()].find(
      (r) => r.clinicaId === clinicaId && r.atencionId === atencionId && r.estado === 'BORRADOR',
    );
    if (!receta) return false;
    this.almacen.escrituras += 1;
    this.almacen.recetas.delete(receta.id);
    this.almacen.items.delete(receta.id);
    return true;
  }
}

export class RecetaItemsMemoria implements RecetaItemRepositoryPort {
  constructor(private readonly almacen: AlmacenRecetas) {}

  async listarPorReceta(clinicaId: string, recetaId: string): Promise<ItemReceta[]> {
    return (this.almacen.items.get(recetaId) ?? []).filter((i) => i.clinicaId === clinicaId);
  }

  async reemplazar(
    clinicaId: string,
    recetaId: string,
    items: readonly ItemReceta[],
  ): Promise<void> {
    const receta = this.almacen.recetas.get(recetaId);
    if (!receta || receta.clinicaId !== clinicaId || receta.estado !== 'BORRADOR') {
      throw new Error('La receta no es un borrador');
    }
    this.almacen.items.set(recetaId, [...items]);
  }
}
