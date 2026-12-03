// Feature M1-012
// Lo que M1-012 aporta a la finalización de la atención (puerto de extensión de M1-009, regla 9 del
// plan de plataforma): `ReglaConsentimientoRequerido` (FR-002, BR-001, SC-001). ANTES de congelar
// precios, si algún servicio de la atención requiere consentimiento (`requiereConsentimiento` de la
// línea, copiado del catálogo de M1-002; no el tipo de atención) y la atención no tiene al menos un
// consentimiento registrado, se rechaza con `CONSENTIMIENTO_REQUERIDO` y no cambia nada. No es un
// efecto: firmar no publica ningún aviso.
import { ConsentimientoRequeridoError } from '../../../domain/errors/consentimiento-requerido.error';
import type { ContextoFinalizacionAtencion } from '../../../domain/model/clinica/contexto-finalizacion-atencion';
import type { ReglaFinalizacionAtencion } from '../../../domain/ports/out/clinica/extensiones-finalizacion-atencion.port';
import type { ConsentimientoRepositoryPort } from '../../../domain/ports/out/clinica/consentimiento.repository.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';

export class ReglaConsentimientoRequerido implements ReglaFinalizacionAtencion {
  constructor(private readonly consentimientos: ConsentimientoRepositoryPort) {}

  async verificar(contexto: ContextoFinalizacionAtencion, tx: ContextoTransaccion): Promise<void> {
    // BR-001: se exige por servicio. Sin ningún servicio que lo requiera no hay nada que comprobar.
    if (!contexto.servicios.some((linea) => linea.requiereConsentimiento)) return;
    const { clinicaId, id } = contexto.atencion;
    if ((await this.consentimientos.contarPorAtencion(clinicaId, id, tx)) === 0) {
      throw new ConsentimientoRequeridoError();
    }
  }
}
