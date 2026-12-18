// Feature M3-004
// Feature M3-006
import { SobreEventoInvalidoError } from '../../../../../domain/errors/error-dominio';
import type { AtencionParaCobro } from '../../../../../domain/model/cargos/cargo';
import { CATEGORIAS_SERVICIO } from '../../../../../domain/model/configuracion/regla-recargo';
import { parsearFechaHoraConOffset } from '../../../../../domain/model/shared/fechas';
import type { SobreEvento } from '../../../../../domain/model/shared/sobre-evento';
import { crearLector } from './campos-evento';

const TIPOS = ['CONSULTA', 'CONTROL', 'VACUNACION', 'URGENCIA', 'EVOLUCION'];
const { objeto, uuid, texto, opcion, leerLinea, leerMascota, leerTutor, ...lector } =
  crearLector('atención');
// Función declarada para que TypeScript entienda que no retorna.
function invalido(campo: string): never {
  return lector.invalido(campo);
}

// El inbox ya validó el sobre. Proyectamos solo los datos que deciden o describen un cargo.
// Las invariantes de entrada de la atención viven aquí; la del importe de cada línea, en el dominio.
export function leerAtencion(sobre: SobreEvento): AtencionParaCobro {
  if (sobre.moduloOrigen !== 'PACIENTES' || sobre.version !== 1) {
    throw new SobreEventoInvalidoError('Se esperaba un aviso de Pacientes en versión 1.');
  }
  // Algunas versiones de Intl aceptan un desplazamiento fijo además de nombres IANA.
  if (/^[+-]/.test(sobre.zonaHoraria)) invalido('zonaHoraria');
  const datos = objeto(sobre.datos, 'datos');
  const tipo = opcion(datos.tipo, TIPOS, 'tipo');
  // El contrato lo declara opcional («No»): sin la clave, o nulo, es una atención sin hospitalización.
  const hospitalizacionId =
    datos.hospitalizacionId == null ? null : uuid(datos.hospitalizacionId, 'hospitalizacionId');
  if ((tipo === 'EVOLUCION') !== (hospitalizacionId !== null)) invalido('hospitalizacionId');
  const iniciadaEn = parsearFechaHoraConOffset(datos.iniciadaEn);
  if (!iniciadaEn) invalido('iniciadaEn');
  if (!Array.isArray(datos.servicios) || !datos.servicios.length) invalido('servicios');
  if (!Array.isArray(datos.insumos)) invalido('insumos');
  const ids = new Set<string>();
  return {
    clinicaId: sobre.clinicaId,
    zonaHoraria: sobre.zonaHoraria,
    atencionId: uuid(datos.atencionId, 'atencionId'),
    sedeId: uuid(datos.sedeId, 'sedeId'),
    hospitalizacionId,
    iniciadaEn,
    mascota: leerMascota(datos.mascota),
    tutor: leerTutor(datos.tutor),
    servicios: datos.servicios.map((valor: unknown, i) => {
      const ruta = `servicios[${i}]`;
      const linea = objeto(valor, ruta);
      return {
        ...leerLinea(linea, ruta, ids),
        codigo: texto(linea.codigo, ruta + '.codigo'),
        categoriaServicio: opcion(
          linea.categoriaServicio,
          CATEGORIAS_SERVICIO,
          ruta + '.categoriaServicio',
        ),
      };
    }),
    insumos: datos.insumos.map((valor: unknown, i) => {
      const ruta = `insumos[${i}]`;
      const linea = objeto(valor, ruta);
      if (typeof linea.facturable !== 'boolean') invalido(ruta + '.facturable');
      return { ...leerLinea(linea, ruta, ids), facturable: linea.facturable };
    }),
  };
}
