// Feature M2-015
import type { Tramo } from './tramo';
import { VersionEnConflictoError } from '../../errors/error-dominio';
import { desplazamientoMinutos, fechaLocal } from '../shared/fechas';
import { inicioDelDiaLocalSiguiente } from './tablero';

export type TramoParaLiquidar = Pick<
  Tramo,
  'jaulaId' | 'jaulaCodigo' | 'area' | 'tarifaNoche' | 'categoriaImpuesto' | 'desde' | 'hasta'
> & { tramoId: string };

export type NocheCobrable = Omit<TramoParaLiquidar, 'desde' | 'hasta'> & { fecha: string };
export type NochesCobrables = [NocheCobrable, ...NocheCobrable[]];

export class CalculadoraNoches {
  calcular(
    tramos: readonly TramoParaLiquidar[],
    ingreso: Date,
    alta: Date,
    zona: string,
  ): NochesCobrables {
    const fechaIngreso = fechaLocal(ingreso, zona);
    const fechaAlta = fechaLocal(alta, zona);
    const noches: NocheCobrable[] = [];
    if (fechaIngreso === fechaAlta) {
      noches.push(
        nocheDe(
          fechaIngreso,
          tramos.find(({ hasta }) => hasta === null),
        ),
      );
    } else {
      const ordenados = [...tramos].sort((a, b) => a.desde.getTime() - b.desde.getTime());
      let indice = 0;
      for (let fecha = fechaIngreso; fecha < fechaAlta; ) {
        const medianoche = inicioDelDiaLocalSiguiente(fecha, zona);
        const sondeo = new Date(medianoche.getTime() - 1000);
        const finUtc = Date.parse(fecha + 'T23:59:59.999Z');
        const corte = finUtc - desplazamientoMinutos(sondeo, zona) * 60_000;
        while ((ordenados[indice]?.hasta?.getTime() ?? Infinity) <= corte) indice++;
        const tramo = ordenados[indice];
        noches.push(nocheDe(fecha, tramo && tramo.desde.getTime() <= corte ? tramo : undefined));
        fecha = new Date(finUtc + 1).toISOString().slice(0, 10);
      }
    }
    const [primera, ...resto] = noches;
    if (!primera) throw new VersionEnConflictoError();
    return [primera, ...resto];
  }
}

function nocheDe(fecha: string, tramo: TramoParaLiquidar | undefined): NocheCobrable {
  if (!tramo) throw new VersionEnConflictoError();
  const { tramoId, jaulaId, jaulaCodigo, area, tarifaNoche, categoriaImpuesto } = tramo;
  return { fecha, tramoId, jaulaId, jaulaCodigo, area, tarifaNoche, categoriaImpuesto };
}
