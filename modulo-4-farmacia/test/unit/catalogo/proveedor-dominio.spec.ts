// Feature M4-001
// Dominio de proveedores: VO `Nit` (módulo 11) y entidad `Proveedor`. Sin Nest ni Prisma.
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { NitInvalidoError } from '../../../src/domain/errors/nit-invalido.error';
import {
  calcularDigitoDeVerificacion,
  Nit,
  normalizarNit,
} from '../../../src/domain/model/catalogo/nit';
import { Proveedor } from '../../../src/domain/model/catalogo/proveedor';

const AHORA = new Date('2026-12-04T15:30:00.000Z');
const base = {
  id: 'p0000000-0000-4000-8000-000000000001',
  clinicaId: 'c0000000-0000-4000-8000-000000000001',
  nit: '900123456',
  digitoVerificacion: '8',
  razonSocial: 'Distribuidora del Caribe S.A.S.',
};

describe('Nit', () => {
  it('calcula el dígito de verificación (el NIT 800197268 de la DIAN termina en 4)', () => {
    expect(calcularDigitoDeVerificacion('800197268')).toBe('4');
    expect(calcularDigitoDeVerificacion('900123456')).toBe('8');
    expect(calcularDigitoDeVerificacion('860001234')).toBe('1');
  });

  it('guarda el NIT sin puntos ni espacios y el dígito aparte (caso límite 2)', () => {
    const nit = Nit.de('900.123.456', ' 8 ');
    expect(nit.numero).toBe('900123456');
    expect(nit.digitoVerificacion).toBe('8');
    expect(nit.conGuion).toBe('900123456-8');
    expect(normalizarNit('900 123.456')).toBe('900123456');
  });

  it('rechaza con NIT_INVALIDO un dígito que no coincide, no numérico o un número mal formado', () => {
    expect(() => Nit.de('900123456', '7')).toThrow(NitInvalidoError);
    expect(() => Nit.de('900123456', 'K')).toThrow(NitInvalidoError);
    expect(() => Nit.de('900123456', '88')).toThrow(NitInvalidoError);
    expect(() => Nit.de('9001A3456', '8')).toThrow(NitInvalidoError);
    expect(() => Nit.de('1234', '0')).toThrow(NitInvalidoError);
  });

  it('un NIT ausente o que no es texto es DATOS_INVALIDOS con el campo', () => {
    expect(() => Nit.de(undefined, '8')).toThrow(DatosInvalidosError);
    expect(() => Nit.de('900123456', 8)).toThrow(DatosInvalidosError);
    expect(() => Nit.de('  ', '')).toThrow(DatosInvalidosError);
  });

  it('desdeGuardado no vuelve a validar', () => {
    expect(Nit.desdeGuardado('1', '9').conGuion).toBe('1-9');
  });
});

describe('Proveedor', () => {
  it('nace activo, con versión 1, datos limpios y correo en minúsculas', () => {
    const p = Proveedor.crear(
      {
        ...base,
        email: ' Pedidos@Proveedor.Example ',
        contacto: ' Marta ',
        telefono: '3001234567',
      },
      AHORA,
    );
    expect(p).toMatchObject({
      activo: true,
      version: 1,
      email: 'pedidos@proveedor.example',
      contacto: 'Marta',
      telefono: '3001234567',
      diasEntrega: null,
      direccion: null,
    });
    expect(p.nit.numero).toBe('900123456');
  });

  it('junta todas las faltas de datos en un solo DATOS_INVALIDOS con sus campos', () => {
    let error: DatosInvalidosError | undefined;
    try {
      Proveedor.crear(
        { ...base, razonSocial: '', email: 'sin-arroba', telefono: '12', diasEntrega: 400 },
        AHORA,
      );
    } catch (e) {
      error = e as DatosInvalidosError;
    }
    expect(error).toBeInstanceOf(DatosInvalidosError);
    const campos = (error!.detalles ?? []).map((d) => d.campo).sort();
    expect(campos).toEqual(['diasEntrega', 'email', 'razonSocial', 'telefono']);
  });

  it('los datos faltantes van antes que el NIT inválido', () => {
    expect(() =>
      Proveedor.crear({ ...base, razonSocial: '', digitoVerificacion: '1' }, AHORA),
    ).toThrow(DatosInvalidosError);
    expect(() => Proveedor.crear({ ...base, digitoVerificacion: '1' }, AHORA)).toThrow(
      NitInvalidoError,
    );
  });

  it('los textos que no son texto y los largos pasados del máximo son problemas', () => {
    expect(() => Proveedor.crear({ ...base, contacto: 5 }, AHORA)).toThrow(DatosInvalidosError);
    expect(() => Proveedor.crear({ ...base, ciudad: 'x'.repeat(101) }, AHORA)).toThrow(
      DatosInvalidosError,
    );
    expect(() => Proveedor.crear({ ...base, diasEntrega: 1.5 }, AHORA)).toThrow(
      DatosInvalidosError,
    );
    expect(
      Proveedor.crear({ ...base, diasEntrega: 0, email: '', ciudad: null }, AHORA),
    ).toMatchObject({
      diasEntrega: 0,
      email: null,
      ciudad: null,
    });
  });

  it('conDatos inactiva y reactiva sin cambiar la identidad, y devuelve un proveedor nuevo', () => {
    const original = Proveedor.crear(base, AHORA);
    const inactivo = original.conDatos({ ...base, activo: false }, AHORA);
    expect(inactivo).not.toBe(original);
    expect(inactivo.activo).toBe(false);
    expect(inactivo.id).toBe(original.id);
    expect(original.activo).toBe(true);
    expect(inactivo.conDatos({ ...base, activo: true }, AHORA).activo).toBe(true);
  });

  it('conDatos exige `activo` booleano y reemplaza lo que no se envía por vacío', () => {
    const original = Proveedor.crear({ ...base, contacto: 'Marta' }, AHORA);
    expect(() => original.conDatos({ ...base, activo: 'si' }, AHORA)).toThrow(DatosInvalidosError);
    expect(original.conDatos({ ...base, activo: true }, AHORA).contacto).toBeNull();
    expect(() =>
      original.conDatos({ ...base, digitoVerificacion: '1', activo: true }, AHORA),
    ).toThrow(NitInvalidoError);
  });
});
