// Feature M1-006
// Ficha resumida del paciente: mascota + tutor + alertas, de solo lectura (S-M1-01). Es lo que otros
// módulos consultan sin copiar datos clínicos ni personales (BR-001). NO lleva datos clínicos
// (atenciones, diagnósticos: FR-004). Se compone con lo que ya guardan M1-001, M1-003 y M1-004 y
// exige que todo sea de la misma clínica y que la mascota apunte a ese tutor y a esa especie: si no
// cuadra, se trata «como si no existiera» (SC-002) y nunca se mezclan datos de dos clínicas. Sin
// NestJS ni Prisma.
import { MascotaNoEncontradaError } from '../../errors/mascota-no-encontrada.error';
import type { Especie } from '../catalogos/especie';
import type { Raza } from '../catalogos/raza';
import type { TipoDeDocumento as TipoDocumento } from './documento-identidad';
import type { EstadoMascota, Mascota, Sexo, Tamano, TipoDeAlerta } from './mascota';
import type { Tutor } from './tutor';

/** Alerta de la ficha tal como la define el contrato S-M1-01: `{ tipo, texto }`. */
export interface AlertaDeFicha {
  tipo: TipoDeAlerta;
  texto: string;
}

export interface EspecieDeFicha {
  codigo: string;
  nombre: string;
}

/** Una fila de `GET /api/pacientes` (S-M1-01). */
export interface ResumenDePaciente {
  mascotaId: string;
  numeroHistoria: string;
  nombre: string;
  especie: EspecieDeFicha;
  raza: string | null;
  tamano: Tamano;
  estado: EstadoMascota;
  tutor: {
    tutorId: string;
    nombre: string;
    tipoDocumento: TipoDocumento;
    numeroDocumento: string;
    telefono: string | null;
  };
}

/** `GET /api/pacientes/{mascotaId}` (S-M1-01). */
export interface FichaPacienteVista {
  mascota: {
    mascotaId: string;
    numeroHistoria: string;
    nombre: string;
    especie: EspecieDeFicha;
    raza: string | null;
    sexo: Sexo;
    /** `YYYY-MM-DD`. */
    fechaNacimiento: string | null;
    tamano: Tamano;
    /** Texto decimal con 2 decimales (`"12.00"`), nunca un número flotante. */
    pesoKg: string | null;
    esterilizado: boolean;
    estado: EstadoMascota;
    alertas: AlertaDeFicha[];
  };
  tutor: {
    tutorId: string;
    nombre: string;
    tipoDocumento: TipoDocumento;
    numeroDocumento: string;
    telefono: string | null;
    email: string | null;
    aceptaRecordatorios: boolean;
  };
}

/** `GET /api/tutores/{tutorId}` (S-M1-01): lo que M3 necesita para facturar. */
export interface TutorFacturacionVista {
  tutorId: string;
  tipoDocumento: TipoDocumento;
  numeroDocumento: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  aceptaRecordatorios: boolean;
}

export class FichaResumidaPaciente {
  private constructor(
    readonly mascota: Mascota,
    readonly tutor: Tutor,
    readonly especie: Especie,
    readonly raza: Raza | null,
  ) {}

  /**
   * Junta la mascota con su tutor, su especie y su raza. Una mezcla de clínicas o una mascota que
   * no apunta a ese tutor, especie o raza lanza `MASCOTA_NO_ENCONTRADA` (no se expone nada).
   */
  static componer(
    mascota: Mascota,
    tutor: Tutor | null,
    especie: Especie | null,
    raza: Raza | null,
  ): FichaResumidaPaciente {
    const cuadra =
      tutor !== null &&
      especie !== null &&
      tutor.clinicaId === mascota.clinicaId &&
      tutor.id === mascota.tutorId &&
      especie.clinicaId === mascota.clinicaId &&
      especie.id === mascota.especieId &&
      (mascota.razaId === null
        ? raza === null
        : raza !== null &&
          raza.id === mascota.razaId &&
          raza.clinicaId === mascota.clinicaId &&
          raza.especieId === mascota.especieId);
    if (!cuadra) throw new MascotaNoEncontradaError();
    return new FichaResumidaPaciente(mascota, tutor, especie, raza);
  }

  /** FR-003: las alertas viajan con el contrato `{ tipo, texto }`. */
  get alertas(): AlertaDeFicha[] {
    return this.mascota.alertas.map((a) => ({ tipo: a.tipo, texto: a.descripcion }));
  }

  /** FR-004: solo estos datos salen; ninguno es clínico. */
  vista(): FichaPacienteVista {
    const m = this.mascota;
    const t = this.tutor;
    return {
      mascota: {
        mascotaId: m.id,
        numeroHistoria: m.numeroHistoria,
        nombre: m.nombre,
        especie: { codigo: this.especie.codigo, nombre: this.especie.nombre },
        raza: this.raza?.nombre ?? null,
        sexo: m.sexo,
        fechaNacimiento: m.fechaNacimiento,
        tamano: m.tamano,
        pesoKg: m.pesoKg,
        esterilizado: m.esterilizado,
        estado: m.estado,
        alertas: this.alertas,
      },
      tutor: {
        tutorId: t.id,
        nombre: t.nombre,
        tipoDocumento: t.documento.tipo,
        numeroDocumento: t.documento.numero,
        telefono: t.telefono,
        email: t.email,
        aceptaRecordatorios: t.aceptaRecordatorios,
      },
    };
  }
}

/** Datos de contacto y facturación del tutor (BR-001: M3 guarda solo una copia mínima). */
export function tutorParaFacturacion(t: Tutor): TutorFacturacionVista {
  return {
    tutorId: t.id,
    tipoDocumento: t.documento.tipo,
    numeroDocumento: t.documento.numero,
    nombre: t.nombre,
    email: t.email,
    telefono: t.telefono,
    direccion: t.direccion,
    ciudad: t.ciudad,
    aceptaRecordatorios: t.aceptaRecordatorios,
  };
}
