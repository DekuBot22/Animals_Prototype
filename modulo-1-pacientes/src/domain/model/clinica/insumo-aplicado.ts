// Feature M1-010
// Reglas de lo que el veterinario agrega a una atención en borrador (FR-001 a FR-004, FR-006). Todo
// es puro y sin NestJS ni Prisma: el caso de uso aporta lo que informan M4 (producto y lotes) y M1-001
// (dosis del esquema) y la fecha de hoy en la zona de la clínica (lección 4: nunca el reloj real aquí).
// Cantidades como texto decimal, comparadas con decimal.js (nunca `number`).
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { DosisNoCorrespondeError } from '../../errors/dosis-no-corresponde.error';
import { DosisRequeridaError } from '../../errors/dosis-requerida.error';
import { LoteNoValidoError } from '../../errors/lote-no-valido.error';
import { ProximaDosisInvalidaError } from '../../errors/proxima-dosis-invalida.error';
import type { DosisEsquema } from '../catalogos/esquema-vacunacion';
import { PRECIO_MAXIMO } from '../catalogos/precio-base';
import { aDecimal, esDecimalTexto } from '../shared/decimal-texto';
import { esFechaYmd } from '../shared/fechas';
import { PATRON_UUID } from '../shared/sobre-evento';
import type { LoteDisponible, ProductoDisponible } from './producto-disponible';

/** Advertencia que el alta de un insumo puede traer (FR-006): no bloquea, solo avisa. */
export const ADVERTENCIA_EXISTENCIA_INSUFICIENTE = 'EXISTENCIA_INSUFICIENTE';
export type AdvertenciaDeInsumo = typeof ADVERTENCIA_EXISTENCIA_INSUFICIENTE;

/** Lo que cabe en la cantidad de una línea de Facturación (numeric(10,2)). */
const MAXIMO_CANTIDAD_LINEA = '99999999.99';
/**
 * Tope de la cantidad de un servicio: el de `docs/contratos-integracion.md` (99999999.99; como la
 * cantidad es entera, 99999999). Lo que Facturación (M3) rechazaría en el aviso no se acepta aquí.
 */
const MAXIMO_CANTIDAD_SERVICIO = 99_999_999;

export const CATEGORIA_VACUNA = 'VACUNA';

/**
 * M3 rechaza el aviso completo si una línea supera cualquiera de los tres topes del contrato.
 * Se comprueban también al finalizar para cubrir los borradores anteriores a esta validación.
 */
export function exigirTopesDeLinea(
  cantidad: string | number,
  precioBase: string,
  campo: 'cantidad' | 'servicios' | 'insumos',
): void {
  const unidades = aDecimal(String(cantidad));
  const precio = aDecimal(precioBase);
  if (unidades.gt(MAXIMO_CANTIDAD_LINEA)) {
    throw new DatosInvalidosError([
      { campo, problema: `La cantidad de la línea no puede pasar de ${MAXIMO_CANTIDAD_LINEA}` },
    ]);
  }
  // Con menos de una unidad el total puede caber aunque el precio de Farmacia exceda el tope.
  if (precio.gt(PRECIO_MAXIMO)) {
    throw new DatosInvalidosError([
      {
        campo: campo === 'cantidad' ? 'precioBase' : campo,
        problema: `El precio unitario no puede pasar de ${PRECIO_MAXIMO}`,
      },
    ]);
  }
  if (unidades.times(precio).gt(PRECIO_MAXIMO)) {
    throw new DatosInvalidosError([
      {
        campo,
        problema: `El total de la línea (cantidad por precio) no puede pasar de ${PRECIO_MAXIMO}`,
      },
    ]);
  }
}

export interface ComandoAgregarServicio {
  servicioId: unknown;
  cantidad: unknown;
}

export interface ComandoAgregarInsumo {
  productoId: unknown;
  /** Obligatorio si el producto maneja lote; ausente o nulo si no (se decide con el producto de M4). */
  loteId?: unknown;
  cantidad: unknown;
  dosisCodigo?: unknown;
  proximaDosisFecha?: unknown;
}

export interface ServicioPedido {
  servicioId: string;
  cantidad: number;
}

export interface InsumoPedido {
  productoId: string;
  /** Nulo si el pedido no trae lote (el producto puede no manejarlo: lo decide `elegirLote`). */
  loteId: string | null;
  cantidad: string;
  dosisCodigo: string | null;
  proximaDosisFecha: string | null;
}

const uuid = (valor: unknown): valor is string =>
  typeof valor === 'string' && PATRON_UUID.test(valor);

/** FR-001: servicio del catálogo y cantidad entera >= 1. Reúne todos los problemas. */
export function validarServicioPedido(comando: ComandoAgregarServicio): ServicioPedido {
  const problemas: DetalleError[] = [];
  if (!uuid(comando.servicioId)) {
    problemas.push({ campo: 'servicioId', problema: 'Debe ser un identificador válido' });
  }
  const { cantidad } = comando;
  if (
    typeof cantidad !== 'number' ||
    !Number.isInteger(cantidad) ||
    cantidad < 1 ||
    cantidad > MAXIMO_CANTIDAD_SERVICIO
  ) {
    problemas.push({
      campo: 'cantidad',
      problema: `Debe ser un número entero de 1 a ${MAXIMO_CANTIDAD_SERVICIO}`,
    });
  }
  if (problemas.length > 0) throw new DatosInvalidosError(problemas);
  return { servicioId: comando.servicioId as string, cantidad: cantidad as number };
}

/**
 * FR-002 y FR-004: producto y, si viene, lote como identificadores (si el lote es obligatorio o no
 * lo decide el producto: `elegirLote`), cantidad mayor que 0 con hasta 2 decimales
 * (texto), y, si viene, el código de dosis y la fecha de la próxima dosis (`YYYY-MM-DD`).
 */
export function validarInsumoPedido(comando: ComandoAgregarInsumo): InsumoPedido {
  const problemas: DetalleError[] = [];
  if (!uuid(comando.productoId)) {
    problemas.push({ campo: 'productoId', problema: 'Debe ser un identificador válido' });
  }
  if (comando.loteId !== undefined && comando.loteId !== null && !uuid(comando.loteId)) {
    problemas.push({ campo: 'loteId', problema: 'Debe ser un identificador válido' });
  }
  if (
    !esDecimalTexto(comando.cantidad, {
      maxDecimales: 2,
      permitirCero: false,
      maximo: MAXIMO_CANTIDAD_LINEA,
    })
  ) {
    problemas.push({
      campo: 'cantidad',
      problema: 'Debe ser un número mayor que 0 con hasta 2 decimales, escrito como texto',
    });
  }
  const { dosisCodigo, proximaDosisFecha } = comando;
  if (
    dosisCodigo !== undefined &&
    dosisCodigo !== null &&
    (typeof dosisCodigo !== 'string' || dosisCodigo.trim() === '')
  ) {
    problemas.push({
      campo: 'dosisCodigo',
      problema: 'Debe ser el código de la dosis del esquema',
    });
  }
  if (
    proximaDosisFecha !== undefined &&
    proximaDosisFecha !== null &&
    !esFechaYmd(proximaDosisFecha)
  ) {
    problemas.push({ campo: 'proximaDosisFecha', problema: 'Debe ser una fecha AAAA-MM-DD' });
  }
  if (problemas.length > 0) throw new DatosInvalidosError(problemas);
  return {
    productoId: comando.productoId as string,
    loteId: typeof comando.loteId === 'string' ? comando.loteId : null,
    cantidad: comando.cantidad as string,
    dosisCodigo: typeof dosisCodigo === 'string' ? dosisCodigo.trim() : null,
    proximaDosisFecha: typeof proximaDosisFecha === 'string' ? proximaDosisFecha : null,
  };
}

export function esVacuna(producto: Pick<ProductoDisponible, 'categoria'>): boolean {
  return producto.categoria === CATEGORIA_VACUNA;
}

/**
 * Escenario «Lote vencido» (FR-002, T021) y decisión de diseño de lotes (por confirmar con el equipo,
 * `docs/contratos-integracion.md`): un producto que maneja lote exige elegir uno (`loteId` ausente es
 * `DATOS_INVALIDOS`); el lote debe ser del producto (aparece en `lotes[]` de la sede que informa M4) y
 * no estar vencido. Un lote vence DESPUÉS de su fecha: el que vence hoy se puede usar, el que venció
 * ayer no. Cualquier otra cosa es `LOTE_NO_VALIDO`. Un producto sin manejo de lote no tiene lotes que
 * elegir: se agrega sin lote (devuelve `null`; la línea y el evento llevan `loteId` y `codigoLote`
 * nulos) y mandar un `loteId` es `DATOS_INVALIDOS`. Las vacunas siempre exigen lote.
 */
export function elegirLote(
  producto: Pick<ProductoDisponible, 'lotes' | 'manejaLote' | 'categoria'>,
  loteId: string | null,
  hoy: string,
): LoteDisponible | null {
  if (!producto.manejaLote && !esVacuna(producto)) {
    if (loteId !== null) {
      throw new DatosInvalidosError([
        { campo: 'loteId', problema: 'Este producto no maneja lote: no envíe lote' },
      ]);
    }
    return null;
  }
  if (loteId === null) {
    throw new DatosInvalidosError([
      { campo: 'loteId', problema: 'Elija el lote: este producto maneja lote' },
    ]);
  }
  const lote = producto.lotes.find((l) => l.loteId.toLowerCase() === loteId.toLowerCase());
  if (!lote || lote.fechaVencimiento < hoy) throw new LoteNoValidoError();
  return lote;
}

/**
 * Escenario «Existencia insuficiente» (FR-006): si lo disponible del lote no alcanza para lo ya
 * agregado de ese lote en la atención más lo nuevo, se acepta igual con una advertencia (el hecho
 * físico ocurrió y M4 generará la alerta).
 */
export function advertenciasDeExistencia(
  lote: Pick<LoteDisponible, 'cantidadDisponible'>,
  cantidadNueva: string,
  cantidadYaAgregadaDelLote: string,
): AdvertenciaDeInsumo[] {
  const necesaria = aDecimal(cantidadYaAgregadaDelLote).plus(aDecimal(cantidadNueva));
  return aDecimal(lote.cantidadDisponible).lt(necesaria)
    ? [ADVERTENCIA_EXISTENCIA_INSUFICIENTE]
    : [];
}

/** Lo que resulta de validar la dosis de una vacuna. */
export interface DosisAplicada {
  dosisCodigo: string;
  /** `YYYY-MM-DD` o nulo si el esquema no prevé otra dosis. */
  proximaDosisFecha: string | null;
}

/**
 * FR-004: una vacuna exige la dosis (`DOSIS_REQUERIDA`) y que sea del esquema de la especie de la
 * mascota (`DOSIS_NO_CORRESPONDE`; una dosis retirada del esquema ya no corresponde). La próxima
 * dosis es la fecha de aplicación (hoy) más el intervalo de la dosis, y se puede ajustar a una fecha
 * posterior a hoy (`PROXIMA_DOSIS_INVALIDA`). BR-002: lo calculado queda en la línea.
 */
export function resolverDosisAplicada(
  pedido: Pick<InsumoPedido, 'dosisCodigo' | 'proximaDosisFecha'>,
  dosisDelEsquema: readonly DosisEsquema[],
  hoy: string,
): DosisAplicada {
  if (pedido.dosisCodigo === null) throw new DosisRequeridaError();
  const dosis = dosisDelEsquema.find((d) => d.activa && d.dosisCodigo === pedido.dosisCodigo);
  if (!dosis) throw new DosisNoCorrespondeError();
  if (pedido.proximaDosisFecha !== null) {
    if (pedido.proximaDosisFecha <= hoy) throw new ProximaDosisInvalidaError();
    return { dosisCodigo: dosis.dosisCodigo, proximaDosisFecha: pedido.proximaDosisFecha };
  }
  return { dosisCodigo: dosis.dosisCodigo, proximaDosisFecha: dosis.proximaDosisDesde(hoy) };
}

/** Un insumo que no es vacuna no lleva dosis ni próxima dosis (no son datos suyos). */
export function exigirSinDatosDeVacuna(
  pedido: Pick<InsumoPedido, 'dosisCodigo' | 'proximaDosisFecha'>,
): void {
  const problemas: DetalleError[] = [];
  if (pedido.dosisCodigo !== null) {
    problemas.push({ campo: 'dosisCodigo', problema: 'Solo una vacuna lleva dosis' });
  }
  if (pedido.proximaDosisFecha !== null) {
    problemas.push({ campo: 'proximaDosisFecha', problema: 'Solo una vacuna lleva próxima dosis' });
  }
  if (problemas.length > 0) throw new DatosInvalidosError(problemas);
}
