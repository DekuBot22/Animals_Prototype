// Feature M4-008
// Caso de uso «Registrar receta por dispensar» (US1, FR-001 a FR-003). Guarda la receta con sus ítems
// como «Pendiente». Idempotencia por `recetaId` además del inbox por `eventoId`: un reenvío con otro
// `eventoId` no duplica la receta ni sus ítems (la PK de la tabla lo garantiza aunque dos avisos lleguen
// a la vez). Cada ítem lleva PK propia generada por M4 y es único por (clínica, receta, itemId): el
// `itemId` de M1 puede repetirse entre recetas sin chocar. Un ítem sin `productoId`, o con uno que no
// existe en el catálogo de la clínica, se guarda «se compra afuera» y la receta nunca se frena por eso
// (SC-001). Un producto archivado sigue siendo dispensable (M4-009 decide si se puede
// entregar). No llama a ningún módulo por REST.
import { RecetaEnConflictoError } from '../../../domain/errors/receta-en-conflicto.error';
import {
  leerRecetaEmitida,
  RecetaDispensar,
} from '../../../domain/model/dispensacion/receta-dispensar';
import type {
  RegistrarRecetaPorDispensarUseCase,
  ResultadoDeRegistroDeReceta,
} from '../../../domain/ports/in/dispensacion/registrar-receta-por-dispensar.use-case';
import type { ProductoRepositoryPort } from '../../../domain/ports/out/catalogo/producto.repository.port';
import type { RecetaItemPorDispensarRepositoryPort } from '../../../domain/ports/out/dispensacion/receta-item-por-dispensar.repository.port';
import type { RecetaPorDispensarRepositoryPort } from '../../../domain/ports/out/dispensacion/receta-por-dispensar.repository.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';

export class RegistrarRecetaPorDispensarService implements RegistrarRecetaPorDispensarUseCase {
  constructor(
    private readonly productos: ProductoRepositoryPort,
    private readonly recetas: RecetaPorDispensarRepositoryPort,
    private readonly items: RecetaItemPorDispensarRepositoryPort,
    private readonly reloj: RelojPort,
    private readonly ids: GeneradorIdPort,
  ) {}

  async registrar(
    clinicaId: string,
    datos: unknown,
    tx: ContextoTransaccion,
  ): Promise<ResultadoDeRegistroDeReceta> {
    const lectura = leerRecetaEmitida(datos);
    const duplicada: ResultadoDeRegistroDeReceta = {
      recetaId: lectura.recetaId,
      yaRegistrada: true,
      items: 0,
      seCompranAfuera: 0,
    };

    // Primera revisión de idempotencia por la receta (barata): ya guardada, no se hace nada más.
    if (await this.recetas.existe(clinicaId, lectura.recetaId, tx)) return duplicada;

    // Qué productos del aviso existen en el catálogo de la clínica (activos o archivados).
    const delCatalogo = new Set<string>();
    const pedidos = new Set(
      lectura.items.map((i) => i.productoId).filter((id): id is string => id !== null),
    );
    for (const productoId of [...pedidos].sort()) {
      if ((await this.productos.buscar(clinicaId, productoId, tx)) !== null) {
        delCatalogo.add(productoId);
      }
    }

    const receta = RecetaDispensar.recibir(
      clinicaId,
      lectura,
      delCatalogo,
      this.reloj.ahora(),
      () => this.ids.nuevoId(),
    );

    // Segunda revisión, la definitiva: la inserción es «si no existe» sobre la PK = recetaId, así que
    // dos avisos simultáneos con distinto eventoId no duplican.
    if (!(await this.recetas.insertarSiNoExiste(receta, tx))) {
      // Ya existía. Si es de esta clínica es un reenvío; si no, el identificador es de otra clínica.
      if (await this.recetas.existe(clinicaId, lectura.recetaId, tx)) return duplicada;
      throw new RecetaEnConflictoError();
    }
    await this.items.agregar(receta.items, tx);
    return {
      recetaId: receta.id,
      yaRegistrada: false,
      items: receta.items.length,
      seCompranAfuera: receta.items.filter((i) => i.seCompraAfuera).length,
    };
  }
}
