// Feature BASE
// ValidationPipe global: los errores de class-validator se vuelven 400 `DATOS_INVALIDOS` con
// `detalles` (`campo` con ruta anidada y `problema`).
import { ValidationError, ValidationPipe } from '@nestjs/common';
import { DatosInvalidosError, type DetalleError } from '../../../../../domain/errors/error-dominio';

export function aplanarErroresDeValidacion(
  errores: ValidationError[],
  prefijo = '',
): DetalleError[] {
  return errores.flatMap((error) => {
    const campo = prefijo === '' ? error.property : `${prefijo}.${error.property}`;
    const propios = Object.values(error.constraints ?? {}).map((problema) => ({ campo, problema }));
    const hijos = aplanarErroresDeValidacion(error.children ?? [], campo);
    return [...propios, ...hijos];
  });
}

export function crearPipeValidacion(): ValidationPipe {
  return new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    exceptionFactory: (errores) => new DatosInvalidosError(aplanarErroresDeValidacion(errores)),
  });
}
