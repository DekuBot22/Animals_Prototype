// Feature M2-012
// Feature M2-014
import type { AreaJaula, CategoriaImpuesto, Jaula } from './jaula';
import { TarifaNoche } from './tarifa-noche';

export interface Tramo {
  readonly clinicaId: string;
  readonly hospitalizacionId: string;
  readonly jaulaId: string;
  readonly jaulaCodigo: string;
  readonly area: AreaJaula;
  readonly tarifaNoche: string;
  readonly categoriaImpuesto: CategoriaImpuesto;
  readonly desde: Date;
  readonly hasta: Date | null;
  readonly motivoTraslado?: string | null;
}

export function abrirTramo(hospitalizacionId: string, jaula: Jaula, desde: Date): Tramo {
  const { clinicaId, jaulaId, codigo, area, tarifaNoche, categoriaImpuesto } = jaula.datos;
  return {
    clinicaId,
    hospitalizacionId,
    jaulaId,
    jaulaCodigo: codigo,
    area,
    tarifaNoche: TarifaNoche.desde(tarifaNoche).valor,
    categoriaImpuesto,
    desde,
    hasta: null,
  };
}
