// Feature M4-008
// Feature M4-009 (aditivo: `estado` opcional al reconstruir una receta guardada)
// Receta por dispensar: la copia que farmacia guarda de la receta que emitió M1 (BR-001: M1 es el dueño,
// M4 guarda lo que necesita para entregar). Aquí viven la lectura y validación de los `datos` de
// `RECETA_EMITIDA` (contrato de la raíz) y las reglas de lo que se guarda:
//   - La receta nace «Pendiente» y con todo por dispensar (cantidad pendiente = prescrita).
//   - Un ítem sin `productoId`, o con un producto que no existe en el catálogo de la clínica, se guarda
//     marcado «se compra afuera» y no es dispensable; nunca frena la receta (SC-001).
//   - Un ítem con producto archivado se guarda dispensable: si se puede entregar lo decide M4-009.
//   - La receta no tiene sede de dispensación: se puede dispensar en cualquier sede de la clínica; la
//     sede de emisión es solo un dato (caso límite de la spec).
// Cantidades como texto decimal, sumas y restas con decimal.js (sin `number`).
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { Decimales, esDecimalTexto, formatearDecimal } from '../shared/decimal-texto';
import { esFechaYmd, parsearFechaHoraConOffset } from '../shared/fechas';
import { PATRON_UUID } from '../shared/sobre-evento';

export const ESTADOS_DE_RECETA = ['PENDIENTE', 'PARCIAL', 'DISPENSADA'] as const;
export type EstadoDeReceta = (typeof ESTADOS_DE_RECETA)[number];

export const TIPOS_DOCUMENTO_TUTOR = ['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'] as const;
export type TipoDocumentoTutor = (typeof TIPOS_DOCUMENTO_TUTOR)[number];

/** Tope de `NUMERIC(10,2)` de las cantidades del ítem. */
export const CANTIDAD_MAXIMA_DE_ITEM = '99999999.99';
/** `RX-000045`: consecutivo de M1 (al menos 6 dígitos). */
export const PATRON_CODIGO_RECETA = /^RX-\d{6,}$/;

export interface DatosItemPorDispensar {
  /** Identificador propio de M4 (PK de la fila). */
  id: string;
  /** `itemId` del aviso de M1: único dentro de la receta, no entre recetas. */
  itemId: string;
  recetaId: string;
  clinicaId: string;
  /** Posición en la receta (desde 1): el orden en que el veterinario la escribió. */
  orden: number;
  /** Nulo si se compra afuera. */
  productoId: string | null;
  descripcion: string;
  unidad: string;
  indicaciones: string;
  cantidadPrescrita: string;
  /** Acumulada; por defecto 0. */
  cantidadDispensada?: string;
}

export class ItemPorDispensar {
  /** PK propia de M4 (generada aquí): el `itemId` de M1 no sirve de PK porque puede repetirse entre recetas. */
  readonly id: string;
  /** `itemId` de M1. La identidad natural del ítem es (clínica, receta, itemId). */
  readonly itemId: string;
  readonly recetaId: string;
  readonly clinicaId: string;
  readonly orden: number;
  readonly productoId: string | null;
  readonly descripcion: string;
  readonly unidad: string;
  readonly indicaciones: string;
  readonly cantidadPrescrita: string;
  readonly cantidadDispensada: string;
  /** Lo que falta entregar: prescrita menos dispensada (M4-009 lo actualiza con la entrega). */
  readonly cantidadPendiente: string;

  constructor(datos: DatosItemPorDispensar) {
    for (const [campo, valor] of [
      ['id', datos.id],
      ['itemId', datos.itemId],
      ['recetaId', datos.recetaId],
      ['clinicaId', datos.clinicaId],
    ] as const) {
      if (!PATRON_UUID.test(valor)) throw new RangeError(`${campo} debe ser un uuid`);
    }
    if (datos.productoId !== null && !PATRON_UUID.test(datos.productoId)) {
      throw new RangeError('productoId debe ser un uuid o null');
    }
    if (!Number.isInteger(datos.orden) || datos.orden < 1) {
      throw new RangeError('orden debe ser un entero desde 1');
    }
    if (!esCantidadDeItem(datos.cantidadPrescrita)) {
      throw new RangeError('La cantidad prescrita debe ser un decimal > 0 con máximo 2 decimales');
    }
    const dispensada = new Decimales(datos.cantidadDispensada ?? '0');
    if (dispensada.isNegative() || dispensada.gt(datos.cantidadPrescrita)) {
      throw new RangeError('Lo dispensado debe estar entre 0 y la cantidad prescrita');
    }
    this.id = datos.id.toLowerCase();
    this.itemId = datos.itemId.toLowerCase();
    this.recetaId = datos.recetaId.toLowerCase();
    this.clinicaId = datos.clinicaId.toLowerCase();
    this.orden = datos.orden;
    this.productoId = datos.productoId?.toLowerCase() ?? null;
    this.descripcion = datos.descripcion;
    this.unidad = datos.unidad;
    this.indicaciones = datos.indicaciones;
    this.cantidadPrescrita = formatearDecimal(datos.cantidadPrescrita, 2);
    this.cantidadDispensada = formatearDecimal(dispensada, 2);
    this.cantidadPendiente = formatearDecimal(
      new Decimales(datos.cantidadPrescrita).minus(dispensada),
      2,
    );
  }

  /** «Se compra afuera»: el medicamento no está en el catálogo de la clínica. */
  get seCompraAfuera(): boolean {
    return this.productoId === null;
  }

  /** Solo un ítem con producto del catálogo se puede dispensar (M4-009 revisa además el producto). */
  get dispensable(): boolean {
    return !this.seCompraAfuera;
  }
}

export interface DatosRecetaDispensar {
  id: string;
  clinicaId: string;
  codigo: string;
  /** Sede donde se emitió: solo informativa, no limita dónde se dispensa. */
  sedeEmisionId: string;
  atencionId: string;
  mascotaId: string;
  mascotaNombre: string;
  especieCodigo: string;
  tutorId: string;
  tutorNombre: string;
  tutorTipoDocumento: TipoDocumentoTutor;
  tutorNumeroDocumento: string;
  veterinarioNombre: string;
  tarjetaProfesional: string;
  emitidaEn: Date;
  /** Fecha `YYYY-MM-DD`: después de ese día no se dispensa. */
  venceEn: string;
  recibidaEn: Date;
  items: ItemPorDispensar[];
  /** Feature M4-009: al reconstruir una receta guardada. Por defecto, «Pendiente» (recién recibida). */
  estado?: EstadoDeReceta;
}

export class RecetaDispensar {
  readonly id: string;
  readonly clinicaId: string;
  readonly codigo: string;
  readonly sedeEmisionId: string;
  readonly atencionId: string;
  readonly mascotaId: string;
  readonly mascotaNombre: string;
  readonly especieCodigo: string;
  readonly tutorId: string;
  readonly tutorNombre: string;
  readonly tutorTipoDocumento: TipoDocumentoTutor;
  readonly tutorNumeroDocumento: string;
  readonly veterinarioNombre: string;
  readonly tarjetaProfesional: string;
  readonly emitidaEn: Date;
  readonly venceEn: string;
  readonly recibidaEn: Date;
  readonly items: readonly ItemPorDispensar[];
  /** Toda receta recibida nace «Pendiente» (FR-002); M4-009 la pasa a «Parcial» o «Dispensada». */
  readonly estado: EstadoDeReceta;

  constructor(datos: DatosRecetaDispensar) {
    if (datos.items.length === 0) throw new RangeError('La receta debe tener al menos un ítem');
    if (!esFechaYmd(datos.venceEn)) throw new RangeError('venceEn debe ser una fecha YYYY-MM-DD');
    this.estado = datos.estado ?? 'PENDIENTE';
    this.id = datos.id.toLowerCase();
    this.clinicaId = datos.clinicaId.toLowerCase();
    this.codigo = datos.codigo;
    this.sedeEmisionId = datos.sedeEmisionId;
    this.atencionId = datos.atencionId;
    this.mascotaId = datos.mascotaId;
    this.mascotaNombre = datos.mascotaNombre;
    this.especieCodigo = datos.especieCodigo;
    this.tutorId = datos.tutorId;
    this.tutorNombre = datos.tutorNombre;
    this.tutorTipoDocumento = datos.tutorTipoDocumento;
    this.tutorNumeroDocumento = datos.tutorNumeroDocumento;
    this.veterinarioNombre = datos.veterinarioNombre;
    this.tarjetaProfesional = datos.tarjetaProfesional;
    this.emitidaEn = datos.emitidaEn;
    this.venceEn = datos.venceEn;
    this.recibidaEn = datos.recibidaEn;
    this.items = datos.items;
    for (const item of datos.items) {
      if (item.recetaId !== this.id || item.clinicaId !== this.clinicaId) {
        throw new RangeError('Los ítems deben ser de esta receta y de esta clínica');
      }
    }
  }

  /** Ítems que se pueden entregar en la farmacia. */
  get itemsDispensables(): readonly ItemPorDispensar[] {
    return this.items.filter((i) => i.dispensable);
  }

  /**
   * Arma la receta a guardar. `productosDelCatalogo` son los `productoId` del aviso que existen en el
   * catálogo de la clínica (activos o archivados): el resto se guarda «se compra afuera». `nuevoId`
   * genera la PK propia de cada ítem (el `itemId` de M1 queda aparte como parte de la identidad natural).
   */
  static recibir(
    clinicaId: string,
    lectura: RecetaEmitida,
    productosDelCatalogo: ReadonlySet<string>,
    recibidaEn: Date,
    nuevoId: () => string,
  ): RecetaDispensar {
    return new RecetaDispensar({
      id: lectura.recetaId,
      clinicaId,
      codigo: lectura.codigo,
      sedeEmisionId: lectura.sedeId,
      atencionId: lectura.atencionId,
      mascotaId: lectura.mascota.mascotaId,
      mascotaNombre: lectura.mascota.nombre,
      especieCodigo: lectura.mascota.especieCodigo,
      tutorId: lectura.tutor.tutorId,
      tutorNombre: lectura.tutor.nombre,
      tutorTipoDocumento: lectura.tutor.tipoDocumento,
      tutorNumeroDocumento: lectura.tutor.numeroDocumento,
      veterinarioNombre: lectura.veterinario.nombre,
      tarjetaProfesional: lectura.veterinario.tarjetaProfesional,
      emitidaEn: lectura.emitidaEn,
      venceEn: lectura.venceEn,
      recibidaEn,
      items: lectura.items.map(
        (item, i) =>
          new ItemPorDispensar({
            id: nuevoId(),
            itemId: item.itemId,
            recetaId: lectura.recetaId,
            clinicaId,
            orden: i + 1,
            productoId:
              item.productoId !== null && productosDelCatalogo.has(item.productoId)
                ? item.productoId
                : null,
            descripcion: item.descripcion,
            unidad: item.unidad,
            indicaciones: item.indicaciones,
            cantidadPrescrita: item.cantidad,
          }),
      ),
    });
  }
}

export const esCantidadDeItem = (valor: unknown): valor is string =>
  esDecimalTexto(valor, { maxDecimales: 2, permitirCero: false, maximo: CANTIDAD_MAXIMA_DE_ITEM });

/** Lo leído del aviso, ya validado y todavía sin cruzar con el catálogo. */
export interface RecetaEmitida {
  recetaId: string;
  codigo: string;
  atencionId: string;
  sedeId: string;
  emitidaEn: Date;
  venceEn: string;
  mascota: { mascotaId: string; nombre: string; especieCodigo: string };
  tutor: {
    tutorId: string;
    nombre: string;
    tipoDocumento: TipoDocumentoTutor;
    numeroDocumento: string;
  };
  veterinario: { usuarioId: string; nombre: string; tarjetaProfesional: string };
  items: Array<{
    itemId: string;
    productoId: string | null;
    descripcion: string;
    /** Texto decimal > 0, máximo 2 decimales. */
    cantidad: string;
    unidad: string;
    indicaciones: string;
  }>;
}

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Lee los `datos` de `RECETA_EMITIDA`. Lo que no cumple el contrato lanza `DATOS_INVALIDOS` con todos
 * los campos juntos. No consulta el catálogo: un producto desconocido no es un error (se compra afuera).
 */
export function leerRecetaEmitida(datos: unknown): RecetaEmitida {
  const problemas: DetalleError[] = [];
  const mal = (campo: string, problema: string) => problemas.push({ campo, problema });
  if (!esObjeto(datos)) {
    throw new DatosInvalidosError([{ campo: 'datos', problema: 'Debe ser un objeto' }]);
  }
  const uuid = (valor: unknown, campo: string): string => {
    if (typeof valor === 'string' && PATRON_UUID.test(valor)) return valor.toLowerCase();
    mal(campo, 'Debe ser un identificador (uuid)');
    return '';
  };
  const texto = (valor: unknown, campo: string): string => {
    if (typeof valor === 'string' && valor.trim().length > 0) return valor.trim();
    mal(campo, 'Es obligatorio');
    return '';
  };
  const objeto = (valor: unknown, campo: string): Record<string, unknown> => {
    if (esObjeto(valor)) return valor;
    mal(campo, 'Debe ser un objeto');
    return {};
  };

  const recetaId = uuid(datos.recetaId, 'recetaId');
  const codigo = typeof datos.codigo === 'string' ? datos.codigo.trim() : '';
  if (!PATRON_CODIGO_RECETA.test(codigo)) mal('codigo', 'Debe ser un consecutivo como RX-000123');
  const atencionId = uuid(datos.atencionId, 'atencionId');
  const sedeId = uuid(datos.sedeId, 'sedeId');
  const emitidaEn = parsearFechaHoraConOffset(datos.emitidaEn);
  if (emitidaEn === null) mal('emitidaEn', 'Debe ser una fecha-hora ISO 8601 con offset');
  if (!esFechaYmd(datos.venceEn)) mal('venceEn', 'Debe ser una fecha YYYY-MM-DD');

  const m = objeto(datos.mascota, 'mascota');
  const mascota = {
    mascotaId: uuid(m.mascotaId, 'mascota.mascotaId'),
    nombre: texto(m.nombre, 'mascota.nombre'),
    especieCodigo: texto(m.especieCodigo, 'mascota.especieCodigo'),
  };
  const t = objeto(datos.tutor, 'tutor');
  const tipoDocumento = t.tipoDocumento;
  if (!(TIPOS_DOCUMENTO_TUTOR as readonly unknown[]).includes(tipoDocumento)) {
    mal('tutor.tipoDocumento', `Debe ser uno de: ${TIPOS_DOCUMENTO_TUTOR.join(', ')}`);
  }
  const tutor = {
    tutorId: uuid(t.tutorId, 'tutor.tutorId'),
    nombre: texto(t.nombre, 'tutor.nombre'),
    tipoDocumento: tipoDocumento as TipoDocumentoTutor,
    numeroDocumento: texto(t.numeroDocumento, 'tutor.numeroDocumento'),
  };
  const v = objeto(datos.veterinario, 'veterinario');
  const veterinario = {
    usuarioId: uuid(v.usuarioId, 'veterinario.usuarioId'),
    nombre: texto(v.nombre, 'veterinario.nombre'),
    tarjetaProfesional: texto(v.tarjetaProfesional, 'veterinario.tarjetaProfesional'),
  };

  const lineas = Array.isArray(datos.items) ? datos.items : [];
  if (lineas.length === 0) mal('items', 'Debe traer al menos un ítem');
  const vistos = new Set<string>();
  const items = lineas.map((crudo: unknown, i) => {
    const ruta = `items[${i}]`;
    const item = objeto(crudo, ruta);
    const itemId = uuid(item.itemId, `${ruta}.itemId`);
    if (itemId !== '') {
      if (vistos.has(itemId)) mal(`${ruta}.itemId`, 'El ítem está repetido en el aviso');
      vistos.add(itemId);
    }
    let productoId: string | null = null;
    if (item.productoId !== undefined && item.productoId !== null) {
      productoId = uuid(item.productoId, `${ruta}.productoId`);
    }
    if (!esCantidadDeItem(item.cantidad)) {
      mal(`${ruta}.cantidad`, 'Debe ser un decimal > 0 con máximo 2 decimales, como texto');
    }
    return {
      itemId,
      productoId,
      descripcion: texto(item.descripcion, `${ruta}.descripcion`),
      cantidad: item.cantidad as string,
      unidad: texto(item.unidad, `${ruta}.unidad`),
      indicaciones: texto(item.indicaciones, `${ruta}.indicaciones`),
    };
  });
  if (problemas.length > 0) throw new DatosInvalidosError(problemas);

  return {
    recetaId,
    codigo,
    atencionId,
    sedeId,
    emitidaEn: emitidaEn!,
    venceEn: datos.venceEn as string,
    mascota,
    tutor,
    veterinario,
    items,
  };
}
