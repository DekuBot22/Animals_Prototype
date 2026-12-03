// Feature M1-011
// Lo que M1-011 aporta a la finalización de la atención (puertos de extensión de M1-009, regla 9 del
// plan de plataforma):
//  - `ReglaRecetaConAlMenosUnItem`: ANTES de congelar precios, si la atención tiene receta debe traer
//    al menos un medicamento (`RECETA_SIN_ITEMS`) y el veterinario debe tener tarjeta profesional.
//    Sin receta no hay nada que validar.
//  - `EmitirRecetaAlFinalizar`: DESPUÉS, dentro de la misma transacción, si hay receta: toma el
//    consecutivo (`RX-000045`, contador transaccional sin huecos, NFR-001), la pasa a EMITIDA con su
//    instante y su vencimiento y escribe `RECETA_EMITIDA` en el outbox (FR-003, SC-001). Si algo
//    falla, la finalización completa se revierte: ni consecutivo gastado ni aviso sin receta.
import { VersionEnConflictoError } from '../../../domain/errors/error-dominio';
import { RecetaSinItemsError } from '../../../domain/errors/receta-sin-items.error';
import type { ContextoFinalizacionAtencion } from '../../../domain/model/clinica/contexto-finalizacion-atencion';
import {
  datosDeRecetaEmitida,
  PREFIJO_RECETA,
  TIPO_CONSECUTIVO_RECETA,
} from '../../../domain/model/clinica/receta';
import type {
  EfectoFinalizacionAtencion,
  ReglaFinalizacionAtencion,
} from '../../../domain/ports/out/clinica/extensiones-finalizacion-atencion.port';
import type { RecetaEventosPort } from '../../../domain/ports/out/clinica/receta-eventos.port';
import type { RecetaItemRepositoryPort } from '../../../domain/ports/out/clinica/receta-item.repository.port';
import type { RecetaRepositoryPort } from '../../../domain/ports/out/clinica/receta.repository.port';
import {
  formatearConsecutivo,
  type ConsecutivoPort,
} from '../../../domain/ports/out/consecutivo.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';
import { exigirTarjetaProfesional } from './emitir-receta.service';

export class ReglaRecetaConAlMenosUnItem implements ReglaFinalizacionAtencion {
  constructor(
    private readonly recetas: RecetaRepositoryPort,
    private readonly items: RecetaItemRepositoryPort,
  ) {}

  async verificar(contexto: ContextoFinalizacionAtencion, tx: ContextoTransaccion): Promise<void> {
    const { clinicaId, id } = contexto.atencion;
    const receta = await this.recetas.buscarPorAtencion(clinicaId, id, tx);
    if (!receta) return;
    if ((await this.items.listarPorReceta(clinicaId, receta.id, tx)).length === 0) {
      throw new RecetaSinItemsError();
    }
    exigirTarjetaProfesional(contexto.actor);
  }
}

export class EmitirRecetaAlFinalizar implements EfectoFinalizacionAtencion {
  constructor(
    private readonly recetas: RecetaRepositoryPort,
    private readonly items: RecetaItemRepositoryPort,
    private readonly consecutivo: ConsecutivoPort,
    private readonly eventos: RecetaEventosPort,
  ) {}

  async aplicar(contexto: ContextoFinalizacionAtencion, tx: ContextoTransaccion): Promise<void> {
    const { clinicaId, id } = contexto.atencion;
    const borrador = await this.recetas.buscarPorAtencion(clinicaId, id, tx);
    if (!borrador) return;
    const items = await this.items.listarPorReceta(clinicaId, borrador.id, tx);
    const zona = contexto.actor.zonaHoraria;
    // El consecutivo se toma solo cuando hay receta que emitir, en la transacción de la finalización.
    const numero = await this.consecutivo.siguiente(clinicaId, TIPO_CONSECUTIVO_RECETA, tx);
    const emitida = borrador
      .conItems(items)
      .emitir(
        formatearConsecutivo(PREFIJO_RECETA, numero),
        contexto.ahora,
        zona,
        exigirTarjetaProfesional(contexto.actor),
      );
    if (!(await this.recetas.emitir(emitida, contexto.actor.usuarioId, tx))) {
      throw new VersionEnConflictoError();
    }
    await this.eventos.recetaEmitida(
      datosDeRecetaEmitida(emitida, contexto.mascota, contexto.especieCodigo, contexto.tutor, zona),
      contexto.ahora,
      tx,
    );
  }
}
