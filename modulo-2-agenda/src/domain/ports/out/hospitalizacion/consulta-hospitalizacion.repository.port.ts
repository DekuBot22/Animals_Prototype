// Feature M2-013
import type { Hospitalizacion } from '../../../model/hospitalizacion/hospitalizacion';
import type { AreaJaula } from '../../../model/hospitalizacion/jaula';
import type {
  EstadoHospitalizacion,
  JaulaDelTablero,
  OcupacionDeJaula,
} from '../../../model/hospitalizacion/tablero';
import type { Tramo } from '../../../model/hospitalizacion/tramo';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';

export const CONSULTA_HOSPITALIZACION_REPOSITORY = Symbol('CONSULTA_HOSPITALIZACION_REPOSITORY');

export type TramoConsultado = Omit<Tramo, 'clinicaId' | 'hospitalizacionId'> & {
  tramoId: string;
  motivoTraslado: string | null;
};

export interface FilaHistorial
  extends Pick<
    OcupacionDeJaula,
    'hospitalizacionId' | 'mascotaId' | 'mascotaNombre' | 'especieNombre' | 'ingresoEn'
  > {
  sedeId: string;
  estado: EstadoHospitalizacion;
  altaEn: Date | null;
  motivoAlta: string | null;
  jaula: { jaulaId: string; codigo: string; area: AreaJaula } | null;
}

export interface DetalleHospitalizacion
  extends OcupacionDeJaula,
    Pick<
      Hospitalizacion,
      | 'sedeId'
      | 'tutorId'
      | 'tutorTipoDocumento'
      | 'tutorNumeroDocumento'
      | 'atencionOrigenId'
      | 'motivo'
      | 'diagnosticoIngreso'
    >,
    Pick<FilaHistorial, 'estado' | 'altaEn' | 'motivoAlta'> {
  indicacionesAlta: string | null;
  version: number;
  tramos: TramoConsultado[];
}

export interface FiltrosHistorial extends ParametrosPaginacion {
  sedes: readonly string[];
  estado?: EstadoHospitalizacion;
  inicio?: Date;
  finExclusivo?: Date;
}

export interface ConsultaHospitalizacionRepositoryPort {
  tablero(clinicaId: string, sedeId: string): Promise<JaulaDelTablero[]>;
  detalle(clinicaId: string, hospitalizacionId: string): Promise<DetalleHospitalizacion | null>;
  historial(clinicaId: string, filtros: FiltrosHistorial): Promise<Pagina<FilaHistorial>>;
}
