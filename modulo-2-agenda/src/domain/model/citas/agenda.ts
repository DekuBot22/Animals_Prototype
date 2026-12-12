// Feature M2-006
// Feature M2-007
// Feature M2-008
import { CitaNoEncontradaError } from '../../errors/cita-no-encontrada.error';
import { DatosInvalidosError } from '../../errors/error-dominio';
import type { Rango } from '../horarios/bloqueo';
import type { CitaEnAgenda } from '../horarios/cita-en-agenda';
import { esFechaYmd, fechaConOffset, inicioDelDiaLocal } from '../shared/fechas';
import { calcularEnZona } from './calcular-en-zona';
import { rangoDelDia } from './calculadora-disponibilidad';
import type { FichaPaciente } from './ficha-paciente';

const MS_POR_DIA = 86_400_000;
export const ESTADOS_AGENDA = [
  'PROGRAMADA',
  'EN_SALA',
  'EN_ATENCION',
  'ATENDIDA',
  'CANCELADA',
  'NO_ASISTIO',
] as const;

export type EstadoAgenda = (typeof ESTADOS_AGENDA)[number];

export class Agenda {
  readonly rango: Rango;

  constructor(desde: string, hasta: string, zona: string) {
    if (!esFechaYmd(desde) || !esFechaYmd(hasta)) {
      throw new DatosInvalidosError([
        {
          campo: !esFechaYmd(desde) ? 'desde' : 'hasta',
          problema: 'Indique una fecha válida en formato AAAA-MM-DD.',
        },
      ]);
    }

    const diferencia = Date.parse(hasta) - Date.parse(desde);
    if (diferencia < 0) {
      throw new DatosInvalidosError([
        { campo: 'hasta', problema: 'La fecha final debe ser igual o posterior a la inicial.' },
      ]);
    }
    if (diferencia / MS_POR_DIA + 1 > 31) {
      throw new DatosInvalidosError([
        { campo: 'hasta', problema: 'Consulte un rango de hasta 31 días.' },
      ]);
    }

    this.rango = {
      inicio: calcularEnZona('desde', () => inicioDelDiaLocal(desde, zona)),
      fin: calcularEnZona('hasta', () => rangoDelDia(hasta, zona).fin),
    };
  }
}

export interface CitaAgendaGuardada extends CitaEnAgenda {
  tipo: 'PROGRAMADA' | 'URGENCIA';
  estado: EstadoAgenda;
  mascotaId: string;
  tutorNombre: string;
  veterinarioId: string | null;
  veterinarioNombre: string | null;
  servicioId: string | null;
  servicioNombre: string | null;
  llegadaEn: Date | null;
  version: number;
}

export interface DetalleCitaGuardada extends CitaAgendaGuardada {
  especieNombre: string;
  alertas: FichaPaciente['mascota']['alertas'];
  tutorId: string;
  tutorEmail: string | null;
  tutorTelefono: string | null;
  motivo: string | null;
  notas: string | null;
  zonaHoraria?: string;
}

export function exigirCitaEnSede<T extends { sedeId: string }>(
  cita: T | null,
  sedes: readonly string[],
): T {
  if (!cita || !sedes.includes(cita.sedeId)) throw new CitaNoEncontradaError();
  return cita;
}

export function proyectarCita(cita: CitaAgendaGuardada, zona: string, activo: boolean) {
  return {
    citaId: cita.citaId,
    tipo: cita.tipo,
    estado: cita.estado,
    inicio: fechaConOffset(cita.inicio, zona),
    fin: fechaConOffset(cita.fin, zona),
    llegadaEn: cita.llegadaEn ? fechaConOffset(cita.llegadaEn, zona) : null,
    version: cita.version,
    mascota: { mascotaId: cita.mascotaId, nombre: cita.mascotaNombre },
    tutorNombre: cita.tutorNombre,
    servicio:
      cita.servicioId && cita.servicioNombre !== null
        ? { servicioId: cita.servicioId, nombre: cita.servicioNombre }
        : null,
    veterinario:
      cita.veterinarioId && cita.veterinarioNombre !== null
        ? { veterinarioId: cita.veterinarioId, nombre: cita.veterinarioNombre, activo }
        : null,
  };
}

export function proyectarDetalle(cita: DetalleCitaGuardada, zona: string, activo: boolean) {
  const { tutorNombre, mascota, ...resumen } = proyectarCita(cita, zona, activo);
  return {
    ...resumen,
    mascota: { ...mascota, especie: cita.especieNombre, alertas: cita.alertas },
    tutor: {
      tutorId: cita.tutorId,
      nombre: tutorNombre,
      email: cita.tutorEmail,
      telefono: cita.tutorTelefono,
    },
    motivo: cita.motivo,
    notas: cita.notas,
  };
}
