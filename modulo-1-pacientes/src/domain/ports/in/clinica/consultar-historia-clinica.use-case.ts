// Feature M1-013
// Feature M1-014
// Puerto de entrada de «Consultar historia clínica»: la línea de tiempo clínica de una mascota, de
// solo lectura, para el veterinario y el administrador de la clínica.
import type { DetalleDeRegistro, TipoDeRegistro } from '../../../model/clinica/historia-clinica';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

/** Lo que llega por query, sin validar. */
export interface ConsultaDeHistoria {
  tipo?: unknown;
  desde?: unknown;
  hasta?: unknown;
  pagina?: unknown;
  tamanoPagina?: unknown;
}

/** Feature M1-014: una adenda debajo de la atención a la que corrige o complementa. */
export interface AdendaDeHistoriaVista {
  adendaId: string;
  texto: string;
  autorId: string;
  autorNombre: string;
  /** Hora de la base de datos, con el offset de la zona de la clínica. */
  creadaEn: string;
}

export interface RegistroDeHistoriaVista {
  tipo: TipoDeRegistro;
  /** Fecha-hora con el offset de la zona de la clínica. */
  fecha: string;
  resumen: string;
  referenciaId: string;
  atencionId: string;
  veterinarioNombre: string | null;
  detalle: DetalleDeRegistro;
  /** Solo en los registros de tipo ATENCION: sus adendas, de la más antigua a la más reciente. */
  adendas?: AdendaDeHistoriaVista[];
}

export interface PuntoDePesoVista {
  atencionId: string;
  fecha: string;
  pesoKg: string;
}

export interface HistoriaClinicaVista {
  items: RegistroDeHistoriaVista[];
  pagina: number;
  tamanoPagina: number;
  total: number;
  /** Toda la curva, sin filtros ni paginación, de la más antigua a la más reciente. */
  curvaPeso: PuntoDePesoVista[];
}

export interface ConsultarHistoriaClinicaUseCase {
  /** `MASCOTA_NO_ENCONTRADA` si la mascota no existe en la clínica; una fallecida sí se consulta. */
  consultar(
    actor: UsuarioAutenticado,
    mascotaId: string,
    consulta: ConsultaDeHistoria,
  ): Promise<HistoriaClinicaVista>;
}

export const CONSULTAR_HISTORIA_CLINICA_USE_CASE = Symbol('CONSULTAR_HISTORIA_CLINICA_USE_CASE');
