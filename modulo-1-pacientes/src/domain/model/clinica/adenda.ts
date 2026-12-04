// Feature M1-014
// Adenda (entidad «Adenda»): aclaración o corrección que un veterinario agrega a una atención ya
// FINALIZADA, con su autor y la hora de la base de datos (FR-002). Es inmutable de origen (FR-003): la
// clase solo tiene campos de lectura y no hay ninguna operación que la cambie ni la borre; la atención
// original nunca se modifica (BR-001). El texto tiene de 10 a 2000 caracteres (FR-001) contados sin los
// espacios de los extremos, y se guarda recortado.
import { DatosInvalidosError } from '../../errors/error-dominio';

export const LARGO_MINIMO_ADENDA = 10;
export const LARGO_MAXIMO_ADENDA = 2000;

/** Lo que se pide guardar: la hora la pone la base de datos al insertar. */
export interface NuevaAdenda {
  id: string;
  clinicaId: string;
  atencionId: string;
  texto: string;
  autorId: string;
  autorNombre: string;
}

export class Adenda {
  readonly id: string;
  readonly clinicaId: string;
  readonly atencionId: string;
  readonly texto: string;
  readonly autorId: string;
  readonly autorNombre: string;
  /** La hora de la base de datos al guardarla. */
  readonly creadaEn: Date;

  constructor(datos: NuevaAdenda & { creadaEn: Date }) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.atencionId = datos.atencionId;
    this.texto = datos.texto;
    this.autorId = datos.autorId;
    this.autorNombre = datos.autorNombre;
    this.creadaEn = datos.creadaEn;
  }
}

/** FR-001: texto de 10 a 2000 caracteres (sin contar los espacios de los extremos). */
export function validarTextoDeAdenda(texto: unknown): string {
  const problema = (mensaje: string) =>
    new DatosInvalidosError([{ campo: 'texto', problema: mensaje }]);
  if (typeof texto !== 'string') throw problema('Es obligatorio y debe ser texto');
  const limpio = texto.trim();
  const largo = Array.from(limpio).length;
  if (largo < LARGO_MINIMO_ADENDA || largo > LARGO_MAXIMO_ADENDA) {
    throw problema(`Debe tener entre ${LARGO_MINIMO_ADENDA} y ${LARGO_MAXIMO_ADENDA} caracteres`);
  }
  return limpio;
}
