// Feature M1-012
// Los consentimientos en el detalle de la atención (`GET /api/atenciones/{id}`): M1-009 no los conoce;
// M1-012 se registra como complemento de detalle (como M1-011 con la receta) y agrega el campo
// `consentimientos`: la lista de los firmados (vacía si no hay), sin la imagen de la firma.
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import type { ComplementoDeDetalleDeAtencion } from '../../../domain/ports/out/clinica/extensiones-finalizacion-atencion.port';
import type { ConsentimientoRepositoryPort } from '../../../domain/ports/out/clinica/consentimiento.repository.port';
import { vistaDeConsentimiento } from './firmar-consentimiento-informado.service';

export class ConsentimientosEnDetalleDeAtencion implements ComplementoDeDetalleDeAtencion {
  readonly campo = 'consentimientos';

  constructor(private readonly consentimientos: ConsentimientoRepositoryPort) {}

  async cargar(clinicaId: string, atencionId: string, actor: UsuarioAutenticado) {
    const firmados = await this.consentimientos.listarPorAtencion(clinicaId, atencionId);
    return firmados.map((c) => vistaDeConsentimiento(c, actor.zonaHoraria));
  }
}
