// Feature M3-002
import { aDecimal, type Decimales } from '../shared/decimal-texto';
import type { CategoriaServicio, ReglaRecargo, TipoRecargo } from './regla-recargo';

export interface Recargo {
  tipo: TipoRecargo;
  porcentaje: Decimales;
}

// HH:MM tiene ancho fijo y conserva el orden de los minutos del día.
function enHorario(hora: string, inicio: string, fin: string) {
  return inicio < fin ? hora >= inicio && hora < fin : hora >= inicio || hora < fin;
}

export class CalculadoraRecargo {
  static calcular(
    reglas: readonly ReglaRecargo[],
    categoria: CategoriaServicio,
    hora: string,
    festivo: boolean,
    domingo: boolean,
  ): Recargo | null {
    let mayor: Recargo | null = null;
    for (const regla of reglas) {
      if (!regla.activa || !regla.categoriasServicio.includes(categoria)) continue;
      const aplica =
        regla.tipo === 'NOCTURNO'
          ? enHorario(hora, regla.horaInicio, regla.horaFin)
          : festivo || (domingo && regla.incluyeDomingos);
      if (!aplica) continue;
      const porcentaje = aDecimal(regla.porcentaje);
      if (
        !mayor ||
        porcentaje.gt(mayor.porcentaje) ||
        (regla.tipo === 'NOCTURNO' && porcentaje.eq(mayor.porcentaje))
      ) {
        mayor = { tipo: regla.tipo, porcentaje };
      }
    }
    return mayor;
  }
}
