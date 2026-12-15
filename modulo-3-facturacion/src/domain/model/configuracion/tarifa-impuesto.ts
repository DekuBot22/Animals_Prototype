// Feature M3-001
import { DatosInvalidosError } from '../../errors/error-dominio';
import { PorcentajeInvalidoError } from '../../errors/porcentaje-invalido.error';
import { VigenciaInvalidaError } from '../../errors/vigencia-invalida.error';
import { aDecimal, esPorcentajeTexto, formatearDecimal } from '../shared/decimal-texto';
import { esFechaYmd } from '../shared/fechas';

export const CATEGORIAS_CONFIGURABLES = ['GENERAL', 'REDUCIDA'] as const;
export type CategoriaConfigurable = (typeof CATEGORIAS_CONFIGURABLES)[number];
export type CategoriaImpuesto = CategoriaConfigurable | 'EXENTO' | 'EXCLUIDO';

export const PORCENTAJES_INICIALES: Record<CategoriaConfigurable, string> = {
  GENERAL: '19.00',
  REDUCIDA: '5.00',
};

export interface TarifaImpuesto {
  categoria: CategoriaConfigurable;
  porcentaje: string;
  vigenteDesde: string;
}

export function validarTarifa(tarifa: TarifaImpuesto, hoy: string): TarifaImpuesto {
  if (!CATEGORIAS_CONFIGURABLES.includes(tarifa.categoria)) {
    throw new DatosInvalidosError([
      { campo: 'categoria', problema: 'Seleccione General o Reducida.' },
    ]);
  }

  const { vigenteDesde, porcentaje } = tarifa;
  if (!esFechaYmd(vigenteDesde)) {
    throw new DatosInvalidosError([
      { campo: 'vigenteDesde', problema: 'Ingrese una fecha válida.' },
    ]);
  }
  try {
    if (typeof porcentaje !== 'string') throw new TypeError();
    aDecimal(porcentaje);
  } catch {
    throw new DatosInvalidosError([
      { campo: 'porcentaje', problema: 'Ingrese el porcentaje como texto decimal.' },
    ]);
  }

  if (!esPorcentajeTexto(porcentaje)) throw new PorcentajeInvalidoError();
  if (vigenteDesde < hoy) throw new VigenciaInvalidaError();
  return { ...tarifa, porcentaje: formatearDecimal(porcentaje, 2) };
}
