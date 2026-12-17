// Feature M3-005
import { SobreEventoInvalidoError } from '../../errors/error-dominio';
import type { CategoriaImpuesto } from '../configuracion/tarifa-impuesto';
import { aDecimal } from '../shared/decimal-texto';
import { exigirImporteDeLinea, type AtencionParaCobro, type Cargo } from './cargo';

export const MOTIVOS_ALTA = ['MEJORIA', 'REMISION', 'VOLUNTARIA', 'FALLECIMIENTO'] as const;
export const AREAS = ['GENERAL', 'AISLAMIENTO', 'UCI'] as const;
const nombres = { GENERAL: 'General', AISLAMIENTO: 'Aislamiento', UCI: 'UCI' };

interface Noche {
  fecha: string;
  tramoId: string;
  jaulaId: string;
  jaulaCodigo: string;
  area: (typeof AREAS)[number];
  tarifaNoche: string;
  categoriaImpuesto: CategoriaImpuesto;
}

export interface EstanciaLiquidada
  extends Pick<AtencionParaCobro, 'clinicaId' | 'sedeId' | 'tutor' | 'mascota'> {
  hospitalizacionId: string;
  ingresoEn: Date;
  altaEn: Date;
  motivoAlta: (typeof MOTIVOS_ALTA)[number];
  noches: number;
}

export interface AltaParaCobro extends Omit<EstanciaLiquidada, 'noches'> {
  noches: Noche[];
}

export interface CargoEstancia extends Omit<Cargo, 'origen' | 'tipo'> {
  origen: 'ESTANCIA';
  tipo: 'ESTANCIA';
}

export function liquidarAlta(alta: AltaParaCobro) {
  const { noches, ...datos } = alta;
  if (datos.altaEn < datos.ingresoEn)
    throw new SobreEventoInvalidoError('El alta es anterior al ingreso.');
  const estancia: EstanciaLiquidada = { ...datos, noches: noches.length };
  const tramos = new Map<string, { primera: Noche; cantidad: string }>();
  let fechaAnterior: string | undefined;
  for (const noche of [...noches].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    if (noche.fecha === fechaAnterior)
      throw new SobreEventoInvalidoError('Hay fechas repetidas en las noches de la estancia.');
    fechaAnterior = noche.fecha;
    const tramo = tramos.get(noche.tramoId);
    if (!tramo) {
      tramos.set(noche.tramoId, { primera: noche, cantidad: '1' });
      continue;
    }
    const { primera } = tramo;
    if (
      primera.jaulaId !== noche.jaulaId ||
      primera.jaulaCodigo !== noche.jaulaCodigo ||
      primera.area !== noche.area ||
      primera.tarifaNoche !== noche.tarifaNoche ||
      primera.categoriaImpuesto !== noche.categoriaImpuesto
    )
      throw new SobreEventoInvalidoError(
        'Los datos de la jaula, la tarifa o el impuesto cambian dentro del mismo tramo.',
      );
    tramo.cantidad = aDecimal(tramo.cantidad).plus('1').toFixed(0);
  }
  const { clinicaId, sedeId, hospitalizacionId, tutor, mascota, altaEn } = datos;
  const cargos = Array.from(tramos.values(), ({ primera, cantidad }): CargoEstancia => {
    const { tramoId, jaulaCodigo, area, tarifaNoche, categoriaImpuesto } = primera;
    exigirImporteDeLinea({ lineaId: tramoId, cantidad, precioBase: tarifaNoche }, null);
    return {
      clinicaId,
      sedeId,
      hospitalizacionId,
      origen: 'ESTANCIA',
      origenId: hospitalizacionId,
      origenLinea: tramoId,
      tipo: 'ESTANCIA',
      tutorId: tutor.tutorId,
      tutorNombre: tutor.nombre,
      tutorTipoDocumento: tutor.tipoDocumento,
      tutorNumeroDocumento: tutor.numeroDocumento,
      mascotaId: mascota.mascotaId,
      mascotaNombre: mascota.nombre,
      codigo: jaulaCodigo,
      descripcion: `Estancia en ${jaulaCodigo} (${nombres[area]})`,
      cantidad,
      precioUnitario: tarifaNoche,
      categoriaImpuesto,
      categoriaServicio: null,
      recargoTipo: null,
      recargoPorcentaje: null,
      recargoValor: null,
      fechaServicio: altaEn,
      estado: 'PENDIENTE',
    };
  });
  return { estancia, cargos };
}
