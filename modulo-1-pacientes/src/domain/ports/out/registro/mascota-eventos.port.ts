// Feature M1-005
import type { MascotaInactivadaDatos } from '../../../model/registro/mascota-inactivada';
import type { ContextoTransaccion } from '../transaccion.port';

/** Eventos de mascotas que M1 publica. Se escriben en el outbox dentro de la transacción del cambio. */
export interface MascotaEventosPort {
  /** `MASCOTA_INACTIVADA` (`pacientes.mascota.inactivada`); `ocurridoEn` es el instante del registro. */
  mascotaInactivada(
    datos: MascotaInactivadaDatos,
    ocurridoEn: Date,
    tx: ContextoTransaccion,
  ): Promise<void>;
}

export const MASCOTA_EVENTOS_PORT = Symbol('MASCOTA_EVENTOS_PORT');
