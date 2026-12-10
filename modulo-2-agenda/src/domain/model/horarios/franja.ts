// Feature M2-001
import { FranjaInvalidaError } from '../../errors/horarios.error';

export interface DatosFranja {
  sedeId: string;
  diaSemana: number;
  horaInicio: string;
  horaFin: string;
}

function minutos(hora: string): number {
  if (hora === '24:00') return 1440;
  if (!/^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/.test(hora)) throw new FranjaInvalidaError();
  return Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));
}

export class Franja {
  readonly inicio: number;
  readonly fin: number;

  constructor(readonly datos: DatosFranja) {
    this.inicio = minutos(datos.horaInicio);
    this.fin = minutos(datos.horaFin);
    if (
      !Number.isInteger(datos.diaSemana) ||
      datos.diaSemana < 1 ||
      datos.diaSemana > 7 ||
      this.inicio >= this.fin
    ) {
      throw new FranjaInvalidaError();
    }
  }
}
