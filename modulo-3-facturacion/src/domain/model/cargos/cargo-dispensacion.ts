// Feature M3-006
import { exigirImporteDeLinea, type Cargo, type LineaDeCobro } from './cargo';

export interface DispensacionParaCobro {
  clinicaId: string;
  dispensacionId: string;
  sedeId: string;
  dispensadaEn: Date;
  mascota: { mascotaId: string; nombre: string };
  tutor: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };
  items: LineaDeCobro[];
}

/** Un cargo `PRODUCTO` por línea: el precio base lo fijó M4 y no lleva recargo (BR-001, T014). */
export function cargosDeDispensacion(dispensacion: DispensacionParaCobro): Cargo[] {
  const { tutor, mascota, items } = dispensacion;
  return items.map((item): Cargo => {
    exigirImporteDeLinea(item, null);
    return {
      clinicaId: dispensacion.clinicaId,
      sedeId: dispensacion.sedeId,
      origen: 'DISPENSACION',
      origenId: dispensacion.dispensacionId,
      origenLinea: item.lineaId,
      tipo: 'PRODUCTO',
      hospitalizacionId: null,
      tutorId: tutor.tutorId,
      tutorNombre: tutor.nombre,
      tutorTipoDocumento: tutor.tipoDocumento,
      tutorNumeroDocumento: tutor.numeroDocumento,
      mascotaId: mascota.mascotaId,
      mascotaNombre: mascota.nombre,
      codigo: null,
      descripcion: item.nombre,
      cantidad: item.cantidad,
      precioUnitario: item.precioBase,
      categoriaServicio: null,
      categoriaImpuesto: item.categoriaImpuesto,
      recargoTipo: null,
      recargoPorcentaje: null,
      recargoValor: null,
      fechaServicio: dispensacion.dispensadaEn,
      estado: 'PENDIENTE',
    };
  });
}
