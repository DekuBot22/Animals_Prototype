// Feature M4-008
// Dobles en memoria de los puertos de recetas por dispensar: las pruebas unitarias y e2e no usan Prisma.
// Reproducen lo que hace la base: filtro por clínica, la PK = recetaId (un reenvío no se duplica ni
// siquiera entre clínicas), `INSERT ... ON CONFLICT DO NOTHING`, los ítems con su orden y sus únicos.
import { RecetaNoGuardableError } from '../../src/domain/errors/receta-no-guardable.error';
import type {
  ItemPorDispensar,
  RecetaDispensar,
} from '../../src/domain/model/dispensacion/receta-dispensar';
import type { RecetaItemPorDispensarRepositoryPort } from '../../src/domain/ports/out/dispensacion/receta-item-por-dispensar.repository.port';
import type { RecetaPorDispensarRepositoryPort } from '../../src/domain/ports/out/dispensacion/receta-por-dispensar.repository.port';

/** Receta guardada sin sus ítems (como la tabla). */
export type FilaReceta = Omit<RecetaDispensar, 'items' | 'itemsDispensables'>;

export class AlmacenRecetas {
  /** `recetaId` (PK) → receta. */
  recetas = new Map<string, FilaReceta>();
  items: ItemPorDispensar[] = [];
  /** Cuántos `agregar` de ítems fallan (para probar que la transacción deshace todo). */
  fallosDeItemsPendientes = 0;
  /** Si es true, `agregar` ítems lanza la violación permanente que el acceso a datos real traduce. */
  violacionPermanenteDeItems = false;
  /** Cuántas veces se intentó insertar una receta (para probar que un reenvío no llega a insertar). */
  insercionesIntentadas = 0;

  /** Para `TransaccionMemoria.registrar`: copia y restaura el almacén. */
  guardar(): () => void {
    const recetas = new Map(this.recetas);
    const items = [...this.items];
    return () => {
      this.recetas = recetas;
      this.items = items;
    };
  }

  itemsDe(recetaId: string): ItemPorDispensar[] {
    return this.items.filter((i) => i.recetaId === recetaId).sort((a, b) => a.orden - b.orden);
  }
}

export class RecetasPorDispensarMemoria implements RecetaPorDispensarRepositoryPort {
  constructor(private readonly almacen: AlmacenRecetas) {}

  async existe(clinicaId: string, recetaId: string): Promise<boolean> {
    return this.almacen.recetas.get(recetaId)?.clinicaId === clinicaId;
  }

  async insertarSiNoExiste(receta: RecetaDispensar): Promise<boolean> {
    this.almacen.insercionesIntentadas += 1;
    if (this.almacen.recetas.has(receta.id)) return false;
    const { items: _items, itemsDispensables: _dispensables, ...fila } = receta;
    this.almacen.recetas.set(receta.id, { ...fila, estado: receta.estado });
    return true;
  }
}

export class RecetaItemsPorDispensarMemoria implements RecetaItemPorDispensarRepositoryPort {
  constructor(private readonly almacen: AlmacenRecetas) {}

  async agregar(items: readonly ItemPorDispensar[]): Promise<void> {
    if (this.almacen.fallosDeItemsPendientes > 0) {
      this.almacen.fallosDeItemsPendientes -= 1;
      throw new Error('Falló el acceso a datos de ítems (simulado)');
    }
    if (this.almacen.violacionPermanenteDeItems) throw new RecetaNoGuardableError();
    // Lo que imponen la PK y los únicos con clínica de la tabla (el acceso a datos real los traduce a
    // RecetaNoGuardableError): PK `id`, (clínica, receta, itemId) y (clínica, receta, orden).
    const claves = new Set<string>();
    for (const i of [...this.almacen.items, ...items]) {
      for (const clave of [
        `id:${i.id}`,
        `item:${i.clinicaId}:${i.recetaId}:${i.itemId}`,
        `orden:${i.clinicaId}:${i.recetaId}:${i.orden}`,
      ]) {
        if (claves.has(clave)) throw new RecetaNoGuardableError();
        claves.add(clave);
      }
    }
    this.almacen.items.push(...items);
  }
}
