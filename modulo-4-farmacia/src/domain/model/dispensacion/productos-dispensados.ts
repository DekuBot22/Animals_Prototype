// Feature M4-009
// Datos del evento `PRODUCTOS_DISPENSADOS` (contrato de `docs/contratos-integracion.md` de la raíz): lo
// arma el dominio a partir de la dispensación y de la receta. Cantidades e importes van como texto
// decimal y las fechas-hora como ISO 8601 con el offset de la zona de la clínica. `loteId` y
// `codigoLote` van en `null` exactamente cuando el producto no maneja lote (salió del lote técnico).
import type { CategoriaImpuesto } from '../catalogo/producto';
import { fechaConOffset } from '../shared/fechas';
import type { Dispensacion } from './dispensacion';
import type { RecetaDispensar, TipoDocumentoTutor } from './receta-dispensar';

export const TIPO_EVENTO_PRODUCTOS_DISPENSADOS = 'PRODUCTOS_DISPENSADOS';

export interface ItemDispensadoDatos {
  lineaId: string;
  productoId: string;
  nombre: string;
  loteId: string | null;
  codigoLote: string | null;
  cantidad: string;
  unidad: string;
  precioBase: string;
  categoriaImpuesto: CategoriaImpuesto;
}

export interface ProductosDispensadosDatos {
  dispensacionId: string;
  recetaId: string;
  recetaCodigo: string;
  sedeId: string;
  dispensadaEn: string;
  mascota: { mascotaId: string; nombre: string };
  tutor: {
    tutorId: string;
    nombre: string;
    tipoDocumento: TipoDocumentoTutor;
    numeroDocumento: string;
  };
  items: ItemDispensadoDatos[];
}

export function datosDeProductosDispensados(
  dispensacion: Dispensacion,
  receta: RecetaDispensar,
  zonaHoraria: string,
): ProductosDispensadosDatos {
  return {
    dispensacionId: dispensacion.id,
    recetaId: receta.id,
    recetaCodigo: receta.codigo,
    sedeId: dispensacion.sedeId,
    dispensadaEn: fechaConOffset(dispensacion.dispensadaEn, zonaHoraria),
    mascota: { mascotaId: receta.mascotaId, nombre: receta.mascotaNombre },
    tutor: {
      tutorId: receta.tutorId,
      nombre: receta.tutorNombre,
      tipoDocumento: receta.tutorTipoDocumento,
      numeroDocumento: receta.tutorNumeroDocumento,
    },
    items: dispensacion.lineas.map((l) => ({
      lineaId: l.id,
      productoId: l.productoId,
      nombre: l.nombre,
      loteId: l.esSinLote ? null : l.loteId,
      codigoLote: l.esSinLote ? null : l.codigoLote,
      cantidad: l.cantidad,
      unidad: l.unidad,
      precioBase: l.precioBase,
      categoriaImpuesto: l.categoriaImpuesto,
    })),
  };
}
