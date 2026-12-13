// Feature M2-018
import { SobreEventoInvalidoError } from '../../errors/error-dominio';
import { fechaLocal } from '../shared/fechas';
import { PATRON_UUID } from '../shared/sobre-evento';
import type { ESTADOS_AVISO_PENDIENTE } from './aviso-vacuna';

export type EstadoAvisoPendiente = (typeof ESTADOS_AVISO_PENDIENTE)[number];

export class ContactoCopiado {
  private constructor(
    readonly tutorId: string,
    readonly tutorNombre: string,
    readonly tutorEmail: string | null,
    readonly tutorTelefono: string | null,
    readonly aceptaRecordatorios: boolean,
  ) {}

  static de(tutor: Record<string, unknown>): ContactoCopiado {
    const { tutorId, nombre, aceptaRecordatorios, email, telefono } = tutor;
    if (typeof tutorId !== 'string' || !PATRON_UUID.test(tutorId)) {
      throw new SobreEventoInvalidoError('tutor.tutorId debe ser un UUID.');
    }
    if (typeof nombre !== 'string' || nombre.trim() === '') {
      throw new SobreEventoInvalidoError('tutor.nombre debe ser un texto no vacío.');
    }
    if (typeof aceptaRecordatorios !== 'boolean') {
      throw new SobreEventoInvalidoError('tutor.aceptaRecordatorios debe ser booleano.');
    }
    return new ContactoCopiado(
      tutorId,
      nombre,
      textoOpcional(email, 'tutor.email'),
      textoOpcional(telefono, 'tutor.telefono'),
      aceptaRecordatorios,
    );
  }

  estadoDeAviso(
    aviso: { estado: EstadoAvisoPendiente; fechaEnvio: string; zonaHoraria: string },
    ahora: Date,
  ): EstadoAvisoPendiente {
    if (!this.aceptaRecordatorios) return 'SIN_AUTORIZACION';
    if (
      aviso.estado === 'SIN_AUTORIZACION' &&
      aviso.fechaEnvio >= fechaLocal(ahora, aviso.zonaHoraria)
    ) {
      return 'PROGRAMADO';
    }
    return aviso.estado;
  }
}

function textoOpcional(valor: unknown, campo: string): string | null {
  if (valor == null) return null;
  if (typeof valor !== 'string') {
    throw new SobreEventoInvalidoError(`${campo} debe ser texto si está presente.`);
  }
  return valor.trim() || null;
}
