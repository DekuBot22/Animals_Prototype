// Feature M2-018
import type { EstadoAvisoPendiente } from '../../../model/recordatorios/contacto-copiado';
import type { ActualizacionContactoTutor } from '../../in/recordatorios/actualizar-contacto-del-tutor.use-case';
import type { ContextoTransaccion } from '../transaccion.port';

export interface AvisoPendienteParaContacto {
  id: string;
  estado: EstadoAvisoPendiente;
  fechaEnvio: string;
  zonaHoraria: string;
}

export interface ContactoCopiadoRepositoryPort {
  bloquearCitas(
    datos: ActualizacionContactoTutor,
    ahora: Date,
    tx: ContextoTransaccion,
  ): Promise<string[]>;
  bloquearAvisos(
    datos: ActualizacionContactoTutor,
    tx: ContextoTransaccion,
  ): Promise<AvisoPendienteParaContacto[]>;
  actualizarCitas(
    datos: ActualizacionContactoTutor,
    ids: string[],
    tx: ContextoTransaccion,
  ): Promise<void>;
  actualizarAvisos(
    datos: ActualizacionContactoTutor,
    ids: string[],
    estado: EstadoAvisoPendiente,
    ahora: Date,
    tx: ContextoTransaccion,
  ): Promise<void>;
}

export const CONTACTO_COPIADO_REPOSITORY = Symbol('CONTACTO_COPIADO_REPOSITORY');
