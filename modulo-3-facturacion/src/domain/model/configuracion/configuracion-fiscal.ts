// Feature M3-001
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { Nit } from './nit';

export const AMBIENTES = ['PRUEBAS', 'PRODUCCION'] as const;
export type Ambiente = (typeof AMBIENTES)[number];

export interface DatosEmisor {
  razonSocial: string;
  nit: string;
  digitoVerificacion: string;
  responsableIva: boolean;
  direccion: string;
  ciudad: string;
  telefono: string;
  email: string;
  facturacionElectronicaActiva: boolean;
  ambiente: Ambiente;
}

export interface ConfiguracionFiscal extends DatosEmisor {
  version: number;
}

export function validarEmisor(datos: DatosEmisor): DatosEmisor {
  const nit = new Nit(datos.nit, datos.digitoVerificacion);
  const textos = {
    razonSocial: datos.razonSocial.trim(),
    direccion: datos.direccion.trim(),
    ciudad: datos.ciudad.trim(),
    telefono: datos.telefono.trim(),
    email: datos.email.trim(),
  };
  const limites = { razonSocial: 200, direccion: 250, ciudad: 100, telefono: 40, email: 254 };
  const detalles: DetalleError[] = (Object.keys(textos) as Array<keyof typeof textos>).flatMap(
    (campo) =>
      textos[campo] && textos[campo].length <= limites[campo]
        ? []
        : [{ campo, problema: `Es obligatorio y admite hasta ${limites[campo]} caracteres.` }],
  );
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(textos.email)) {
    detalles.push({ campo: 'email', problema: 'Ingrese un correo electrónico válido.' });
  }
  if (!AMBIENTES.includes(datos.ambiente)) {
    detalles.push({ campo: 'ambiente', problema: 'Seleccione Pruebas o Producción.' });
  }
  if (detalles.length) throw new DatosInvalidosError(detalles);
  return { ...datos, ...textos, nit: nit.numero, digitoVerificacion: nit.digitoVerificacion };
}
