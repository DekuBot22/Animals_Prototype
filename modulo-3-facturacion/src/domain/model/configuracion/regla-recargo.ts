// Feature M3-002
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { PorcentajeInvalidoError } from '../../errors/porcentaje-invalido.error';
import { RecargoInvalidoError } from '../../errors/recargo-invalido.error';
import { aDecimal, esPorcentajeTexto, formatearDecimal } from '../shared/decimal-texto';

export const TIPOS_RECARGO = ['NOCTURNO', 'FESTIVO'] as const;
export type TipoRecargo = (typeof TIPOS_RECARGO)[number];
export const CATEGORIAS_SERVICIO = [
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
export type CategoriaServicio = (typeof CATEGORIAS_SERVICIO)[number];

interface DatosComunes {
  porcentaje: string;
  activa: boolean;
  categoriasServicio: CategoriaServicio[];
}
export interface DatosRegla extends DatosComunes {
  horaInicio?: string;
  horaFin?: string;
  incluyeDomingos?: boolean;
}
export type ReglaRecargo = DatosComunes &
  (
    | { tipo: 'NOCTURNO'; horaInicio: string; horaFin: string }
    | { tipo: 'FESTIVO'; incluyeDomingos: boolean }
  );
export type ReglaGuardada = ReglaRecargo & { version: number };

const horaValida = (hora: unknown): hora is string =>
  typeof hora === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(hora);

export function validarRegla(tipo: TipoRecargo, datos: DatosRegla): ReglaRecargo {
  const { porcentaje, activa, categoriasServicio, horaInicio, horaFin, incluyeDomingos } = datos;
  const errores: DetalleError[] = [];
  const ajeno = (campo: string) =>
    errores.push({ campo, problema: 'Este campo no corresponde al tipo de recargo.' });
  if (!TIPOS_RECARGO.includes(tipo))
    errores.push({ campo: 'tipo', problema: 'Seleccione nocturno o festivo.' });
  if (typeof activa !== 'boolean')
    errores.push({ campo: 'activa', problema: 'Indique si la regla está activa.' });
  if (
    !Array.isArray(categoriasServicio) ||
    !categoriasServicio.every((c) => CATEGORIAS_SERVICIO.includes(c))
  ) {
    errores.push({
      campo: 'categoriasServicio',
      problema: 'Seleccione categorías de servicio válidas.',
    });
  }
  try {
    if (typeof porcentaje !== 'string') throw new TypeError();
    aDecimal(porcentaje);
  } catch {
    errores.push({ campo: 'porcentaje', problema: 'Ingrese el porcentaje como texto decimal.' });
  }
  if (tipo === 'NOCTURNO') {
    if (incluyeDomingos !== undefined) ajeno('incluyeDomingos');
    for (const campo of ['horaInicio', 'horaFin'] as const) {
      if (!horaValida(datos[campo]))
        errores.push({ campo, problema: 'Ingrese una hora entre 00:00 y 23:59.' });
    }
  } else {
    if (horaInicio !== undefined) ajeno('horaInicio');
    if (horaFin !== undefined) ajeno('horaFin');
    if (typeof incluyeDomingos !== 'boolean')
      errores.push({ campo: 'incluyeDomingos', problema: 'Indique si se incluyen los domingos.' });
  }
  if (errores.length) throw new DatosInvalidosError(errores);
  if (!esPorcentajeTexto(porcentaje)) throw new PorcentajeInvalidoError();
  if (
    !categoriasServicio.length ||
    new Set(categoriasServicio).size !== categoriasServicio.length ||
    (tipo === 'NOCTURNO' && horaInicio === horaFin)
  )
    throw new RecargoInvalidoError();
  const comunes = {
    porcentaje: formatearDecimal(porcentaje, 2),
    activa,
    categoriasServicio: [...categoriasServicio],
  };
  return tipo === 'NOCTURNO'
    ? { ...comunes, tipo, horaInicio: horaInicio!, horaFin: horaFin! }
    : { ...comunes, tipo, incluyeDomingos: incluyeDomingos! };
}
