// Feature M3-009
import { logico, objeto, opcion, texto, uuid } from '../shared/campos-contrato';

const documentos = ['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'] as const;

export interface DatosAdquiriente {
  tutorId: string;
  tipoDocumento: (typeof documentos)[number];
  numeroDocumento: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  aceptaRecordatorios: boolean;
}
function textoONulo(valor: unknown, campo: string): string | null {
  return valor === null ? null : texto(valor, campo);
}
export function datosAdquirienteDesde(valor: unknown): DatosAdquiriente {
  const tutor = objeto(valor, 'tutor');
  return {
    tutorId: uuid(tutor.tutorId, 'tutorId'),
    tipoDocumento: opcion(tutor.tipoDocumento, documentos, 'tipoDocumento'),
    numeroDocumento: texto(tutor.numeroDocumento, 'numeroDocumento'),
    nombre: texto(tutor.nombre, 'nombre'),
    email: textoONulo(tutor.email, 'email'),
    telefono: textoONulo(tutor.telefono, 'telefono'),
    direccion: textoONulo(tutor.direccion, 'direccion'),
    ciudad: textoONulo(tutor.ciudad, 'ciudad'),
    aceptaRecordatorios: logico(tutor.aceptaRecordatorios, 'aceptaRecordatorios'),
  };
}
