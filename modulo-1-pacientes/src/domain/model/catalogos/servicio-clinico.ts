// Feature M1-002
// Servicio clínico del catálogo (FR-001, FR-002): lo que la clínica ofrece y cobra. M1 es el único
// dueño de su precio (BR-001). Nunca se borra (BR-002): se archiva, y archivar es definitivo. El
// código no cambia después de creado. Inmutable: cada cambio devuelve un servicio nuevo; `version`
// es la leída y el acceso a datos la incrementa al guardar.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { nombreDeCatalogoValido } from './nombre-catalogo';
import { PrecioBase } from './precio-base';
import { PreciosPorTamano } from './precios-por-tamano';

export const CATEGORIAS_DE_SERVICIO = [
  'CONSULTA',
  'URGENCIA',
  'VACUNACION',
  'PROCEDIMIENTO',
  'CIRUGIA',
  'LABORATORIO',
  'IMAGENES',
  'PELUQUERIA',
  'OTRO',
] as const;
export type CategoriaDeServicio = (typeof CATEGORIAS_DE_SERVICIO)[number];

export const CATEGORIAS_DE_IMPUESTO = ['GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO'] as const;
export type CategoriaDeImpuesto = (typeof CATEGORIAS_DE_IMPUESTO)[number];

export const PATRON_CODIGO_SERVICIO = /^[A-Z0-9-]{2,20}$/;
export const DURACION_MINIMA_MIN = 5;
export const DURACION_MAXIMA_MIN = 480;
export const PASO_DE_DURACION_MIN = 5;

/** Lo que el administrador escribe de un servicio (todo menos el código, que no cambia). */
export interface DatosEditablesDeServicio {
  nombre: unknown;
  categoria: unknown;
  duracionMin: unknown;
  agendable: unknown;
  requiereConsentimiento?: unknown;
  precioBase: unknown;
  preciosPorTamano?: unknown;
  categoriaImpuesto: unknown;
}

export interface NuevoServicio extends DatosEditablesDeServicio {
  id: string;
  clinicaId: string;
  codigo: unknown;
}

export interface DatosServicio {
  id: string;
  clinicaId: string;
  codigo: string;
  nombre: string;
  categoria: CategoriaDeServicio;
  duracionMin: number;
  agendable: boolean;
  requiereConsentimiento: boolean;
  precioBase: PrecioBase;
  preciosPorTamano: PreciosPorTamano;
  categoriaImpuesto: CategoriaDeImpuesto;
  activo: boolean;
  archivadoEn: Date | null;
  version: number;
  /** Nulo mientras el servicio no se ha guardado (lo pone la base). */
  actualizadoEn: Date | null;
}

type CamposEditables = Pick<
  DatosServicio,
  | 'nombre'
  | 'categoria'
  | 'duracionMin'
  | 'agendable'
  | 'requiereConsentimiento'
  | 'precioBase'
  | 'preciosPorTamano'
  | 'categoriaImpuesto'
>;

function esUnoDe<T extends string>(lista: readonly T[], valor: unknown): valor is T {
  return typeof valor === 'string' && (lista as readonly string[]).includes(valor);
}

/** Valida y normaliza los campos editables; junta los errores de campo antes de lanzar. */
function validarEditables(entrada: DatosEditablesDeServicio): CamposEditables {
  // El precio se valida primero: su error propio es `PRECIO_INVALIDO` (400), no `DATOS_INVALIDOS`.
  const precioBase = PrecioBase.de(entrada.precioBase);
  const preciosPorTamano = PreciosPorTamano.de(entrada.preciosPorTamano);

  const detalles: DetalleError[] = [];
  let nombre = '';
  try {
    nombre = nombreDeCatalogoValido(entrada.nombre as string | undefined);
  } catch (error) {
    if (error instanceof DatosInvalidosError) detalles.push(...(error.detalles ?? []));
    else throw error;
  }
  if (!esUnoDe(CATEGORIAS_DE_SERVICIO, entrada.categoria)) {
    detalles.push({
      campo: 'categoria',
      problema: `Use una de: ${CATEGORIAS_DE_SERVICIO.join(', ')}`,
    });
  }
  const duracion = entrada.duracionMin;
  if (
    typeof duracion !== 'number' ||
    !Number.isInteger(duracion) ||
    duracion < DURACION_MINIMA_MIN ||
    duracion > DURACION_MAXIMA_MIN ||
    duracion % PASO_DE_DURACION_MIN !== 0
  ) {
    detalles.push({
      campo: 'duracionMin',
      problema: `Debe estar entre ${DURACION_MINIMA_MIN} y ${DURACION_MAXIMA_MIN} minutos, en múltiplos de ${PASO_DE_DURACION_MIN}`,
    });
  }
  if (typeof entrada.agendable !== 'boolean') {
    detalles.push({ campo: 'agendable', problema: 'Debe ser verdadero o falso' });
  }
  if (
    entrada.requiereConsentimiento !== undefined &&
    typeof entrada.requiereConsentimiento !== 'boolean'
  ) {
    detalles.push({ campo: 'requiereConsentimiento', problema: 'Debe ser verdadero o falso' });
  }
  if (!esUnoDe(CATEGORIAS_DE_IMPUESTO, entrada.categoriaImpuesto)) {
    detalles.push({
      campo: 'categoriaImpuesto',
      problema: `Use una de: ${CATEGORIAS_DE_IMPUESTO.join(', ')}`,
    });
  }
  if (detalles.length > 0) throw new DatosInvalidosError(detalles);

  const categoria = entrada.categoria as CategoriaDeServicio;
  return {
    nombre,
    categoria,
    duracionMin: duracion as number,
    agendable: entrada.agendable as boolean,
    // Un servicio de cirugía nace marcado como «requiere consentimiento»; se puede cambiar.
    requiereConsentimiento:
      entrada.requiereConsentimiento === undefined
        ? categoria === 'CIRUGIA'
        : (entrada.requiereConsentimiento as boolean),
    precioBase,
    preciosPorTamano,
    categoriaImpuesto: entrada.categoriaImpuesto as CategoriaDeImpuesto,
  };
}

export class ServicioClinico {
  readonly id: string;
  readonly clinicaId: string;
  readonly codigo: string;
  readonly nombre: string;
  readonly categoria: CategoriaDeServicio;
  readonly duracionMin: number;
  readonly agendable: boolean;
  readonly requiereConsentimiento: boolean;
  readonly precioBase: PrecioBase;
  readonly preciosPorTamano: PreciosPorTamano;
  readonly categoriaImpuesto: CategoriaDeImpuesto;
  readonly activo: boolean;
  readonly archivadoEn: Date | null;
  readonly version: number;
  readonly actualizadoEn: Date | null;

  constructor(datos: DatosServicio) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.codigo = datos.codigo;
    this.nombre = datos.nombre;
    this.categoria = datos.categoria;
    this.duracionMin = datos.duracionMin;
    this.agendable = datos.agendable;
    this.requiereConsentimiento = datos.requiereConsentimiento;
    this.precioBase = datos.precioBase;
    this.preciosPorTamano = datos.preciosPorTamano;
    this.categoriaImpuesto = datos.categoriaImpuesto;
    this.activo = datos.activo;
    this.archivadoEn = datos.archivadoEn;
    this.version = datos.version;
    this.actualizadoEn = datos.actualizadoEn;
  }

  static crear(nuevo: NuevoServicio): ServicioClinico {
    const campos = validarEditables(nuevo);
    const codigo = typeof nuevo.codigo === 'string' ? nuevo.codigo.trim() : '';
    if (!PATRON_CODIGO_SERVICIO.test(codigo)) {
      throw new DatosInvalidosError([
        {
          campo: 'codigo',
          problema: 'El código debe tener de 2 a 20 letras mayúsculas, dígitos o guiones',
        },
      ]);
    }
    return new ServicioClinico({
      id: nuevo.id,
      clinicaId: nuevo.clinicaId,
      codigo,
      ...campos,
      activo: true,
      archivadoEn: null,
      version: 1,
      actualizadoEn: null,
    });
  }

  /** Reemplaza todos los campos editables (PUT completo); el código y el estado no cambian. */
  conDatos(cambios: DatosEditablesDeServicio): ServicioClinico {
    return new ServicioClinico({ ...this, ...validarEditables(cambios) });
  }

  /** FR-003: ¿el precio base o algún precio por tamaño es distinto del de `otro`? */
  cambioElPrecioRespectoDe(otro: ServicioClinico): boolean {
    return (
      !this.precioBase.igual(otro.precioBase) || !this.preciosPorTamano.igual(otro.preciosPorTamano)
    );
  }

  /** BR-002: archivar es definitivo y no borra; un servicio archivado no se agenda ni se aplica. */
  archivar(ahora: Date): ServicioClinico {
    return new ServicioClinico({ ...this, activo: false, archivadoEn: ahora });
  }

  get archivado(): boolean {
    return this.archivadoEn !== null;
  }

  /** FR-005: el precio que se congela en una atención para una mascota de ese tamaño. */
  resolverPrecio(tamano?: string | null): PrecioBase {
    return this.preciosPorTamano.resolverPrecio(this.precioBase, tamano);
  }
}
