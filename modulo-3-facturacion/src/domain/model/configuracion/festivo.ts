// Feature M3-003
import { AnioInvalidoError } from '../../errors/anio-invalido.error';
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { esFechaYmd } from '../shared/fechas';

export interface DatosFestivo {
  fecha: string;
  nombre: string;
}
export interface Festivo extends DatosFestivo {
  id: string;
  origen: 'MANUAL' | 'CALCULADO';
}

export function validarAnio(anio: number) {
  if (!Number.isInteger(anio) || anio < 2020 || anio > 2100) throw new AnioInvalidoError();
}

export function validarFestivo({ fecha, nombre }: DatosFestivo): DatosFestivo {
  const errores: DetalleError[] = [];
  if (!esFechaYmd(fecha) || fecha < '2020-01-01' || fecha > '2100-12-31') {
    errores.push({ campo: 'fecha', problema: 'Ingrese una fecha válida entre 2020 y 2100.' });
  }
  const limpio = typeof nombre === 'string' ? nombre.trim() : '';
  if (!limpio || [...limpio].length > 100) {
    errores.push({ campo: 'nombre', problema: 'Ingrese un nombre de 1 a 100 caracteres.' });
  }
  if (errores.length) throw new DatosInvalidosError(errores);
  return { fecha, nombre: limpio };
}
