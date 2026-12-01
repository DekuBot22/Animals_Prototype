// Feature M1-007
// Vista de consulta del catálogo de servicios (S-M1-02): los datos públicos de un servicio ACTIVO
// que leen la agenda de M2 y las pantallas de M1. Solo trae lo que fija el contrato: nada de
// versión, estado ni auditoría. El precio es informativo (casos límite): el que se cobra es el que
// se congela al finalizar la atención (M1-010), no este.
import { ServicioNoEncontradoError } from '../../errors/servicio-no-encontrado.error';
import type { CategoriaDeImpuesto, CategoriaDeServicio, ServicioClinico } from './servicio-clinico';
import type { PreciosPorTamanoTexto } from './precios-por-tamano';

export interface ServicioVistaConsulta {
  servicioId: string;
  codigo: string;
  nombre: string;
  categoria: CategoriaDeServicio;
  duracionMin: number;
  agendable: boolean;
  requiereConsentimiento: boolean;
  /** Texto decimal con 2 decimales (`"60000.00"`); informativo. */
  precioBase: string;
  /** Solo los tamaños con precio propio; para los demás vale `precioBase`. */
  preciosPorTamano: PreciosPorTamanoTexto;
  categoriaImpuesto: CategoriaDeImpuesto;
}

/**
 * Invariante (FR-001): el catálogo solo muestra servicios activos. Un servicio archivado no se
 * convierte en vista: es `SERVICIO_NO_ENCONTRADO`, igual que si no existiera.
 */
export function vistaDeConsulta(servicio: ServicioClinico): ServicioVistaConsulta {
  if (!servicio.activo || servicio.archivadoEn !== null) throw new ServicioNoEncontradoError();
  return {
    servicioId: servicio.id,
    codigo: servicio.codigo,
    nombre: servicio.nombre,
    categoria: servicio.categoria,
    duracionMin: servicio.duracionMin,
    agendable: servicio.agendable,
    requiereConsentimiento: servicio.requiereConsentimiento,
    precioBase: servicio.precioBase.valor,
    preciosPorTamano: servicio.preciosPorTamano.aObjeto(),
    categoriaImpuesto: servicio.categoriaImpuesto,
  };
}
