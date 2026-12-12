// Feature M2-010
import { TransicionNoPermitidaError } from '../../errors/transicion-no-permitida.error';
import type { EstadoAgenda } from './agenda';

export function registrarAtencion(
  estado: EstadoAgenda,
  atencionGuardadaId: string | null,
  atencionId: string,
): 'APLICAR' | 'IGNORAR' {
  if (estado !== 'ATENDIDA') return 'APLICAR';
  if (atencionGuardadaId?.toLowerCase() === atencionId.toLowerCase()) return 'IGNORAR';
  throw new TransicionNoPermitidaError();
}
