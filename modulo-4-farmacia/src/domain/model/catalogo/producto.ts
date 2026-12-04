// Feature M4-002
// Producto: lo que la farmacia guarda, entrega o vende. M4 es el único dueño de su precio (BR-001).
// Pertenece a una sola clínica, no se borra (se archiva) y su código es único en la clínica. Inmutable:
// cada cambio devuelve un producto nuevo; `version` es la leída y el acceso a datos la incrementa al
// guardar. El precio es un decimal exacto (`PrecioBase`, decimal.js), nunca un `number`.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { PrecioInvalidoError } from '../../errors/precio-invalido.error';
import { Decimales, esImporteTexto, formatearImporte } from '../shared/decimal-texto';

export const CATEGORIAS = ['MEDICAMENTO', 'VACUNA', 'INSUMO', 'ALIMENTO', 'ACCESORIO'] as const;
export const UNIDADES = [
  'UNIDAD',
  'TABLETA',
  'CAPSULA',
  'AMPOLLA',
  'FRASCO',
  'ML',
  'BOLSA',
  'CAJA',
  'SOBRE',
  'PIPETA',
  'DOSIS',
] as const;
export const CATEGORIAS_DE_IMPUESTO = ['GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO'] as const;
export const ESTADOS_DE_PRODUCTO = ['ACTIVO', 'ARCHIVADO'] as const;

export type Categoria = (typeof CATEGORIAS)[number];
export type Unidad = (typeof UNIDADES)[number];
export type CategoriaImpuesto = (typeof CATEGORIAS_DE_IMPUESTO)[number];
export type EstadoDeProducto = (typeof ESTADOS_DE_PRODUCTO)[number];

export const LARGO_MAXIMO_CODIGO = 40;
export const LARGO_MAXIMO_NOMBRE = 200;
export const LARGO_MAXIMO_PRESENTACION = 100;
export const PRECIO_MAXIMO = '9999999999.99';
const PATRON_CODIGO = /^[A-Z0-9][A-Z0-9._-]*$/;
const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Medicamento y vacuna siempre manejan lote (caso límite 1). */
export const manejaLoteSiempre = (categoria: Categoria): boolean =>
  categoria === 'MEDICAMENTO' || categoria === 'VACUNA';

/** El medicamento requiere receta por defecto; es editable (caso límite 1). */
export const requiereRecetaPorDefecto = (categoria: Categoria): boolean =>
  categoria === 'MEDICAMENTO';

/** Precio base: decimal exacto >= 0 con máximo 2 decimales. */
export class PrecioBase {
  private constructor(private readonly valor: InstanceType<typeof Decimales>) {}

  /** Lo que llega de afuera: texto decimal; cualquier otra cosa es `PRECIO_INVALIDO`. */
  static desde(entrada: unknown): PrecioBase {
    if (!esPrecioValido(entrada)) throw new PrecioInvalidoError();
    return new PrecioBase(new Decimales(entrada));
  }

  static desdeGuardado(texto: string): PrecioBase {
    return new PrecioBase(new Decimales(texto));
  }

  /** `"1200.00"`: siempre 2 decimales. */
  get texto(): string {
    return formatearImporte(this.valor);
  }

  igual(otro: PrecioBase): boolean {
    return this.valor.eq(otro.valor);
  }
}

export function esPrecioValido(entrada: unknown): entrada is string {
  return esImporteTexto(entrada) && new Decimales(entrada).lte(PRECIO_MAXIMO);
}

/** Lo que el administrador escribe de un producto. Todo llega sin validar. */
export interface DatosEditablesDeProducto {
  nombre: unknown;
  presentacion: unknown;
  categoria: unknown;
  unidad: unknown;
  /** Ausente = el valor por defecto de la categoría (al crear) o el actual (al editar). */
  requiereReceta?: unknown;
  facturableEnAtencion: unknown;
  /** Ausente = el valor que impone la categoría o el actual (al editar). */
  manejaLote?: unknown;
  precioBase: unknown;
  categoriaImpuesto: unknown;
  proveedorPreferidoId?: unknown;
}

export interface NuevoProducto extends DatosEditablesDeProducto {
  id: string;
  clinicaId: string;
  codigo: unknown;
}

export interface DatosProducto {
  id: string;
  clinicaId: string;
  codigo: string;
  nombre: string;
  presentacion: string;
  categoria: Categoria;
  unidad: Unidad;
  requiereReceta: boolean;
  facturableEnAtencion: boolean;
  manejaLote: boolean;
  precioBase: PrecioBase;
  categoriaImpuesto: CategoriaImpuesto;
  proveedorPreferidoId: string | null;
  estado: EstadoDeProducto;
  version: number;
  actualizadoEn: Date | null;
}

/** Una fila del historial: el precio y la categoría de impuesto antes y después (FR-003). */
export interface CambioDePrecio {
  id: string;
  clinicaId: string;
  productoId: string;
  /** Nulos en la primera fila (el alta). */
  precioAnterior: string | null;
  precioNuevo: string;
  categoriaAnterior: CategoriaImpuesto | null;
  categoriaNueva: CategoriaImpuesto;
  cambiadoPor: string;
  cambiadoEn: Date;
}

function textoObligatorio(
  valor: unknown,
  campo: string,
  etiqueta: string,
  maximo: number,
  problemas: DetalleError[],
): string {
  if (typeof valor !== 'string' || valor.trim() === '') {
    problemas.push({ campo, problema: `${etiqueta} es obligatorio` });
    return '';
  }
  const limpio = valor.trim();
  if (limpio.length > maximo) problemas.push({ campo, problema: `Máximo ${maximo} caracteres` });
  return limpio;
}

function elegida<T extends string>(
  valor: unknown,
  campo: string,
  validos: readonly T[],
  problemas: DetalleError[],
): T | null {
  if (typeof valor === 'string' && (validos as readonly string[]).includes(valor))
    return valor as T;
  problemas.push({ campo, problema: `Debe ser uno de: ${validos.join(', ')}` });
  return null;
}

function logico(valor: unknown, campo: string, problemas: DetalleError[]): boolean | null {
  if (typeof valor === 'boolean') return valor;
  problemas.push({ campo, problema: 'Debe ser verdadero o falso' });
  return null;
}

interface Anteriores {
  requiereReceta: boolean;
  manejaLote: boolean;
}

/**
 * Valida los datos editables. Faltas de datos primero (`DATOS_INVALIDOS`, todas juntas con su
 * campo); después el precio (`PRECIO_INVALIDO`). `anteriores` = lo que vale hoy (edición).
 */
function validar(datos: DatosEditablesDeProducto, anteriores: Anteriores | null) {
  const problemas: DetalleError[] = [];
  const nombre = textoObligatorio(
    datos.nombre,
    'nombre',
    'El nombre',
    LARGO_MAXIMO_NOMBRE,
    problemas,
  );
  const presentacion = textoObligatorio(
    datos.presentacion,
    'presentacion',
    'La presentación',
    LARGO_MAXIMO_PRESENTACION,
    problemas,
  );
  const categoria = elegida(datos.categoria, 'categoria', CATEGORIAS, problemas);
  const unidad = elegida(datos.unidad, 'unidad', UNIDADES, problemas);
  const categoriaImpuesto = elegida(
    datos.categoriaImpuesto,
    'categoriaImpuesto',
    CATEGORIAS_DE_IMPUESTO,
    problemas,
  );
  const facturableEnAtencion = logico(
    datos.facturableEnAtencion,
    'facturableEnAtencion',
    problemas,
  );

  let requiereReceta: boolean | null = null;
  if (datos.requiereReceta !== undefined && datos.requiereReceta !== null) {
    requiereReceta = logico(datos.requiereReceta, 'requiereReceta', problemas);
  } else if (categoria) {
    requiereReceta = anteriores ? anteriores.requiereReceta : requiereRecetaPorDefecto(categoria);
  }

  let manejaLote: boolean | null = null;
  if (datos.manejaLote !== undefined && datos.manejaLote !== null) {
    manejaLote = logico(datos.manejaLote, 'manejaLote', problemas);
    if (manejaLote === false && categoria && manejaLoteSiempre(categoria)) {
      problemas.push({
        campo: 'manejaLote',
        problema: 'Los medicamentos y las vacunas siempre manejan lote',
      });
    }
  } else if (categoria) {
    manejaLote = manejaLoteSiempre(categoria) ? true : (anteriores?.manejaLote ?? false);
  }

  let proveedorPreferidoId: string | null = null;
  if (datos.proveedorPreferidoId !== undefined && datos.proveedorPreferidoId !== null) {
    if (
      typeof datos.proveedorPreferidoId === 'string' &&
      PATRON_UUID.test(datos.proveedorPreferidoId)
    ) {
      proveedorPreferidoId = datos.proveedorPreferidoId.toLowerCase();
    } else {
      problemas.push({
        campo: 'proveedorPreferidoId',
        problema: 'Debe ser un identificador de proveedor',
      });
    }
  }

  if (datos.precioBase === undefined || datos.precioBase === null) {
    problemas.push({ campo: 'precioBase', problema: 'El precio base es obligatorio' });
  }
  return {
    problemas,
    nombre,
    presentacion,
    categoria,
    unidad,
    categoriaImpuesto,
    facturableEnAtencion,
    requiereReceta,
    manejaLote,
    proveedorPreferidoId,
  };
}

function validarTodo(datos: DatosEditablesDeProducto, anteriores: Anteriores | null) {
  const v = validar(datos, anteriores);
  if (v.problemas.length > 0) throw new DatosInvalidosError(v.problemas);
  const precioBase = PrecioBase.desde(datos.precioBase);
  return {
    nombre: v.nombre,
    presentacion: v.presentacion,
    categoria: v.categoria as Categoria,
    unidad: v.unidad as Unidad,
    categoriaImpuesto: v.categoriaImpuesto as CategoriaImpuesto,
    facturableEnAtencion: v.facturableEnAtencion as boolean,
    requiereReceta: v.requiereReceta as boolean,
    manejaLote: v.manejaLote as boolean,
    proveedorPreferidoId: v.proveedorPreferidoId,
    precioBase,
  };
}

/** El código se guarda en mayúsculas, sin espacios en los extremos. */
export function normalizarCodigo(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const codigo = valor.trim().toUpperCase();
  return codigo === '' ? null : codigo;
}

export class Producto {
  readonly id: string;
  readonly clinicaId: string;
  readonly codigo: string;
  readonly nombre: string;
  readonly presentacion: string;
  readonly categoria: Categoria;
  readonly unidad: Unidad;
  readonly requiereReceta: boolean;
  readonly facturableEnAtencion: boolean;
  readonly manejaLote: boolean;
  readonly precioBase: PrecioBase;
  readonly categoriaImpuesto: CategoriaImpuesto;
  readonly proveedorPreferidoId: string | null;
  readonly estado: EstadoDeProducto;
  readonly version: number;
  readonly actualizadoEn: Date | null;

  constructor(datos: DatosProducto) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.codigo = datos.codigo;
    this.nombre = datos.nombre;
    this.presentacion = datos.presentacion;
    this.categoria = datos.categoria;
    this.unidad = datos.unidad;
    this.requiereReceta = datos.requiereReceta;
    this.facturableEnAtencion = datos.facturableEnAtencion;
    this.manejaLote = datos.manejaLote;
    this.precioBase = datos.precioBase;
    this.categoriaImpuesto = datos.categoriaImpuesto;
    this.proveedorPreferidoId = datos.proveedorPreferidoId;
    this.estado = datos.estado;
    this.version = datos.version;
    this.actualizadoEn = datos.actualizadoEn;
  }

  get activo(): boolean {
    return this.estado === 'ACTIVO';
  }

  /** Un producto nuevo nace activo (escenario «Medicamento»). */
  static crear(datos: NuevoProducto, ahora: Date): Producto {
    const problemasDeCodigo: DetalleError[] = [];
    const codigo = normalizarCodigo(datos.codigo);
    if (codigo === null)
      problemasDeCodigo.push({ campo: 'codigo', problema: 'El código es obligatorio' });
    else if (codigo.length > LARGO_MAXIMO_CODIGO) {
      problemasDeCodigo.push({
        campo: 'codigo',
        problema: `Máximo ${LARGO_MAXIMO_CODIGO} caracteres`,
      });
    } else if (!PATRON_CODIGO.test(codigo)) {
      problemasDeCodigo.push({
        campo: 'codigo',
        problema: 'Use letras, números, punto, guion o guion bajo',
      });
    }
    const v = validar(datos, null);
    const todos = [...problemasDeCodigo, ...v.problemas];
    if (todos.length > 0) throw new DatosInvalidosError(todos);
    const campos = validarTodo(datos, null);
    return new Producto({
      id: datos.id,
      clinicaId: datos.clinicaId,
      codigo: codigo as string,
      ...campos,
      estado: 'ACTIVO',
      version: 1,
      actualizadoEn: ahora,
    });
  }

  /** Reemplaza los datos editables (el código no cambia). Lo no enviado de receta y lote se conserva. */
  conDatos(datos: DatosEditablesDeProducto, ahora: Date): Producto {
    const campos = validarTodo(datos, {
      requiereReceta: this.requiereReceta,
      manejaLote: this.manejaLote,
    });
    return new Producto({ ...this, ...campos, actualizadoEn: ahora });
  }

  /** Archivar no borra: el producto deja de ofrecerse y su kardex se conserva (caso límite 3). */
  archivar(ahora: Date): Producto {
    return new Producto({ ...this, estado: 'ARCHIVADO', actualizadoEn: ahora });
  }

  /** Solo cambia la hora de modificación y, con ella, la versión al guardar (stock mínimo). */
  tocado(ahora: Date): Producto {
    return new Producto({ ...this, actualizadoEn: ahora });
  }

  /** ¿Cambió el precio o la categoría de impuesto respecto de `otro`? (FR-003) */
  cambiaPrecioOImpuestoDe(otro: Producto): boolean {
    return (
      !this.precioBase.igual(otro.precioBase) || this.categoriaImpuesto !== otro.categoriaImpuesto
    );
  }
}
