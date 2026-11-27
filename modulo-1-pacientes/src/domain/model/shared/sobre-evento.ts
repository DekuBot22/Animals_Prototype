// Feature BASE
// Sobre estándar de los eventos entre módulos (plan de plataforma, sección Mensajería).
// Importes y cantidades viajan como texto decimal; fechas `YYYY-MM-DD`; fechas-hora ISO 8601 con
// offset de la zona de la clínica.
import { randomUUID } from 'node:crypto';
import { SobreEventoInvalidoError, type DetalleError } from '../../errors/error-dominio';
import {
  esFechaHoraConOffset,
  esZonaHorariaValida,
  fechaConOffset,
  ZONA_HORARIA_POR_DEFECTO,
} from './fechas';

export interface SobreEvento<T = unknown> {
  eventoId: string;
  tipoEvento: string;
  version: number;
  ocurridoEn: string;
  moduloOrigen: string;
  clinicaId: string;
  zonaHoraria: string;
  correlacionId: string;
  datos: T;
}

export interface ParametrosSobre<T> {
  tipoEvento: string;
  moduloOrigen: string;
  clinicaId: string;
  correlacionId: string;
  datos: T;
  zonaHoraria?: string;
  version?: number;
  /** Instante del hecho; se escribe con el offset de `zonaHoraria`. Por defecto, ahora. */
  ocurridoEn?: Date;
  eventoId?: string;
}

export const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATRON_TIPO_EVENTO = /^[A-Z][A-Z0-9_]*$/;

/**
 * Recorre `datos` y devuelve los problemas que impiden publicarlos: instantes `Date` (deben ir
 * como texto con offset), números con decimales (importes y cantidades van como texto), `NaN`,
 * `undefined`, funciones y `bigint`.
 */
export function problemasDeDatos(valor: unknown, ruta = 'datos'): DetalleError[] {
  if (valor === null || typeof valor === 'string' || typeof valor === 'boolean') return [];
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return [{ campo: ruta, problema: 'Número no finito' }];
    if (!Number.isInteger(valor)) {
      return [{ campo: ruta, problema: 'Los importes y cantidades van como texto decimal' }];
    }
    return [];
  }
  if (valor instanceof Date) {
    return [{ campo: ruta, problema: 'Las fechas van como texto ISO 8601 con offset' }];
  }
  if (Array.isArray(valor)) {
    return valor.flatMap((elemento, i) => problemasDeDatos(elemento, `${ruta}[${i}]`));
  }
  if (typeof valor === 'object') {
    const objeto = valor as { toJSON?: unknown };
    if (typeof objeto.toJSON === 'function') {
      // Por ejemplo, un Decimal: se serializa a texto; se acepta solo si el resultado es texto.
      const serializado = (objeto.toJSON as () => unknown)();
      return typeof serializado === 'string'
        ? []
        : [{ campo: ruta, problema: 'Valor no serializable como texto' }];
    }
    return Object.entries(valor as Record<string, unknown>).flatMap(([clave, hijo]) =>
      problemasDeDatos(hijo, `${ruta}.${clave}`),
    );
  }
  return [{ campo: ruta, problema: `Tipo no permitido (${typeof valor})` }];
}

export function construirSobre<T>(parametros: ParametrosSobre<T>): SobreEvento<T> {
  const zonaHoraria = parametros.zonaHoraria ?? ZONA_HORARIA_POR_DEFECTO;
  const sobre: SobreEvento<T> = {
    eventoId: parametros.eventoId ?? randomUUID(),
    tipoEvento: parametros.tipoEvento,
    version: parametros.version ?? 1,
    ocurridoEn: '',
    moduloOrigen: parametros.moduloOrigen,
    clinicaId: parametros.clinicaId,
    zonaHoraria,
    correlacionId: parametros.correlacionId,
    datos: parametros.datos,
  };
  if (!esZonaHorariaValida(zonaHoraria)) {
    throw new SobreEventoInvalidoError(`Zona horaria inválida: ${zonaHoraria}`);
  }
  sobre.ocurridoEn = fechaConOffset(parametros.ocurridoEn ?? new Date(), zonaHoraria);

  const problemas = [...problemasDeSobre(sobre), ...problemasDeDatos(sobre.datos)];
  if (problemas.length > 0) {
    throw new SobreEventoInvalidoError(
      `El sobre del evento ${parametros.tipoEvento} no cumple el contrato`,
      problemas,
    );
  }
  return sobre;
}

/** Problemas de la envoltura (no de `datos`); vacío si el sobre es válido. */
export function problemasDeSobre(valor: unknown): DetalleError[] {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    return [{ campo: 'sobre', problema: 'Debe ser un objeto' }];
  }
  const s = valor as Record<string, unknown>;
  const problemas: DetalleError[] = [];
  const exigir = (condicion: boolean, campo: string, problema: string): void => {
    if (!condicion) problemas.push({ campo, problema });
  };
  exigir(
    typeof s.eventoId === 'string' && PATRON_UUID.test(s.eventoId),
    'eventoId',
    'Debe ser un uuid',
  );
  exigir(
    typeof s.tipoEvento === 'string' && PATRON_TIPO_EVENTO.test(s.tipoEvento),
    'tipoEvento',
    'Debe ser texto en MAYUSCULAS_Y_GUION_BAJO',
  );
  exigir(
    typeof s.version === 'number' && Number.isInteger(s.version) && s.version >= 1,
    'version',
    'Debe ser un entero mayor o igual que 1',
  );
  exigir(
    esFechaHoraConOffset(s.ocurridoEn),
    'ocurridoEn',
    'Debe ser fecha-hora ISO 8601 con offset',
  );
  exigir(
    typeof s.moduloOrigen === 'string' && s.moduloOrigen.trim() !== '',
    'moduloOrigen',
    'Es obligatorio',
  );
  exigir(
    typeof s.clinicaId === 'string' && PATRON_UUID.test(s.clinicaId),
    'clinicaId',
    'Debe ser un uuid',
  );
  exigir(esZonaHorariaValida(s.zonaHoraria), 'zonaHoraria', 'Debe ser una zona IANA válida');
  exigir(
    typeof s.correlacionId === 'string' && PATRON_UUID.test(s.correlacionId),
    'correlacionId',
    'Debe ser un uuid',
  );
  exigir(
    typeof s.datos === 'object' && s.datos !== null && !Array.isArray(s.datos),
    'datos',
    'Debe ser un objeto',
  );
  return problemas;
}

export type ResultadoValidacionSobre =
  | { valido: true; sobre: SobreEvento }
  | { valido: false; problemas: DetalleError[] };

/** Valida un sobre recibido (por ejemplo, desde RabbitMQ). */
export function validarSobre(valor: unknown): ResultadoValidacionSobre {
  const problemas = problemasDeSobre(valor);
  return problemas.length === 0
    ? { valido: true, sobre: valor as SobreEvento }
    : { valido: false, problemas };
}
