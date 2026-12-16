// Feature M3-010
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { DatosAdquirienteIncompletosError } from '../../../src/domain/errors/datos-adquiriente-incompletos.error';
import {
  adquirienteDeTutor,
  adquirienteOtro,
  CONSUMIDOR_FINAL,
  exigirCorreoSiEsElectronica,
  leerSolicitudAdquiriente,
} from '../../../src/domain/model/facturas/adquiriente-factura';
import { tutor } from '../../support/pacientes';

const otro = {
  tipo: 'OTRO',
  tipoDocumento: 'NIT',
  numeroDocumento: '900123456',
  nombre: 'Empresa SAS',
};

describe('leerSolicitudAdquiriente', () => {
  it('sin objeto es el tutor', () => {
    expect(leerSolicitudAdquiriente(undefined)).toEqual({ tipo: 'TUTOR' });
    expect(leerSolicitudAdquiriente(null)).toEqual({ tipo: 'TUTOR' });
  });

  it('con TUTOR o CONSUMIDOR_FINAL ignora los demás campos', () => {
    expect(leerSolicitudAdquiriente({ tipo: 'TUTOR', nombre: 'x', email: 'no-es-correo' })).toEqual(
      {
        tipo: 'TUTOR',
      },
    );
    expect(leerSolicitudAdquiriente({ tipo: 'CONSUMIDOR_FINAL', tipoDocumento: 'XX' })).toEqual({
      tipo: 'CONSUMIDOR_FINAL',
    });
  });

  it('con OTRO recorta los textos y deja los opcionales', () => {
    expect(
      leerSolicitudAdquiriente({
        ...otro,
        nombre: '  Empresa SAS  ',
        email: ' contacto@empresa.test ',
        direccion: ' Calle 1 ',
        ciudad: '  ',
      }),
    ).toEqual({
      tipo: 'OTRO',
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456',
      nombre: 'Empresa SAS',
      email: 'contacto@empresa.test',
      direccion: 'Calle 1',
      ciudad: undefined,
    });
  });

  it.each([
    ['un tipo de adquiriente desconocido', { tipo: 'EMPRESA' }, 'adquiriente.tipo'],
    ['un adquiriente sin tipo', { nombre: 'x' }, 'adquiriente.tipo'],
    ['un adquiriente que no es objeto', 'TUTOR', 'adquiriente'],
    [
      'un tipo de documento inválido',
      { ...otro, tipoDocumento: 'TI' },
      'adquiriente.tipoDocumento',
    ],
    ['un correo mal formado', { ...otro, email: 'sin-arroba' }, 'adquiriente.email'],
    [
      'un correo de más de 254 caracteres',
      { ...otro, email: `${'a'.repeat(250)}@b.co` },
      'adquiriente.email',
    ],
    [
      'un documento de más de 30 caracteres',
      { ...otro, numeroDocumento: '1'.repeat(31) },
      'adquiriente.numeroDocumento',
    ],
    [
      'un nombre de más de 200 caracteres',
      { ...otro, nombre: 'n'.repeat(201) },
      'adquiriente.nombre',
    ],
    [
      'una dirección de más de 200 caracteres',
      { ...otro, direccion: 'd'.repeat(201) },
      'adquiriente.direccion',
    ],
    [
      'una ciudad de más de 100 caracteres',
      { ...otro, ciudad: 'c'.repeat(101) },
      'adquiriente.ciudad',
    ],
    ['un nombre que no es texto', { ...otro, nombre: 5 }, 'adquiriente.nombre'],
  ])('rechaza con 400 %s', (_nombre, entrada, campo) => {
    let error: unknown;
    try {
      leerSolicitudAdquiriente(entrada);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(DatosInvalidosError);
    expect((error as DatosInvalidosError).detalles?.map((d) => d.campo)).toContain(campo);
  });

  it('acepta los límites exactos', () => {
    expect(() =>
      leerSolicitudAdquiriente({
        ...otro,
        numeroDocumento: '1'.repeat(30),
        nombre: 'n'.repeat(200),
        direccion: 'd'.repeat(200),
        ciudad: 'c'.repeat(100),
        email: `${'a'.repeat(248)}@b.co`,
      }),
    ).not.toThrow();
  });

  it.each(['tipoDocumento', 'numeroDocumento', 'nombre'])(
    'con OTRO sin %s da 409 DATOS_ADQUIRIENTE_INCOMPLETOS',
    (campo) => {
      expect(() => leerSolicitudAdquiriente({ ...otro, [campo]: '   ' })).toThrow(
        DatosAdquirienteIncompletosError,
      );
      expect(() => leerSolicitudAdquiriente({ ...otro, [campo]: undefined })).toThrow(
        DatosAdquirienteIncompletosError,
      );
    },
  );

  it('un formato inválido (400) gana sobre un dato faltante (409)', () => {
    expect(() => leerSolicitudAdquiriente({ tipo: 'OTRO', tipoDocumento: 'TI' })).toThrow(
      DatosInvalidosError,
    );
  });
});

describe('datos del adquiriente', () => {
  it('del tutor copia los datos de M1 y conserva el tutorId', () => {
    expect(adquirienteDeTutor(tutor)).toEqual({
      tipo: 'TUTOR',
      tutorId: tutor.tutorId,
      nombre: 'Ana Gómez',
      tipoDocumento: 'CC',
      numeroDocumento: '0010823',
      email: 'ana@example.test',
      direccion: 'Calle 20 # 10-40',
      ciudad: 'Bogotá',
    });
  });

  it('del tutor sin correo, dirección ni ciudad deja nulos', () => {
    expect(
      adquirienteDeTutor({ ...tutor, email: null, direccion: ' ', ciudad: null }),
    ).toMatchObject({
      email: null,
      direccion: null,
      ciudad: null,
    });
  });

  it('consumidor final: CC 222222222222, sin correo ni tutor', () => {
    expect(CONSUMIDOR_FINAL).toEqual({
      tipo: 'CONSUMIDOR_FINAL',
      tutorId: null,
      nombre: 'Consumidor final',
      tipoDocumento: 'CC',
      numeroDocumento: '222222222222',
      email: null,
      direccion: null,
      ciudad: null,
    });
  });

  it('otro: sin tutorId', () => {
    expect(adquirienteOtro(leerSolicitudAdquiriente(otro))).toMatchObject({
      tipo: 'OTRO',
      tutorId: null,
      nombre: 'Empresa SAS',
      email: null,
    });
  });

  it('con facturación electrónica el tutor y otro necesitan correo; el consumidor final no', () => {
    const sinCorreo = adquirienteDeTutor({ ...tutor, email: null });
    expect(() => exigirCorreoSiEsElectronica(sinCorreo, true)).toThrow(
      DatosAdquirienteIncompletosError,
    );
    expect(() => exigirCorreoSiEsElectronica(sinCorreo, false)).not.toThrow();
    expect(() =>
      exigirCorreoSiEsElectronica(adquirienteOtro(leerSolicitudAdquiriente(otro)), true),
    ).toThrow(DatosAdquirienteIncompletosError);
    expect(() => exigirCorreoSiEsElectronica(CONSUMIDOR_FINAL, true)).not.toThrow();
    expect(() => exigirCorreoSiEsElectronica(adquirienteDeTutor(tutor), true)).not.toThrow();
  });
});
