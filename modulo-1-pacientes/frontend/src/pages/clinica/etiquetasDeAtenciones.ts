// Feature M1-009
import type { EstadoDeAtencion, TipoDeAtencion } from '../../api/atenciones';

export const ETIQUETA_TIPO_ATENCION: Record<TipoDeAtencion, string> = {
  CONSULTA: 'Consulta',
  CONTROL: 'Control',
  VACUNACION: 'Vacunación',
  URGENCIA: 'Urgencia',
  EVOLUCION: 'Evolución de hospitalizado',
};

export const ETIQUETA_ESTADO_ATENCION: Record<EstadoDeAtencion, string> = {
  BORRADOR: 'Borrador',
  FINALIZADA: 'Finalizada',
};

export const LARGO_MAXIMO_TEXTO_CLINICO = 5000;
export const MENSAJE_SIN_SERVICIOS = 'La atención necesita al menos un servicio para finalizarse.';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const esUuid = (texto: string) => UUID.test(texto.trim());

/** Reglas de la apertura (FR-002), para marcar el campo antes de enviar. */
export function validarApertura(b: {
  mascotaId: string;
  tipo: string;
  citaId: string;
  hospitalizacionId: string;
  motivo: string;
}): Record<string, string> {
  const errores: Record<string, string> = {};
  if (!esUuid(b.mascotaId)) errores.mascotaId = 'Indique la mascota (identificador de la ficha).';
  if (b.citaId.trim() !== '' && !esUuid(b.citaId))
    errores.citaId = 'La cita no es un identificador válido.';
  if (b.tipo === 'EVOLUCION' && b.hospitalizacionId.trim() === '') {
    errores.hospitalizacionId = 'Una evolución debe indicar la hospitalización.';
  } else if (b.tipo !== 'EVOLUCION' && b.hospitalizacionId.trim() !== '') {
    errores.hospitalizacionId = 'Solo una evolución indica la hospitalización.';
  } else if (b.hospitalizacionId.trim() !== '' && !esUuid(b.hospitalizacionId)) {
    errores.hospitalizacionId = 'La hospitalización no es un identificador válido.';
  }
  if (b.motivo.length > LARGO_MAXIMO_TEXTO_CLINICO) {
    errores.motivo = `Máximo ${LARGO_MAXIMO_TEXTO_CLINICO} caracteres.`;
  }
  return errores;
}
