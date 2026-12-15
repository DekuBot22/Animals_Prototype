// Feature M3-006
import { SobreEventoInvalidoError } from '../../../../../domain/errors/error-dominio';
import type { DispensacionParaCobro } from '../../../../../domain/model/cargos/cargo-dispensacion';
import { parsearFechaHoraConOffset } from '../../../../../domain/model/shared/fechas';
import type { SobreEvento } from '../../../../../domain/model/shared/sobre-evento';
import { crearLector } from './campos-evento';

const { objeto, uuid, leerLinea, leerMascota, leerTutor, ...lector } = crearLector('dispensación');
// Función declarada para que TypeScript entienda que no retorna.
function invalido(campo: string): never {
  return lector.invalido(campo);
}

// El inbox ya validó el sobre. No se leen la receta, el producto, el lote ni la unidad: no
// deciden ni describen el cargo.
export function leerDispensacion(sobre: SobreEvento): DispensacionParaCobro {
  if (sobre.moduloOrigen !== 'FARMACIA' || sobre.version !== 1) {
    throw new SobreEventoInvalidoError('Se esperaba un aviso de Farmacia en versión 1.');
  }
  const datos = objeto(sobre.datos, 'datos');
  const dispensadaEn = parsearFechaHoraConOffset(datos.dispensadaEn);
  if (!dispensadaEn) invalido('dispensadaEn');
  if (!Array.isArray(datos.items) || !datos.items.length) invalido('items');
  const ids = new Set<string>();
  return {
    clinicaId: sobre.clinicaId,
    dispensacionId: uuid(datos.dispensacionId, 'dispensacionId'),
    sedeId: uuid(datos.sedeId, 'sedeId'),
    dispensadaEn,
    mascota: leerMascota(datos.mascota),
    tutor: leerTutor(datos.tutor),
    items: datos.items.map((valor: unknown, i) => {
      const ruta = `items[${i}]`;
      return leerLinea(objeto(valor, ruta), ruta, ids);
    }),
  };
}
