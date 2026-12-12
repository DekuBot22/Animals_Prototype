// Feature BASE
// ValidationPipe global: los errores de class-validator se vuelven 400 `DATOS_INVALIDOS` con
// `detalles` (`campo` con ruta anidada y `problema`).
import { type ArgumentMetadata, ValidationError, ValidationPipe } from '@nestjs/common';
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

function detallesDeCaracterNulo(valor: unknown, campo: string): DetalleError[] {
  const detalles: DetalleError[] = [];
  const pendientes = [{ valor, campo }];
  while (pendientes.length > 0) {
    const actual = pendientes.pop()!;
    if (typeof actual.valor === 'string') {
      if (actual.valor.includes('\u0000')) {
        detalles.push({ campo: actual.campo, problema: 'No puede contener el carácter nulo.' });
      }
      continue;
    }
    if (actual.valor === null || typeof actual.valor !== 'object') continue;

    const prototipo: unknown = Object.getPrototypeOf(actual.valor);
    if (!Array.isArray(actual.valor) && prototipo !== Object.prototype && prototipo !== null) {
      continue;
    }
    const hijos: [string, unknown][] = Object.entries(actual.valor);
    for (const [clave, hijo] of hijos.reverse()) {
      pendientes.push({
        valor: hijo,
        campo: actual.campo === '' ? clave : `${actual.campo}.${clave}`,
      });
    }
  }
  return detalles;
}

class PipeValidacionHttp extends ValidationPipe {
  override async transform(valor: unknown, metadata: ArgumentMetadata): Promise<unknown> {
    if (metadata.type === 'body' || metadata.type === 'query' || metadata.type === 'param') {
      const detalles = detallesDeCaracterNulo(valor, metadata.data ?? '');
      if (detalles.length > 0) throw new DatosInvalidosError(detalles);
    }
    return super.transform(valor, metadata);
  }
}

export function crearPipeValidacion(): ValidationPipe {
  return new PipeValidacionHttp({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    exceptionFactory: (errores) => new DatosInvalidosError(aplanarErroresDeValidacion(errores)),
  });
}
