// Feature M2-016
import { fechaLocal, inicioDelDiaLocal } from '../shared/fechas';

export const ESTADOS_AVISO_PENDIENTE = ['PROGRAMADO', 'SIN_AUTORIZACION'] as const;

export interface DatosAvisoVacuna {
  clinicaId: string;
  sedeId: string;
  aplicacionId: string;
  aplicadaEn: Date;
  mascotaId: string;
  mascotaNombre: string;
  tutorId: string;
  tutorNombre: string;
  tutorEmail: string | null;
  tutorTelefono: string | null;
  aceptaRecordatorios: boolean;
  contactoActualizadoEn: Date;
  vacunaNombre: string;
  dosisCodigo: string;
  dosisNombre: string;
  proximaDosisFecha: string;
  zonaHoraria: string;
}

export interface AvisoVacuna extends DatosAvisoVacuna {
  fechaEnvio: string;
  estado: (typeof ESTADOS_AVISO_PENDIENTE)[number];
}

export function calcularFechaEnvio(proximaDosisFecha: string, ahora: Date, zona: string): string {
  const anticipada = inicioDelDiaLocal(proximaDosisFecha, 'UTC');
  anticipada.setUTCDate(anticipada.getUTCDate() - 7);
  const fechaAnticipada = anticipada.toISOString().slice(0, 10);
  const hoy = fechaLocal(ahora, zona);
  return fechaAnticipada < hoy ? hoy : fechaAnticipada;
}

export function crearAvisoVacuna(datos: DatosAvisoVacuna, ahora: Date): AvisoVacuna {
  return {
    ...datos,
    fechaEnvio: calcularFechaEnvio(datos.proximaDosisFecha, ahora, datos.zonaHoraria),
    estado: datos.aceptaRecordatorios ? 'PROGRAMADO' : 'SIN_AUTORIZACION',
  };
}
