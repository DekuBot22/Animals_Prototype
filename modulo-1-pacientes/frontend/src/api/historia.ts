// Feature M1-013
// Feature M1-014
// Feature M2-009
// Cliente de «Historia clínica»: la línea de tiempo de una mascota (`GET /api/mascotas/{id}/historia`,
// solo lectura) y su ficha resumida (`GET /api/pacientes/{id}`, S-M1-01) para el encabezado. Las
// fechas-hora llegan con el offset de la zona de la clínica; el peso, como texto decimal. M1-014: cada
// atención trae sus adendas y `agregarAdenda` agrega una (`POST /api/atenciones/{id}/adendas`).
import { peticion } from './http';
import type { TipoDeAlerta } from './mascotas';

export const TIPOS_DE_REGISTRO = ['ATENCION', 'VACUNA', 'RECETA', 'CONSENTIMIENTO'] as const;
export type TipoDeRegistro = (typeof TIPOS_DE_REGISTRO)[number];

/** Feature M1-014: una adenda debajo de su atención (no se edita ni se borra). */
export interface AdendaApi {
  adendaId: string;
  texto: string;
  autorId: string;
  autorNombre: string;
  /** Hora de la base de datos con el offset de la zona de la clínica. */
  creadaEn: string;
}

export interface RegistroDeHistoriaApi {
  tipo: TipoDeRegistro;
  fecha: string;
  resumen: string;
  /** Identificador de la atención, vacuna aplicada, receta o consentimiento. */
  referenciaId: string;
  atencionId: string;
  veterinarioNombre: string | null;
  detalle: Record<string, string | number | null>;
  /** Solo en los registros ATENCION, de la más antigua a la más reciente. */
  adendas?: AdendaApi[];
}

export interface PuntoDePesoApi {
  atencionId: string;
  fecha: string;
  pesoKg: string;
}

export interface HistoriaClinicaApi {
  items: RegistroDeHistoriaApi[];
  pagina: number;
  tamanoPagina: number;
  total: number;
  curvaPeso: PuntoDePesoApi[];
}

export interface FiltroDeHistoria {
  tipo?: TipoDeRegistro | '';
  /** Día `AAAA-MM-DD` de la clínica. */
  desde?: string;
  hasta?: string;
  pagina?: number;
  tamanoPagina?: number;
}

export function historiaClinica(mascotaId: string, filtro: FiltroDeHistoria = {}) {
  const consulta = new URLSearchParams();
  if (filtro.tipo) consulta.set('tipo', filtro.tipo);
  if (filtro.desde) consulta.set('desde', filtro.desde);
  if (filtro.hasta) consulta.set('hasta', filtro.hasta);
  if (filtro.pagina) consulta.set('pagina', String(filtro.pagina));
  if (filtro.tamanoPagina) consulta.set('tamanoPagina', String(filtro.tamanoPagina));
  const texto = consulta.toString();
  return peticion<HistoriaClinicaApi>(
    `/api/mascotas/${mascotaId}/historia${texto ? `?${texto}` : ''}`,
  );
}

export interface FichaResumidaApi {
  mascota: {
    mascotaId: string;
    numeroHistoria: string;
    nombre: string;
    estado: 'ACTIVA' | 'FALLECIDA';
    alertas: { tipo: TipoDeAlerta; texto: string }[];
  };
}

export const fichaResumida = (mascotaId: string) =>
  peticion<FichaResumidaApi>(`/api/pacientes/${mascotaId}`);

export const agregarAdenda = (atencionId: string, texto: string) =>
  peticion<{ adendaId: string; creadaEn: string }>(`/api/atenciones/${atencionId}/adendas`, {
    method: 'POST',
    body: { texto },
  });
