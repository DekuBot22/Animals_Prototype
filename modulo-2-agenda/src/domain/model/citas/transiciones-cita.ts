// Feature M2-007
import { TransicionNoPermitidaError } from '../../errors/transicion-no-permitida.error';
import type { EstadoAgenda } from './agenda';

const transiciones = {
  reprogramar: { PROGRAMADA: 'PROGRAMADA' },
  cancelar: { PROGRAMADA: 'CANCELADA', EN_SALA: 'CANCELADA' },
  llegada: { PROGRAMADA: 'EN_SALA' },
  inasistencia: { PROGRAMADA: 'NO_ASISTIO' },
  tomar: { EN_SALA: 'EN_ATENCION' },
  devolver: { EN_ATENCION: 'EN_SALA' },
  cancelarPorMascotaInactiva: { PROGRAMADA: 'CANCELADA', EN_SALA: 'CANCELADA' },
} as const satisfies Record<string, Partial<Record<EstadoAgenda, EstadoAgenda>>>;

export function transicionDeCita<A extends keyof typeof transiciones>(
  accion: A,
  estado: EstadoAgenda,
): (typeof transiciones)[A][keyof (typeof transiciones)[A]] {
  const permitidas = transiciones[accion];
  if (!Object.prototype.hasOwnProperty.call(permitidas, estado))
    throw new TransicionNoPermitidaError();
  return permitidas[estado as keyof typeof permitidas];
}
