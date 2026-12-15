// Feature M3-001
import { NoAutenticadoError, ProhibidoError } from '../../../domain/errors/error-dominio';
import { fechaLocal } from '../../../domain/model/shared/fechas';
import type { CambioFiscal } from '../../../domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';

export function cambioFiscal(
  contexto: ContextoPeticionPort,
  clinicaEsperada?: string,
): CambioFiscal {
  const clinicaId = contexto.clinicaId();
  if (clinicaEsperada !== undefined && clinicaId !== clinicaEsperada) throw new ProhibidoError();
  const { usuarioId } = contexto.obtener();
  if (!usuarioId) throw new NoAutenticadoError();
  return { clinicaId, usuarioId };
}

export function contextoFiscal(
  contexto: ContextoPeticionPort,
  reloj: RelojPort,
  clinicaId?: string,
) {
  const cambio = cambioFiscal(contexto, clinicaId);
  return { cambio, hoy: fechaLocal(reloj.ahora(), contexto.obtener().zonaHoraria) };
}
