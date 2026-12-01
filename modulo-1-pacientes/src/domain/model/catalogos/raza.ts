// Feature M1-001
// Raza de una especie (FR-002, FR-004). Nunca se borra (BR-002): una raza desactivada no se ofrece
// para mascotas nuevas, pero las que ya la tienen la conservan. El nombre es único por especie sin
// distinguir mayúsculas: `claveDeNombreDeRaza` es la comparación.
import { nombreDeCatalogoValido } from './nombre-catalogo';

export interface DatosRaza {
  id: string;
  clinicaId: string;
  especieId: string;
  nombre: string;
  activa: boolean;
  version: number;
}

export interface NuevaRaza {
  id: string;
  clinicaId: string;
  especieId: string;
  nombre: string;
}

/** Los nombres de raza se comparan sin distinguir mayúsculas ni espacios de los extremos. */
export function claveDeNombreDeRaza(nombre: string): string {
  return nombre.trim().toLowerCase();
}

export class Raza {
  readonly id: string;
  readonly clinicaId: string;
  readonly especieId: string;
  readonly nombre: string;
  readonly activa: boolean;
  readonly version: number;

  constructor(datos: DatosRaza) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.especieId = datos.especieId;
    this.nombre = datos.nombre;
    this.activa = datos.activa;
    this.version = datos.version;
  }

  static crear(nueva: NuevaRaza): Raza {
    return new Raza({
      id: nueva.id,
      clinicaId: nueva.clinicaId,
      especieId: nueva.especieId,
      nombre: nombreDeCatalogoValido(nueva.nombre),
      activa: true,
      version: 1,
    });
  }

  conDatos(cambios: { nombre: string; activa: boolean }): Raza {
    return new Raza({
      ...this,
      nombre: nombreDeCatalogoValido(cambios.nombre),
      activa: cambios.activa,
    });
  }
}
