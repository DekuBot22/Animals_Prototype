// Feature M0-003
// Sede: lugar físico de la clínica, con nombre único (sin distinguir mayúsculas) y estado activo.
// Inmutable: cada cambio devuelve una sede nueva. Una sede nunca se borra (BR-002): solo se
// desactiva. Las fechas de auditoría no viven aquí: las pone la base de datos (FR-005).
import { DatosInvalidosError } from '../../errors/error-dominio';

export interface DatosSede {
  id: string;
  clinicaId: string;
  nombre: string;
  direccion: string | null;
  ciudad: string | null;
  telefono: string | null;
  activa: boolean;
  /** Versión leída; el acceso a datos la incrementa al guardar (control de concurrencia). */
  version: number;
}

export interface NuevaSede {
  id: string;
  clinicaId: string;
  nombre: string;
  direccion?: string | null;
  ciudad?: string | null;
  telefono?: string | null;
}

export interface CambiosSede {
  nombre: string;
  direccion?: string | null;
  ciudad?: string | null;
  telefono?: string | null;
}

export const LARGO_MAXIMO_NOMBRE_SEDE = 100;

function textoONulo(valor: string | null | undefined): string | null {
  const limpio = valor?.trim() ?? '';
  return limpio === '' ? null : limpio;
}

function nombreValido(nombre: string | null | undefined): string {
  const limpio = nombre?.trim() ?? '';
  if (limpio === '') {
    throw new DatosInvalidosError([{ campo: 'nombre', problema: 'El nombre es obligatorio' }]);
  }
  if (limpio.length > LARGO_MAXIMO_NOMBRE_SEDE) {
    throw new DatosInvalidosError([
      { campo: 'nombre', problema: `Máximo ${LARGO_MAXIMO_NOMBRE_SEDE} caracteres` },
    ]);
  }
  return limpio;
}

/** Los nombres de sede se comparan sin distinguir mayúsculas ni espacios de los extremos. */
export function claveDeNombreDeSede(nombre: string): string {
  return nombre.trim().toLowerCase();
}

export class Sede {
  constructor(private readonly datos: DatosSede) {}

  /** US1: una sede nueva nace activa, con versión 1. */
  static crear(nueva: NuevaSede): Sede {
    return new Sede({
      id: nueva.id,
      clinicaId: nueva.clinicaId,
      nombre: nombreValido(nueva.nombre),
      direccion: textoONulo(nueva.direccion),
      ciudad: textoONulo(nueva.ciudad),
      telefono: textoONulo(nueva.telefono),
      activa: true,
      version: 1,
    });
  }

  get id(): string {
    return this.datos.id;
  }
  get clinicaId(): string {
    return this.datos.clinicaId;
  }
  get nombre(): string {
    return this.datos.nombre;
  }
  get direccion(): string | null {
    return this.datos.direccion;
  }
  get ciudad(): string | null {
    return this.datos.ciudad;
  }
  get telefono(): string | null {
    return this.datos.telefono;
  }
  get activa(): boolean {
    return this.datos.activa;
  }
  get version(): number {
    return this.datos.version;
  }

  /** `true` si las dos sedes se llaman igual sin distinguir mayúsculas. */
  tieneElMismoNombreQue(otroNombre: string): boolean {
    return claveDeNombreDeSede(this.datos.nombre) === claveDeNombreDeSede(otroNombre);
  }

  /** Reemplaza los datos editables (PUT): lo que no llega queda en blanco. */
  conDatos(cambios: CambiosSede): Sede {
    return new Sede({
      ...this.datos,
      nombre: nombreValido(cambios.nombre),
      direccion: textoONulo(cambios.direccion),
      ciudad: textoONulo(cambios.ciudad),
      telefono: textoONulo(cambios.telefono),
    });
  }

  /** Los datos históricos se conservan: solo cambia el estado. */
  desactivar(): Sede {
    return new Sede({ ...this.datos, activa: false });
  }

  reactivar(): Sede {
    return new Sede({ ...this.datos, activa: true });
  }
}
