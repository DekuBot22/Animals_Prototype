// Feature M2-017
import { fechaConOffset } from '../shared/fechas';

export const HORA_MS = 60 * 60_000;
const DIA_MS = 24 * HORA_MS;

export interface IdentidadOrigenRecordatorio {
  clinicaId: string;
  referenciaId: string;
}

interface DatosOrigen extends IdentidadOrigenRecordatorio {
  sedeId: string;
  mascotaId: string;
  mascota: string;
  zonaHoraria: string;
  estado: string;
  aceptaRecordatorios: boolean;
  correo: string | null;
  programadoPara: Date;
}

export interface OrigenCita extends DatosOrigen {
  tipo: 'CITA';
  agendadaEn: Date;
  servicio: string | null;
  veterinario: string | null;
}

export interface OrigenVacuna extends DatosOrigen {
  tipo: 'VACUNA';
  fechaEnvio: string;
  fechaSugerida: string;
  vacuna: string;
}

export type OrigenRecordatorio = OrigenCita | OrigenVacuna;
export type TipoRecordatorio = OrigenRecordatorio['tipo'];
export type ClaveEnvioRecordatorio = IdentidadOrigenRecordatorio &
  Pick<OrigenRecordatorio, 'tipo' | 'programadoPara'>;

export function decidirRecordatorio(
  origen: OrigenRecordatorio,
  ahora: Date,
): 'ENVIAR' | 'VENCER' | 'OMITIR' {
  const local = fechaConOffset(ahora, origen.zonaHoraria);
  const hora = local.slice(11, 16);
  const enVentana = hora >= '08:00' && hora < '20:00';
  if (origen.tipo === 'CITA') {
    const inicio = origen.programadoPara.getTime();
    const faltan = inicio - ahora.getTime();
    const anticipacion = inicio - origen.agendadaEn.getTime();
    return origen.estado === 'PROGRAMADA' &&
      origen.aceptaRecordatorios &&
      anticipacion >= 3 * HORA_MS &&
      faltan > 0 &&
      faltan <= DIA_MS &&
      enVentana
      ? 'ENVIAR'
      : 'OMITIR';
  }

  if (origen.estado !== 'PROGRAMADO') return 'OMITIR';
  const hoy = Date.parse(`${local.slice(0, 10)}T00:00:00Z`);
  const fechaEnvio = Date.parse(`${origen.fechaEnvio}T00:00:00Z`);
  const antiguedad = hoy - fechaEnvio;
  if (antiguedad > 30 * DIA_MS) return 'VENCER';
  return origen.aceptaRecordatorios && antiguedad >= 0 && enVentana ? 'ENVIAR' : 'OMITIR';
}
