// Feature BASE
// Decoradores de class-validator para decimales en texto: `"60000.00"`.
import { registerDecorator, type ValidationOptions } from 'class-validator';
import {
  esCantidadTexto,
  esImporteTexto,
  esPorcentajeTexto,
} from '../../../../../domain/model/shared/decimal-texto';

function decorador(
  nombre: string,
  validar: (valor: unknown) => boolean,
  mensajePorDefecto: string,
): (opciones?: ValidationOptions) => PropertyDecorator {
  return (opciones?: ValidationOptions) => (objeto: object, propiedad: string | symbol) => {
    registerDecorator({
      name: nombre,
      target: objeto.constructor,
      propertyName: propiedad as string,
      options: { message: mensajePorDefecto, ...opciones },
      validator: { validate: (valor: unknown) => validar(valor) },
    });
  };
}

/** Importe: texto decimal con hasta 2 decimales, mayor o igual que 0. */
export const EsImporteTexto = decorador(
  'esImporteTexto',
  esImporteTexto,
  'Debe ser un importe como texto decimal con hasta 2 decimales (por ejemplo "60000.00")',
);

/** Cantidad: texto decimal con hasta 2 decimales, mayor que 0. */
export const EsCantidadTexto = decorador(
  'esCantidadTexto',
  esCantidadTexto,
  'Debe ser una cantidad como texto decimal mayor que 0 con hasta 2 decimales',
);

/** Porcentaje: texto decimal con hasta 2 decimales entre 0 y 100. */
export const EsPorcentajeTexto = decorador(
  'esPorcentajeTexto',
  esPorcentajeTexto,
  'Debe ser un porcentaje como texto decimal entre 0 y 100 con hasta 2 decimales',
);
