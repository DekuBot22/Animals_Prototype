// Feature M2-014
import type { EstadoHospitalizacion } from '../../../model/hospitalizacion/tablero';
import type { ContextoTransaccion } from '../transaccion.port';

export const TRASLADO_REPOSITORY = Symbol('TRASLADO_REPOSITORY');

export interface EstadoParaTraslado {
  estado: EstadoHospitalizacion;
  infeccioso: boolean;
  version: number;
}

export interface EstanciaEnSede {
  clinicaId: string;
  sedeId: string;
  hospitalizacionId: string;
}

export interface TrasladoRepositoryPort {
  buscarEstancia(
    estancia: EstanciaEnSede,
  ): Promise<(Pick<EstadoParaTraslado, 'estado' | 'version'> & { mascotaId: string }) | null>;
  bloquear(estancia: EstanciaEnSede, tx: ContextoTransaccion): Promise<EstadoParaTraslado | null>;
  leerTramoAbierto(
    estancia: EstanciaEnSede,
    tx: ContextoTransaccion,
  ): Promise<{ id: string; jaulaId: string; desde: Date } | null>;
  cerrarTramo(
    clinicaId: string,
    tramoId: string,
    hasta: Date,
    tx: ContextoTransaccion,
  ): Promise<void>;
  actualizarEstancia(
    estancia: EstanciaEnSede,
    cambio: { infeccioso: boolean; ahora: Date; usuarioId: string },
    tx: ContextoTransaccion,
  ): Promise<number>;
}
