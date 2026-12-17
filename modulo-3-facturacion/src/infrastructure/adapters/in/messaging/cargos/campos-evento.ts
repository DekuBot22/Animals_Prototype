// Feature M3-006
// Feature M3-005
import { isIn, isObject } from 'class-validator';
import { SobreEventoInvalidoError } from '../../../../../domain/errors/error-dominio';
import { CATEGORIAS_CONFIGURABLES } from '../../../../../domain/model/configuracion/tarifa-impuesto';
import {
  aDecimal,
  esCantidadTexto,
  esImporteTexto,
} from '../../../../../domain/model/shared/decimal-texto';
import { PATRON_UUID } from '../../../../../domain/model/shared/sobre-evento';

const DOCUMENTOS = ['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'];
export const IMPUESTOS = [...CATEGORIAS_CONFIGURABLES, 'EXENTO', 'EXCLUIDO'] as const;
export type Objeto = Record<string, unknown>;

/**
 * Lectores de los campos que comparten los avisos que generan cargos (ATENCION_FINALIZADA y
 * PRODUCTOS_DISPENSADOS). `origen` es el sustantivo con el que se redactan los mensajes
 * («atención», «dispensación»).
 */
export function crearLector(origen: string) {
  function invalido(campo: string): never {
    throw new SobreEventoInvalidoError(`El campo ${campo} de la ${origen} no es válido.`);
  }
  function objeto(valor: unknown, campo: string): Objeto {
    return isObject<Objeto>(valor) ? valor : invalido(campo);
  }
  function uuid(valor: unknown, campo: string): string {
    return typeof valor === 'string' && PATRON_UUID.test(valor)
      ? valor.toLowerCase()
      : invalido(campo);
  }
  // PostgreSQL no guarda el carácter nulo en un texto: se rechaza aquí, antes de insertar.
  function texto(valor: unknown, campo: string): string {
    return typeof valor === 'string' && valor.trim() !== '' && !valor.includes('\u0000')
      ? valor
      : invalido(campo);
  }
  function opcion<T extends string>(valor: unknown, opciones: readonly T[], campo: string): T {
    return isIn(valor, opciones) ? (valor as T) : invalido(campo);
  }
  function leerLinea(linea: Objeto, ruta: string, ids: Set<string>) {
    const lineaId = uuid(linea.lineaId, ruta + '.lineaId');
    if (ids.has(lineaId)) {
      throw new SobreEventoInvalidoError(`Hay líneas repetidas en la ${origen}.`);
    }
    ids.add(lineaId);
    const { cantidad, precioBase } = linea;
    if (!esCantidadTexto(cantidad) || aDecimal(cantidad).gt('99999999.99'))
      invalido(ruta + '.cantidad');
    if (!esImporteTexto(precioBase) || aDecimal(precioBase).gt('9999999999.99'))
      invalido(ruta + '.precioBase');
    return {
      lineaId,
      cantidad,
      precioBase,
      nombre: texto(linea.nombre, ruta + '.nombre'),
      categoriaImpuesto: opcion(linea.categoriaImpuesto, IMPUESTOS, ruta + '.categoriaImpuesto'),
    };
  }
  function leerMascota(valor: unknown) {
    const mascota = objeto(valor, 'mascota');
    return {
      mascotaId: uuid(mascota.mascotaId, 'mascota.mascotaId'),
      nombre: texto(mascota.nombre, 'mascota.nombre'),
    };
  }
  function leerTutor(valor: unknown) {
    const tutor = objeto(valor, 'tutor');
    return {
      tutorId: uuid(tutor.tutorId, 'tutor.tutorId'),
      nombre: texto(tutor.nombre, 'tutor.nombre'),
      tipoDocumento: opcion(tutor.tipoDocumento, DOCUMENTOS, 'tutor.tipoDocumento'),
      numeroDocumento: texto(tutor.numeroDocumento, 'tutor.numeroDocumento'),
    };
  }
  return { invalido, objeto, uuid, texto, opcion, leerLinea, leerMascota, leerTutor };
}
