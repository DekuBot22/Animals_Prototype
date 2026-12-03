// Feature M1-011
// La receta en el detalle de la atención (`GET /api/atenciones/{id}`, «Detalle con líneas, receta...»
// de M1-009): M1-009 no conoce la receta; M1-011 se registra como complemento de detalle y agrega el
// campo `receta` (la receta en borrador o la emitida, o `null` si la atención no tiene).
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import type { ComplementoDeDetalleDeAtencion } from '../../../domain/ports/out/clinica/extensiones-finalizacion-atencion.port';
import type { RecetaItemRepositoryPort } from '../../../domain/ports/out/clinica/receta-item.repository.port';
import type { RecetaRepositoryPort } from '../../../domain/ports/out/clinica/receta.repository.port';
import { vistaDeReceta } from './emitir-receta.service';

export class RecetaEnDetalleDeAtencion implements ComplementoDeDetalleDeAtencion {
  readonly campo = 'receta';

  constructor(
    private readonly recetas: RecetaRepositoryPort,
    private readonly items: RecetaItemRepositoryPort,
  ) {}

  async cargar(clinicaId: string, atencionId: string, actor: UsuarioAutenticado) {
    const receta = await this.recetas.buscarPorAtencion(clinicaId, atencionId);
    if (!receta) return null;
    const items = await this.items.listarPorReceta(clinicaId, receta.id);
    return vistaDeReceta(receta.conItems(items), actor.zonaHoraria);
  }
}
