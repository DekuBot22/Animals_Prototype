// Feature M1-003
// Dominio de tutores: documento de identidad, reglas del tutor y datos del evento.
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { DocumentoInvalidoError } from '../../../src/domain/errors/documento-invalido.error';
import { DocumentoIdentidad } from '../../../src/domain/model/registro/documento-identidad';
import { Tutor } from '../../../src/domain/model/registro/tutor';
import { datosDeTutorActualizado } from '../../../src/domain/model/registro/tutor-actualizado';

const AHORA = new Date('2026-12-03T15:00:00Z');
const base = (cambios: Record<string, unknown> = {}) => ({
  id: 't-1',
  clinicaId: 'c-1',
  tipoDocumento: 'CC',
  numeroDocumento: '1082345678',
  nombres: 'Ana',
  apellidos: 'Pérez',
  email: 'ana@example.com',
  telefono: '3001234567',
  ...cambios,
});
const crear = (cambios: Record<string, unknown> = {}) => Tutor.crear(base(cambios), AHORA);
const detallesDe = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as DatosInvalidosError).detalles;
  }
  throw new Error('no lanzó');
};

describe('DocumentoIdentidad (FR-002)', () => {
  it.each([
    ['CC', '12345'],
    ['CC', '1234567890'],
    ['NIT', '900123456'],
    ['NIT', '9001234567'],
    ['CE', 'A1B2'],
    ['PASAPORTE', 'A'.repeat(20)],
    ['PPT', '0000'],
  ])('%s %s es válido', (tipo, numero) => {
    expect(DocumentoIdentidad.de(tipo, numero).numero).toBe(numero);
  });

  it.each([
    ['CC', '1234'],
    ['CC', '12345678901'],
    ['CC', '12AB5'],
    ['CC', '1 2345'],
    ['NIT', '12345678'],
    ['NIT', '12345678901'],
    ['NIT', '900123456-7'],
    ['CE', 'A1B'],
    ['PASAPORTE', 'A'.repeat(21)],
    ['PPT', 'AB-123'],
  ])('%s %s es DOCUMENTO_INVALIDO y el detalle no repite el número', (tipo, numero) => {
    try {
      DocumentoIdentidad.de(tipo, numero);
      throw new Error('no lanzó');
    } catch (e) {
      expect(e).toBeInstanceOf(DocumentoInvalidoError);
      expect((e as DocumentoInvalidoError).http).toBe(400);
      expect(JSON.stringify((e as DocumentoInvalidoError).detalles)).not.toContain(numero.trim());
    }
  });

  it('CE, PASAPORTE y PPT se guardan en mayúsculas; CC y NIT no se tocan', () => {
    expect(DocumentoIdentidad.de('CE', ' ab12 ').numero).toBe('AB12');
    expect(DocumentoIdentidad.de('CC', ' 12345 ').numero).toBe('12345');
  });

  it('un tipo desconocido o un número ausente es DATOS_INVALIDOS', () => {
    expect(() => DocumentoIdentidad.de('DNI', '12345')).toThrow(DatosInvalidosError);
    expect(() => DocumentoIdentidad.de('CC', undefined)).toThrow(DatosInvalidosError);
    expect(() => DocumentoIdentidad.de('CC', 12345)).toThrow(DatosInvalidosError);
    expect(() => DocumentoIdentidad.de('CC', '   ')).toThrow(DatosInvalidosError);
  });

  it('igualA compara tipo y número; enmascarado deja solo los 4 últimos (NFR-001)', () => {
    const a = DocumentoIdentidad.de('CC', '1082345678');
    expect(a.igualA(DocumentoIdentidad.de('CC', '1082345678'))).toBe(true);
    expect(a.igualA(DocumentoIdentidad.de('CE', '1082345678'))).toBe(false);
    expect(a.enmascarado()).toBe('******5678');
    expect(a.enmascarado()).not.toContain('108234');
    expect(DocumentoIdentidad.de('CC', '12345').enmascarado()).toBe('*2345');
  });
});

describe('Tutor.crear', () => {
  it('nace sin autorización de recordatorios, versión 1 y datos recortados (FR-004)', () => {
    const t = crear({ nombres: '  Ana ', email: ' Ana@Example.COM ', direccion: '  ' });
    expect(t).toMatchObject({
      nombres: 'Ana',
      email: 'ana@example.com',
      direccion: null,
      aceptaRecordatorios: false,
      version: 1,
      nombre: 'Ana Pérez',
    });
    expect(t.actualizadoEn).toBe(AHORA);
  });

  it('la autorización solo se marca con true explícito', () => {
    expect(crear({ aceptaRecordatorios: true }).aceptaRecordatorios).toBe(true);
    expect(crear({ aceptaRecordatorios: false }).aceptaRecordatorios).toBe(false);
    expect(crear({ aceptaRecordatorios: null }).aceptaRecordatorios).toBe(false);
    expect(crear({ aceptaRecordatorios: undefined }).aceptaRecordatorios).toBe(false);
    expect(() => crear({ aceptaRecordatorios: 'true' })).toThrow(DatosInvalidosError);
    expect(() => crear({ aceptaRecordatorios: 1 })).toThrow(DatosInvalidosError);
  });

  it('con NIT el nombre es la razón social y no lleva apellidos', () => {
    const t = crear({
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456',
      nombres: 'Vet SAS',
      apellidos: undefined,
    });
    expect(t).toMatchObject({ apellidos: null, nombre: 'Vet SAS' });
    expect(
      detallesDe(() =>
        crear({ tipoDocumento: 'NIT', numeroDocumento: '900123456', apellidos: 'X' }),
      ),
    ).toEqual([{ campo: 'apellidos', problema: 'Un NIT lleva solo la razón social' }]);
    expect(
      detallesDe(() =>
        crear({ tipoDocumento: 'NIT', numeroDocumento: '900123456', nombres: '', apellidos: '' }),
      ),
    ).toEqual([{ campo: 'nombres', problema: 'La razón social es obligatoria' }]);
  });

  it('junta todos los problemas de datos en un solo error con su campo', () => {
    expect(
      detallesDe(() =>
        crear({
          nombres: '',
          apellidos: '',
          email: 'x',
          telefono: '12',
          aceptaRecordatorios: 'si',
        }),
      ),
    ).toEqual([
      { campo: 'nombres', problema: 'Los nombres son obligatorios' },
      { campo: 'apellidos', problema: 'Los apellidos son obligatorios' },
      { campo: 'email', problema: 'El correo no tiene un formato válido' },
      { campo: 'telefono', problema: 'El teléfono debe tener de 7 a 15 dígitos' },
      { campo: 'aceptaRecordatorios', problema: 'Debe ser verdadero o falso' },
    ]);
  });

  it('con datos faltantes y documento mal formado gana DATOS_INVALIDOS; con datos completos, DOCUMENTO_INVALIDO', () => {
    expect(() => crear({ nombres: '', numeroDocumento: '12AB' })).toThrow(DatosInvalidosError);
    expect(() => crear({ numeroDocumento: '12AB' })).toThrow(DocumentoInvalidoError);
  });

  it('respeta los largos máximos y el tipo de cada campo', () => {
    expect(() => crear({ nombres: 'a'.repeat(151) })).toThrow(DatosInvalidosError);
    expect(() => crear({ nombres: 'a'.repeat(150) })).not.toThrow();
    expect(() => crear({ direccion: 'a'.repeat(201) })).toThrow(DatosInvalidosError);
    expect(() => crear({ ciudad: 'a'.repeat(101) })).toThrow(DatosInvalidosError);
    expect(() => crear({ email: `${'a'.repeat(250)}@b.co` })).toThrow(DatosInvalidosError);
    expect(() => crear({ ciudad: 5 })).toThrow(DatosInvalidosError);
    expect(() => crear({ nombres: 5 })).toThrow(DatosInvalidosError);
  });
});

describe('Tutor.conDatos y cambioElContactoRespectoDe (FR-007)', () => {
  const actual = crear({ aceptaRecordatorios: true });
  const editar = (cambios: Record<string, unknown>) => actual.conDatos(base(cambios), AHORA);

  it.each([
    ['nombres', { nombres: 'Anita' }],
    ['apellidos', { apellidos: 'Gómez' }],
    ['número de documento', { numeroDocumento: '1082345679' }],
    ['tipo de documento', { tipoDocumento: 'CE', numeroDocumento: 'AB12345' }],
    ['correo', { email: 'otro@example.com' }],
    ['quitar el correo', { email: null }],
    ['teléfono', { telefono: '3109999999' }],
    ['autorización', { aceptaRecordatorios: false }],
  ])('cambiar %s cuenta como cambio de contacto', (_n, cambio) => {
    const nuevo = editar({ aceptaRecordatorios: true, ...cambio });
    expect(nuevo.cambioElContactoRespectoDe(actual)).toBe(true);
  });

  it.each([
    ['dirección', { direccion: 'Calle 1' }],
    ['ciudad', { ciudad: 'Santa Marta' }],
    ['nada', {}],
    ['el mismo correo con otras mayúsculas', { email: 'ANA@example.com' }],
  ])('cambiar %s NO cuenta como cambio de contacto', (_n, cambio) => {
    const nuevo = editar({ aceptaRecordatorios: true, ...cambio });
    expect(nuevo.cambioElContactoRespectoDe(actual)).toBe(false);
  });

  it('sin autorización en el cuerpo se conserva la actual; conserva id, clínica y versión leída', () => {
    const nuevo = actual.conDatos(base(), AHORA);
    expect(nuevo.aceptaRecordatorios).toBe(true);
    expect(nuevo).toMatchObject({ id: 't-1', clinicaId: 'c-1', version: 1 });
    expect(nuevo).not.toBe(actual);
  });
});

describe('datosDeTutorActualizado (T009)', () => {
  it('arma los datos del contrato con fechas en la zona de la clínica', () => {
    const t = crear({ aceptaRecordatorios: true });
    expect(datosDeTutorActualizado(t, AHORA, 'America/Bogota')).toEqual({
      motivo: 'DATOS_DE_CONTACTO',
      mascotaId: null,
      tutor: {
        tutorId: 't-1',
        nombre: 'Ana Pérez',
        tipoDocumento: 'CC',
        numeroDocumento: '1082345678',
        email: 'ana@example.com',
        telefono: '3001234567',
        aceptaRecordatorios: true,
      },
      actualizadoEn: '2026-12-03T10:00:00-05:00',
    });
  });

  it('un tutor sin correo ni teléfono viaja con nulos', () => {
    const t = crear({ email: undefined, telefono: undefined });
    const { tutor } = datosDeTutorActualizado(t, AHORA, 'America/Bogota');
    expect([tutor.email, tutor.telefono]).toEqual([null, null]);
  });
});
