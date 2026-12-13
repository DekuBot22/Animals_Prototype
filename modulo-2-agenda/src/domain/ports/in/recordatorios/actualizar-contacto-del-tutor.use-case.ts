// Feature M2-018
import type { ContactoCopiado } from '../../../model/recordatorios/contacto-copiado';
import type { ContextoTransaccion } from '../../out/transaccion.port';

export type ActualizacionContactoTutor = {
  clinicaId: string;
  actualizadoEn: Date;
  contacto: ContactoCopiado;
} & ({ motivo: 'DATOS_DE_CONTACTO' } | { motivo: 'CAMBIO_DE_TUTOR'; mascotaId: string });

export interface ActualizarContactoDelTutorUseCase {
  actualizar(datos: ActualizacionContactoTutor, tx: ContextoTransaccion): Promise<void>;
}

export const ACTUALIZAR_CONTACTO_DEL_TUTOR = Symbol('ACTUALIZAR_CONTACTO_DEL_TUTOR');
