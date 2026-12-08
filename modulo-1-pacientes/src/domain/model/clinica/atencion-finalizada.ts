// Feature M1-009
// Datos del evento `ATENCION_FINALIZADA` (docs/contratos-integracion.md, sección del evento). El
// contrato manda sobre los campos. Importes y cantidades como texto decimal; fechas-hora ISO 8601
// con el offset de la zona de la clínica; `hospitalizacionId` y `citaId` nulos cuando no aplican. El
// aviso trae todo lo que M2, M3 y M4 necesitan: ninguno vuelve a consultar a M1 (BR-004).
import { fechaConOffset } from '../shared/fechas';
import type { ContextoFinalizacionAtencion } from './contexto-finalizacion-atencion';
import type { TipoDeAtencion } from './atencion';

export const TIPO_EVENTO_ATENCION_FINALIZADA = 'ATENCION_FINALIZADA';

export interface ServicioFinalizadoDatos {
  lineaId: string;
  servicioId: string;
  codigo: string;
  nombre: string;
  categoriaServicio: string;
  cantidad: string;
  precioBase: string;
  categoriaImpuesto: string;
}

export interface InsumoFinalizadoDatos {
  lineaId: string;
  productoId: string;
  /** Nulos si el producto no maneja lote (insumos sin lote). */
  loteId: string | null;
  codigoLote: string | null;
  nombre: string;
  cantidad: string;
  unidad: string;
  facturable: boolean;
  precioBase: string;
  categoriaImpuesto: string;
}

export interface AtencionFinalizadaDatos {
  atencionId: string;
  tipo: TipoDeAtencion;
  sedeId: string;
  citaId: string | null;
  hospitalizacionId: string | null;
  iniciadaEn: string;
  finalizadaEn: string;
  mascota: { mascotaId: string; nombre: string; especieCodigo: string; tamano: string };
  tutor: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };
  veterinario: { usuarioId: string; nombre: string };
  servicios: ServicioFinalizadoDatos[];
  insumos: InsumoFinalizadoDatos[];
}

/**
 * La atención debe venir ya FINALIZADA y con el precio de cada servicio congelado: el aviso nunca
 * lleva un servicio sin precio.
 */
export function datosDeAtencionFinalizada(
  contexto: ContextoFinalizacionAtencion,
  zonaHoraria: string,
): AtencionFinalizadaDatos {
  const { atencion, mascota, tutor } = contexto;
  if (!atencion.finalizada || atencion.finalizadaEn === null) {
    throw new Error('No se puede publicar ATENCION_FINALIZADA de una atención sin finalizar');
  }
  if (contexto.servicios.length === 0) {
    throw new Error('No se puede publicar ATENCION_FINALIZADA de una atención sin servicios');
  }
  return {
    atencionId: atencion.id,
    tipo: atencion.tipo,
    sedeId: atencion.sedeId,
    citaId: atencion.citaId,
    hospitalizacionId: atencion.hospitalizacionId,
    iniciadaEn: fechaConOffset(atencion.iniciadaEn, zonaHoraria),
    finalizadaEn: fechaConOffset(atencion.finalizadaEn, zonaHoraria),
    mascota: {
      mascotaId: mascota.id,
      nombre: mascota.nombre,
      especieCodigo: contexto.especieCodigo,
      tamano: mascota.tamano,
    },
    tutor: {
      tutorId: tutor.id,
      nombre: tutor.nombre,
      tipoDocumento: tutor.documento.tipo,
      numeroDocumento: tutor.documento.numero,
    },
    veterinario: { usuarioId: atencion.veterinarioId, nombre: atencion.veterinarioNombre },
    servicios: contexto.servicios.map((linea) => {
      if (linea.precioBase === null) {
        throw new Error('No se puede publicar un servicio sin su precio congelado');
      }
      return {
        lineaId: linea.id,
        servicioId: linea.servicioId,
        codigo: linea.codigo,
        nombre: linea.nombre,
        categoriaServicio: linea.categoriaServicio,
        cantidad: String(linea.cantidad),
        precioBase: linea.precioBase,
        categoriaImpuesto: linea.categoriaImpuesto,
      };
    }),
    insumos: contexto.insumos.map((linea) => ({
      lineaId: linea.id,
      productoId: linea.productoId,
      loteId: linea.loteId,
      codigoLote: linea.codigoLote,
      nombre: linea.nombre,
      cantidad: linea.cantidadParaEvento,
      unidad: linea.unidad,
      facturable: linea.facturable,
      precioBase: linea.precioBase,
      categoriaImpuesto: linea.categoriaImpuesto,
    })),
  };
}
