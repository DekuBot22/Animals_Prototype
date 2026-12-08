// Feature M4-007
// Salida por atención: lo que el veterinario usó en una atención y debe salir del inventario (FR-001,
// FR-002, BR-001). Aquí vive la lectura y validación de los `insumos[]` de `ATENCION_FINALIZADA`
// (contrato de la raíz) y la regla de que los hechos no se rechazan: la cantidad es un decimal > 0 y
// la salida nunca se limita a la existencia (el lote puede quedar negativo). Cantidades como texto
// decimal, sumas con decimal.js (sin `number`).
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { Decimales, esDecimalTexto, formatearDecimal } from '../shared/decimal-texto';
import { parsearFechaHoraConOffset } from '../shared/fechas';
import { PATRON_UUID } from '../shared/sobre-evento';

/** Tope de `NUMERIC(12,2)` del movimiento. */
export const CANTIDAD_MAXIMA_DE_SALIDA = '9999999999.99';
/** Texto del kardex para la salida. */
export const REFERENCIA_DE_SALIDA_POR_ATENCION = 'Atención clínica';

export interface DatosSalidaAtencion {
  atencionId: string;
  sedeId: string;
  /** Identifica la línea de la atención: clave de idempotencia. */
  lineaId: string;
  productoId: string;
  /** Nulo si el producto no maneja lote: sale del lote técnico `SIN-LOTE` de la sede. */
  loteId: string | null;
  /** Texto decimal > 0, máximo 2 decimales. */
  cantidad: string;
  /** Cuándo terminó la atención (el hecho). */
  ocurridoEn: Date;
}

export class SalidaAtencion {
  readonly atencionId: string;
  readonly sedeId: string;
  readonly lineaId: string;
  readonly productoId: string;
  readonly loteId: string | null;
  readonly cantidad: string;
  readonly ocurridoEn: Date;

  constructor(datos: DatosSalidaAtencion) {
    for (const [campo, valor] of [
      ['atencionId', datos.atencionId],
      ['sedeId', datos.sedeId],
      ['lineaId', datos.lineaId],
      ['productoId', datos.productoId],
    ] as const) {
      if (!PATRON_UUID.test(valor)) throw new RangeError(`${campo} debe ser un uuid`);
    }
    if (datos.loteId !== null && !PATRON_UUID.test(datos.loteId)) {
      throw new RangeError('loteId debe ser un uuid o null');
    }
    if (!esCantidadDeSalida(datos.cantidad)) {
      throw new RangeError(
        'La cantidad de la salida debe ser un decimal > 0 con máximo 2 decimales',
      );
    }
    this.atencionId = datos.atencionId;
    this.sedeId = datos.sedeId;
    this.lineaId = datos.lineaId;
    this.productoId = datos.productoId;
    this.loteId = datos.loteId;
    this.cantidad = formatearDecimal(datos.cantidad, 2);
    this.ocurridoEn = datos.ocurridoEn;
  }

  /** Cantidad que se suma a la existencia del lote: negativa (la salida resta). */
  get cantidadConSigno(): string {
    return formatearDecimal(new Decimales(this.cantidad).negated(), 2);
  }

  /** `true` si la salida no trae lote: va al lote técnico `SIN-LOTE` de la sede. */
  get esSinLote(): boolean {
    return this.loteId === null;
  }
}

export const esCantidadDeSalida = (valor: unknown): valor is string =>
  esDecimalTexto(valor, {
    maxDecimales: 2,
    permitirCero: false,
    maximo: CANTIDAD_MAXIMA_DE_SALIDA,
  });

/** Existencia negativa: el lote quedó por debajo de cero (se muestra en el kardex y las alertas). */
export const quedoNegativo = (saldo: string): boolean => new Decimales(saldo).isNegative();

export interface AtencionConInsumos {
  atencionId: string;
  sedeId: string;
  salidas: SalidaAtencion[];
}

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Lee los `datos` de `ATENCION_FINALIZADA` y devuelve una salida por cada insumo (sin insumos: lista
 * vacía). Lo que no cumple el contrato lanza `DATOS_INVALIDOS` con todos los campos juntos. Los demás
 * campos de la atención (servicios, mascota, tutor) no le interesan a farmacia y no se validan.
 */
export function leerInsumosDeAtencion(datos: unknown): AtencionConInsumos {
  const problemas: DetalleError[] = [];
  const mal = (campo: string, problema: string) => problemas.push({ campo, problema });
  if (!esObjeto(datos)) {
    throw new DatosInvalidosError([{ campo: 'datos', problema: 'Debe ser un objeto' }]);
  }
  const uuid = (valor: unknown, campo: string): string | null => {
    if (typeof valor === 'string' && PATRON_UUID.test(valor)) return valor.toLowerCase();
    mal(campo, 'Debe ser un identificador (uuid)');
    return null;
  };

  const atencionId = uuid(datos.atencionId, 'atencionId');
  const sedeId = uuid(datos.sedeId, 'sedeId');
  const finalizadaEn = parsearFechaHoraConOffset(datos.finalizadaEn);
  if (finalizadaEn === null) mal('finalizadaEn', 'Debe ser una fecha-hora ISO 8601 con offset');
  if (!Array.isArray(datos.insumos)) mal('insumos', 'Debe ser una lista (puede estar vacía)');

  const lineas = Array.isArray(datos.insumos) ? datos.insumos : [];
  const vistas = new Set<string>();
  const filas = lineas.map((insumo: unknown, i) => {
    const ruta = `insumos[${i}]`;
    if (!esObjeto(insumo)) {
      mal(ruta, 'Debe ser un objeto');
      return null;
    }
    const lineaId = uuid(insumo.lineaId, `${ruta}.lineaId`);
    // Una misma línea dos veces en el aviso es un sobre mal armado: no se salta en silencio.
    if (lineaId !== null) {
      if (vistas.has(lineaId)) mal(`${ruta}.lineaId`, 'La línea está repetida en el aviso');
      vistas.add(lineaId);
    }
    const productoId = uuid(insumo.productoId, `${ruta}.productoId`);
    let loteId: string | null = null;
    if (insumo.loteId !== null) loteId = uuid(insumo.loteId, `${ruta}.loteId`);
    if (!esCantidadDeSalida(insumo.cantidad)) {
      mal(`${ruta}.cantidad`, 'Debe ser un decimal > 0 con máximo 2 decimales, como texto');
    }
    return { lineaId, productoId, loteId, cantidad: insumo.cantidad };
  });
  if (problemas.length > 0) throw new DatosInvalidosError(problemas);

  return {
    atencionId: atencionId!,
    sedeId: sedeId!,
    salidas: filas.map(
      (f) =>
        new SalidaAtencion({
          atencionId: atencionId!,
          sedeId: sedeId!,
          lineaId: f!.lineaId!,
          productoId: f!.productoId!,
          loteId: f!.loteId,
          cantidad: f!.cantidad as string,
          ocurridoEn: finalizadaEn!,
        }),
    ),
  };
}
