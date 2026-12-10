// Feature M2-001
import { FranjaSuperpuestaError } from '../../errors/horarios.error';
import { fechaConOffset, inicioDelDiaLocal, desplazamientoMinutos } from '../shared/fechas';
import { rangosSeCruzan, type Rango } from './bloqueo';
import { Franja, type DatosFranja } from './franja';

export interface VeterinarioPlataforma {
  veterinarioId: string;
  nombre: string;
  sedes: string[];
}

export interface AgendaGuardada extends VeterinarioPlataforma {
  activoEnM0: boolean;
  sincronizadoEn: Date;
  version: number;
  franjas: DatosFranja[];
}

export class AgendaVeterinario {
  static reemplazarFranjas(datos: readonly DatosFranja[]): DatosFranja[] {
    const franjas = datos
      .map((franja) => new Franja(franja))
      .sort((a, b) => a.datos.diaSemana - b.datos.diaSemana || a.inicio - b.inicio);
    for (let indice = 1; indice < franjas.length; indice++) {
      const anterior = franjas[indice - 1];
      const actual = franjas[indice];
      if (anterior.datos.diaSemana === actual.datos.diaSemana && actual.inicio < anterior.fin) {
        throw new FranjaSuperpuestaError();
      }
    }
    return franjas.map((franja) => franja.datos);
  }
}

/** Comprueba que el espacio completo cabe en franjas contiguas de la sede. */
export function horarioCubre(
  datos: readonly DatosFranja[],
  sedeId: string,
  rango: Rango,
  zona: string,
): boolean {
  if (!(rango.inicio < rango.fin)) return false;
  const inicio = local(rango.inicio, zona);
  const fin = local(rango.fin, zona);
  const medianocheSiguiente =
    fin.dia === inicio.dia + 1 &&
    fin.minuto === 0 &&
    rango.fin.getTime() ===
      inicioDelDiaLocal(fechaConOffset(rango.fin, zona).slice(0, 10), zona).getTime();
  if (fin.dia !== inicio.dia && !medianocheSiguiente) return false;
  const limite = medianocheSiguiente ? 1440 : fin.minuto;
  if (limite < inicio.minuto) return false;

  const diaSemana = ((((inicio.dia + 3) % 7) + 7) % 7) + 1;
  const franjas = datos
    .filter((f) => f.sedeId === sedeId && f.diaSemana === diaSemana)
    .map((f) => new Franja(f))
    .sort((a, b) => a.inicio - b.inicio);
  let cubiertoHasta = inicio.minuto;
  for (const franja of franjas) {
    if (franja.inicio > cubiertoHasta) return false;
    if (franja.fin <= cubiertoHasta) continue;
    cubiertoHasta = franja.fin;
    if (cubiertoHasta >= limite) return true;
  }
  return false;
}

function local(instante: Date, zona: string): { dia: number; minuto: number } {
  const minutos = instante.getTime() / 60_000 + desplazamientoMinutos(instante, zona);
  const dia = Math.floor(minutos / 1440);
  return { dia, minuto: minutos - dia * 1440 };
}

export function horarioSinBloqueos(
  agenda: AgendaGuardada,
  sedeId: string,
  rango: Rango,
  zona: string,
  bloqueos: readonly Rango[],
): boolean {
  return (
    agenda.activoEnM0 &&
    horarioCubre(agenda.franjas, sedeId, rango, zona) &&
    !bloqueos.some((bloqueo) => rangosSeCruzan(bloqueo, rango))
  );
}
