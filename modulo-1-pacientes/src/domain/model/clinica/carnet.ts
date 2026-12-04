// Feature M1-015
// Carnet de vacunación (entidad «Carnet»): proyección de solo lectura de las vacunas aplicadas de una
// mascota y de las dosis que le faltan según el esquema de su especie (FR-001, FR-002, FR-004).
// Decisión de diseño (por confirmar con el equipo): la fecha sugerida de la primera dosis del esquema
// es nacimiento + edad mínima; la de cada dosis siguiente es la fecha en que se aplicó la dosis
// anterior (o, si aún está pendiente, su propia fecha sugerida) + el intervalo de esa dosis anterior.
// Estado con el día local de la clínica: VENCIDA si la fecha sugerida es anterior a hoy, PROXIMA si cae
// entre hoy y hoy + 30 días (ambos incluidos), AL_DIA si es posterior. Sin fecha de nacimiento la
// primera dosis queda sin fecha sugerida y PROXIMA, para que el veterinario la revise. Nada aquí
// guarda nada ni toca datos clínicos fuera de las vacunas (BR-001). Sin NestJS ni Prisma.
import { fechaLocal } from '../shared/fechas';
import { sumarDias } from '../catalogos/esquema-vacunacion';

export const ESTADOS_DE_DOSIS = ['AL_DIA', 'PROXIMA', 'VENCIDA'] as const;
export type EstadoDeDosis = (typeof ESTADOS_DE_DOSIS)[number];

/** Una dosis es «Próxima» si su fecha sugerida cae dentro de los próximos 30 días (FR-002). */
export const DIAS_DE_DOSIS_PROXIMA = 30;

/** Lo que el carnet necesita de una dosis activa del esquema. */
export interface DosisDeEsquema {
  dosisCodigo: string;
  nombre: string;
  orden: number;
  edadMinimaSemanas: number;
  /** Días hasta la dosis siguiente; nulo = última del esquema. */
  intervaloDias: number | null;
}

/** Una vacuna ya aplicada (la fila de `vacuna_aplicada` con lo que muestra el carnet). */
export interface VacunaDelCarnet {
  id: string;
  aplicadaEn: Date;
  nombreVacuna: string;
  dosisCodigo: string;
  dosisNombre: string;
  codigoLote: string;
  veterinarioNombre: string;
  /** `YYYY-MM-DD`; nula si el esquema no preveía otra dosis. */
  proximaDosisFecha: string | null;
}

export interface DosisPendiente {
  dosisCodigo: string;
  dosisNombre: string;
  /** `YYYY-MM-DD`; nula solo si no hay con qué calcularla (mascota sin fecha de nacimiento). */
  fechaSugerida: string | null;
  estado: EstadoDeDosis;
}

/** Estado de una dosis pendiente según su fecha sugerida y el día de hoy (ambos `YYYY-MM-DD`). */
export function estadoDeDosis(fechaSugerida: string | null, hoy: string): EstadoDeDosis {
  if (fechaSugerida === null) return 'PROXIMA';
  if (fechaSugerida < hoy) return 'VENCIDA';
  return fechaSugerida <= sumarDias(hoy, DIAS_DE_DOSIS_PROXIMA) ? 'PROXIMA' : 'AL_DIA';
}

/**
 * Las dosis activas del esquema que la mascota aún no tiene aplicada, en orden de esquema, con su
 * fecha sugerida y su estado. `fechaNacimiento` y `hoy` son `YYYY-MM-DD` (hoy = día local de la clínica).
 */
export function calcularPendientes(
  dosis: readonly DosisDeEsquema[],
  aplicadas: readonly VacunaDelCarnet[],
  fechaNacimiento: string | null,
  hoy: string,
  zona: string,
): DosisPendiente[] {
  // Si una dosis se aplicó más de una vez, cuenta la última.
  const ultimaAplicacion = new Map<string, string>();
  for (const v of [...aplicadas].sort((a, b) => a.aplicadaEn.getTime() - b.aplicadaEn.getTime())) {
    ultimaAplicacion.set(v.dosisCodigo, fechaLocal(v.aplicadaEn, zona));
  }
  const ordenadas = [...dosis].sort(
    (a, b) => a.orden - b.orden || a.dosisCodigo.localeCompare(b.dosisCodigo),
  );
  const pendientes: DosisPendiente[] = [];
  // Fecha (aplicada o sugerida) de la dosis anterior del esquema.
  let anterior: { dosis: DosisDeEsquema; fecha: string | null } | null = null;
  for (const d of ordenadas) {
    const aplicada = ultimaAplicacion.get(d.dosisCodigo) ?? null;
    let sugerida: string | null;
    if (anterior !== null && anterior.dosis.intervaloDias !== null) {
      sugerida =
        anterior.fecha === null ? null : sumarDias(anterior.fecha, anterior.dosis.intervaloDias);
    } else {
      // Primera del esquema (o la anterior no tiene intervalo): desde el nacimiento.
      sugerida =
        fechaNacimiento === null ? null : sumarDias(fechaNacimiento, d.edadMinimaSemanas * 7);
    }
    if (aplicada === null) {
      pendientes.push({
        dosisCodigo: d.dosisCodigo,
        dosisNombre: d.nombre,
        fechaSugerida: sugerida,
        estado: estadoDeDosis(sugerida, hoy),
      });
    }
    anterior = { dosis: d, fecha: aplicada ?? sugerida };
  }
  return pendientes;
}

export class Carnet {
  readonly aplicadas: readonly VacunaDelCarnet[];
  readonly pendientes: readonly DosisPendiente[];

  private constructor(
    aplicadas: readonly VacunaDelCarnet[],
    pendientes: readonly DosisPendiente[],
  ) {
    this.aplicadas = aplicadas;
    this.pendientes = pendientes;
  }

  /** Aplicadas de la más antigua a la más reciente (como un carnet en papel) y pendientes calculadas. */
  static componer(
    aplicadas: readonly VacunaDelCarnet[],
    dosis: readonly DosisDeEsquema[],
    fechaNacimiento: string | null,
    hoy: string,
    zona: string,
  ): Carnet {
    const ordenadas = [...aplicadas].sort(
      (a, b) => a.aplicadaEn.getTime() - b.aplicadaEn.getTime() || a.id.localeCompare(b.id),
    );
    return new Carnet(ordenadas, calcularPendientes(dosis, ordenadas, fechaNacimiento, hoy, zona));
  }

  /** Al día: ninguna dosis pendiente está próxima o vencida (FR-002). */
  get alDia(): boolean {
    return this.pendientes.every((p) => p.estado === 'AL_DIA');
  }
}
