// Feature M2-003
export const ESTADOS_MASCOTA = ['ACTIVA', 'FALLECIDA'] as const;
export const TAMANOS_MASCOTA = ['PEQUENO', 'MEDIANO', 'GRANDE', 'GIGANTE', 'NO_APLICA'] as const;
export const SEXOS_MASCOTA = ['MACHO', 'HEMBRA', 'DESCONOCIDO'] as const;
export const TIPOS_DOCUMENTO = ['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'] as const;
export const TIPOS_ALERTA = ['ALERGIA', 'CONDICION_CRONICA', 'COMPORTAMIENTO'] as const;

export type EstadoMascota = (typeof ESTADOS_MASCOTA)[number];

interface MascotaResumida {
  mascotaId: string;
  numeroHistoria: string;
  nombre: string;
  especie: { codigo: string; nombre: string };
  raza: string | null;
  tamano: (typeof TAMANOS_MASCOTA)[number];
  estado: EstadoMascota;
}

interface TutorResumido {
  tutorId: string;
  nombre: string;
  tipoDocumento: (typeof TIPOS_DOCUMENTO)[number];
  numeroDocumento: string;
  telefono: string | null;
}

export interface ResumenPaciente extends MascotaResumida {
  tutor: TutorResumido;
}

interface TutorDeFicha extends TutorResumido {
  email: string | null;
  aceptaRecordatorios: boolean;
}

export interface FichaPaciente {
  mascota: MascotaResumida & {
    sexo: (typeof SEXOS_MASCOTA)[number];
    fechaNacimiento: string | null;
    pesoKg: string | null;
    esterilizado: boolean;
    alertas: { tipo: (typeof TIPOS_ALERTA)[number]; texto: string }[];
  };
  tutor: TutorDeFicha;
}

export interface DatosTutor extends TutorDeFicha {
  direccion: string | null;
  ciudad: string | null;
}
