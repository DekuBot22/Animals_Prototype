// Feature M3-005
import { SobreEventoInvalidoError } from '../../../../../domain/errors/error-dominio';
import { IMPORTE_MAXIMO_DE_LINEA } from '../../../../../domain/model/cargos/cargo';
import {
  AREAS,
  MOTIVOS_ALTA,
  type AltaParaCobro,
} from '../../../../../domain/model/cargos/estancia-liquidada';
import { esDecimalTexto, formatearImporte } from '../../../../../domain/model/shared/decimal-texto';
import { esFechaYmd, parsearFechaHoraConOffset } from '../../../../../domain/model/shared/fechas';
import type { SobreEvento } from '../../../../../domain/model/shared/sobre-evento';
import { crearLector, IMPUESTOS } from './campos-evento';

const { objeto, uuid, texto, opcion, leerMascota, leerTutor, ...lector } = crearLector('estancia');
function invalido(campo: string): never {
  return lector.invalido(campo);
}

export function leerAlta(sobre: SobreEvento): AltaParaCobro {
  if (sobre.moduloOrigen !== 'AGENDA' || sobre.version !== 1)
    throw new SobreEventoInvalidoError('Se esperaba un aviso de Agenda en versión 1.');
  if (/^[+-]/.test(sobre.zonaHoraria)) invalido('zonaHoraria');
  const datos = objeto(sobre.datos, 'datos');
  const ingresoEn = parsearFechaHoraConOffset(datos.ingresoEn);
  if (!ingresoEn) invalido('ingresoEn');
  const altaEn = parsearFechaHoraConOffset(datos.altaEn);
  if (!altaEn) invalido('altaEn');
  const { noches } = datos;
  if (!Array.isArray(noches) || noches.length < 1 || noches.length > 1000) invalido('noches');
  return {
    clinicaId: sobre.clinicaId,
    hospitalizacionId: uuid(datos.hospitalizacionId, 'hospitalizacionId'),
    sedeId: uuid(datos.sedeId, 'sedeId'),
    ingresoEn,
    altaEn,
    motivoAlta: opcion(datos.motivoAlta, MOTIVOS_ALTA, 'motivoAlta'),
    mascota: leerMascota(datos.mascota),
    tutor: leerTutor(datos.tutor),
    noches: noches.map((valor: unknown, i) => {
      const ruta = `noches[${i}]`;
      const noche = objeto(valor, ruta);
      const { fecha, tarifaNoche } = noche;
      if (!esFechaYmd(fecha)) invalido(ruta + '.fecha');
      if (!esDecimalTexto(tarifaNoche, { maxDecimales: 2, maximo: IMPORTE_MAXIMO_DE_LINEA }))
        invalido(ruta + '.tarifaNoche');
      return {
        fecha,
        tramoId: uuid(noche.tramoId, ruta + '.tramoId'),
        jaulaId: uuid(noche.jaulaId, ruta + '.jaulaId'),
        jaulaCodigo: texto(noche.jaulaCodigo, ruta + '.jaulaCodigo'),
        area: opcion(noche.area, AREAS, ruta + '.area'),
        tarifaNoche: formatearImporte(tarifaNoche),
        categoriaImpuesto: opcion(noche.categoriaImpuesto, IMPUESTOS, ruta + '.categoriaImpuesto'),
      };
    }),
  };
}
