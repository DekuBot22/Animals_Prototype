// Feature M2-013
import type {
  EstadoHospitalizacion,
  Tablero,
  proyectarOcupacion,
} from '../../../model/hospitalizacion/tablero';
import type { Pagina } from '../../../model/shared/paginacion';
import type {
  DetalleHospitalizacion,
  FilaHistorial,
  TramoConsultado,
} from '../../out/hospitalizacion/consulta-hospitalizacion.repository.port';

export const CONSULTAR_TABLERO_DE_HOSPITALIZACION = Symbol('CONSULTAR_TABLERO_DE_HOSPITALIZACION');

export interface ConsultaHistorial {
  estado?: EstadoHospitalizacion;
  desde?: string;
  hasta?: string;
  pagina?: number;
  tamanoPagina?: number;
}

type TramoApi = Omit<TramoConsultado, 'desde' | 'hasta'> & { desde: string; hasta: string | null };
type FechasDeEstancia = { ingresoEn: string; altaEn: string | null; noches: number };

export type DetalleHospitalizacionApi = ReturnType<typeof proyectarOcupacion> &
  FechasDeEstancia &
  Pick<
    DetalleHospitalizacion,
    | 'sedeId'
    | 'estado'
    | 'motivoAlta'
    | 'indicacionesAlta'
    | 'atencionOrigenId'
    | 'motivo'
    | 'diagnosticoIngreso'
    | 'version'
  > & {
    tutor: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };
    tramos: TramoApi[];
  };

export type FilaHistorialApi = FechasDeEstancia &
  Pick<FilaHistorial, 'hospitalizacionId' | 'sedeId' | 'estado' | 'motivoAlta' | 'jaula'> & {
    mascota: ReturnType<typeof proyectarOcupacion>['mascota'];
  };

export interface ConsultarTableroDeHospitalizacionUseCase {
  tablero(): Promise<ReturnType<Tablero['proyectar']>>;
  detalle(hospitalizacionId: string): Promise<DetalleHospitalizacionApi>;
  historial(consulta: ConsultaHistorial): Promise<Pagina<FilaHistorialApi>>;
}
