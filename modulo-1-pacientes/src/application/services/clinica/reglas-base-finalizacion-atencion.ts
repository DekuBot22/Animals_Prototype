// Feature M1-009
// La regla y el efecto PROPIOS de M1-009 en la finalización, escritos con los mismos puertos que
// usan las extensiones (M1-010, M1-011, M1-012): la regla «al menos un servicio» (FR-004) y el
// efecto «publicar ATENCION_FINALIZADA» (FR-005, NFR-001: el aviso va en la misma transacción).
import { AtencionSinServiciosError } from '../../../domain/errors/atencion-sin-servicios.error';
import { datosDeAtencionFinalizada } from '../../../domain/model/clinica/atencion-finalizada';
import type { ContextoFinalizacionAtencion } from '../../../domain/model/clinica/contexto-finalizacion-atencion';
import type { AtencionEventosPort } from '../../../domain/ports/out/clinica/atencion-eventos.port';
import type {
  EfectoFinalizacionAtencion,
  ReglaFinalizacionAtencion,
} from '../../../domain/ports/out/clinica/extensiones-finalizacion-atencion.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';

/** FR-004: sin servicios no se finaliza (escenario «Sin servicios»). */
export class ReglaAlMenosUnServicio implements ReglaFinalizacionAtencion {
  async verificar(contexto: ContextoFinalizacionAtencion): Promise<void> {
    if (contexto.servicios.length === 0) throw new AtencionSinServiciosError();
  }
}

/** NFR-001: el aviso sale si y solo si la atención quedó finalizada (misma transacción). */
export class EfectoPublicarAtencionFinalizada implements EfectoFinalizacionAtencion {
  constructor(private readonly eventos: AtencionEventosPort) {}

  async aplicar(contexto: ContextoFinalizacionAtencion, tx: ContextoTransaccion): Promise<void> {
    await this.eventos.atencionFinalizada(
      datosDeAtencionFinalizada(contexto, contexto.actor.zonaHoraria),
      contexto.ahora,
      tx,
    );
  }
}
