// Feature M4-011
// Configuración de las alertas de una clínica: con cuántos días de anticipación se avisa un
// vencimiento (FR-003: 1 a 365, por defecto 60). Una clínica sin fila usa el valor por defecto con
// versión 0; la primera vez que el administrador la cambia se crea con versión 1. Sin NestJS ni Prisma.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';

export const DIAS_AVISO_POR_DEFECTO = 60;
export const DIAS_AVISO_MINIMO = 1;
export const DIAS_AVISO_MAXIMO = 365;

export interface ConfiguracionAlertas {
  clinicaId: string;
  diasAvisoVencimiento: number;
  /** 0 mientras la clínica no ha guardado la suya (se usa el valor por defecto). */
  version: number;
}

export function configuracionPorDefecto(clinicaId: string): ConfiguracionAlertas {
  return { clinicaId, diasAvisoVencimiento: DIAS_AVISO_POR_DEFECTO, version: 0 };
}

export const esDiasDeAvisoValido = (valor: unknown): valor is number =>
  typeof valor === 'number' &&
  Number.isInteger(valor) &&
  valor >= DIAS_AVISO_MINIMO &&
  valor <= DIAS_AVISO_MAXIMO;

export const MENSAJE_DIAS_DE_AVISO = `Debe ser un número entero de ${DIAS_AVISO_MINIMO} a ${DIAS_AVISO_MAXIMO}`;

/** Valida el cuerpo del cambio y junta las faltas en un solo `DATOS_INVALIDOS`. */
export function validarCambioDeConfiguracion(
  diasAvisoVencimiento: unknown,
  version: unknown,
): { diasAvisoVencimiento: number; version: number | undefined } {
  const problemas: DetalleError[] = [];
  if (!esDiasDeAvisoValido(diasAvisoVencimiento)) {
    problemas.push({ campo: 'diasAvisoVencimiento', problema: MENSAJE_DIAS_DE_AVISO });
  }
  const versionValida =
    version === undefined ||
    (typeof version === 'number' && Number.isInteger(version) && version >= 0);
  if (!versionValida) {
    problemas.push({ campo: 'version', problema: 'Debe ser un número entero de 0 en adelante' });
  }
  if (problemas.length > 0) throw new DatosInvalidosError(problemas);
  return {
    diasAvisoVencimiento: diasAvisoVencimiento as number,
    version: typeof version === 'number' ? version : undefined,
  };
}
