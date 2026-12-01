// Feature M1-001
// Especie de la clínica (FR-002, FR-004): código estable (el que viaja en los eventos) y nombre
// editable. Nunca se borra (BR-002): se desactiva y se reactiva. Inmutable: cada cambio devuelve
// una especie nueva; `version` es la leída y el acceso a datos la incrementa al guardar.
import { DatosInvalidosError } from '../../errors/error-dominio';
import { nombreDeCatalogoValido } from './nombre-catalogo';

export const PATRON_CODIGO_ESPECIE = /^[A-Z_]{3,20}$/;

/** FR-001: lo que se siembra la primera vez que una clínica usa M1 (editable después). */
export const ESPECIES_POR_DEFECTO: ReadonlyArray<{ codigo: string; nombre: string }> = [
  { codigo: 'CANINO', nombre: 'Canino' },
  { codigo: 'FELINO', nombre: 'Felino' },
  { codigo: 'AVE', nombre: 'Ave' },
  { codigo: 'ROEDOR', nombre: 'Roedor' },
  { codigo: 'REPTIL', nombre: 'Reptil' },
  { codigo: 'OTRO', nombre: 'Otro' },
];

export interface DatosEspecie {
  id: string;
  clinicaId: string;
  codigo: string;
  nombre: string;
  activa: boolean;
  version: number;
}

export interface NuevaEspecie {
  id: string;
  clinicaId: string;
  codigo: string;
  nombre: string;
}

export class Especie {
  readonly id: string;
  readonly clinicaId: string;
  readonly codigo: string;
  readonly nombre: string;
  readonly activa: boolean;
  readonly version: number;

  constructor(datos: DatosEspecie) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.codigo = datos.codigo;
    this.nombre = datos.nombre;
    this.activa = datos.activa;
    this.version = datos.version;
  }

  static crear(nueva: NuevaEspecie): Especie {
    const codigo = nueva.codigo?.trim() ?? '';
    if (!PATRON_CODIGO_ESPECIE.test(codigo)) {
      throw new DatosInvalidosError([
        {
          campo: 'codigo',
          problema: 'El código debe tener de 3 a 20 letras mayúsculas o guiones bajos',
        },
      ]);
    }
    return new Especie({
      id: nueva.id,
      clinicaId: nueva.clinicaId,
      codigo,
      nombre: nombreDeCatalogoValido(nueva.nombre),
      activa: true,
      version: 1,
    });
  }

  /** Renombra y/o activa o desactiva. El código nunca cambia. */
  conDatos(cambios: { nombre: string; activa: boolean }): Especie {
    return new Especie({
      ...this,
      nombre: nombreDeCatalogoValido(cambios.nombre),
      activa: cambios.activa,
    });
  }
}
