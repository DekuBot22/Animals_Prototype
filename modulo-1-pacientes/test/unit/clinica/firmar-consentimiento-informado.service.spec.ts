// Feature M1-012
// Unitarias de M1-012: la firma PNG, la validación del consentimiento, la inmutabilidad del puerto y
// la regla de finalización con puertos simulados (sin Nest ni base).
import { ConsentimientoRequeridoError } from '../../../src/domain/errors/consentimiento-requerido.error';
import { FirmaInvalidaError } from '../../../src/domain/errors/firma-invalida.error';
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { ReglaConsentimientoRequerido } from '../../../src/application/services/clinica/consentimiento-requerido-al-finalizar';
import {
  ConsentimientoInformado,
  resumenDe,
  validarConsentimiento,
} from '../../../src/domain/model/clinica/consentimiento-informado';
import { firmaABase64, validarFirmaPng } from '../../../src/domain/model/clinica/firma-png';
import type { ContextoFinalizacionAtencion } from '../../../src/domain/model/clinica/contexto-finalizacion-atencion';
import {
  AlmacenConsentimientos,
  ConsentimientosMemoria,
} from '../../support/consentimientos-memoria';
import {
  bytesPngMinimo,
  firmaJpegBase64,
  firmaPngBase64,
  firmaPngDeTamanoBase64,
} from '../../support/firma-ejemplo';

const pedido = (c: object = {}) => ({
  tipo: 'CIRUGIA',
  texto: 'Texto  ',
  firmante: { tipo: 'TUTOR', nombre: ' Ana ', tipoDocumento: 'CC', numeroDocumento: '1082345678' },
  firmaPng: firmaPngBase64(),
  ...c,
});

describe('firma PNG', () => {
  it('acepta un PNG válido y devuelve los mismos bytes; el base64 de vuelta es idéntico', () => {
    const bytes = validarFirmaPng(firmaPngBase64());
    expect(Buffer.from(bytes).equals(bytesPngMinimo())).toBe(true);
    expect(firmaABase64(bytes)).toBe(firmaPngBase64());
  });
  it('rechaza lo que no es un PNG de hasta 200 KB', () => {
    for (const malo of [
      firmaJpegBase64(),
      firmaPngDeTamanoBase64(200 * 1024 + 1),
      '',
      'abc',
      null,
      7,
    ]) {
      expect(() => validarFirmaPng(malo)).toThrow(FirmaInvalidaError);
    }
    expect(validarFirmaPng(firmaPngDeTamanoBase64(200 * 1024))).toHaveLength(200 * 1024);
  });
});

describe('validarConsentimiento', () => {
  it('guarda el texto tal cual y recorta solo el nombre del firmante', () => {
    const v = validarConsentimiento(pedido());
    expect(v.texto).toBe('Texto  ');
    expect(v.firmante.nombre).toBe('Ana');
    expect(v.firmante.relacionConTutor).toBeNull();
  });
  it('la relación solo aplica a una persona autorizada', () => {
    const f = {
      tipo: 'AUTORIZADO',
      nombre: 'Luis',
      tipoDocumento: 'CC',
      numeroDocumento: '79123456',
    };
    expect(
      validarConsentimiento(pedido({ firmante: { ...f, relacionConTutor: ' Hermano ' } })).firmante
        .relacionConTutor,
    ).toBe('Hermano');
    expect(() =>
      validarConsentimiento(pedido({ firmante: { ...f, tipo: 'TUTOR', relacionConTutor: 'x' } })),
    ).toThrow(DatosInvalidosError);
  });
  it('los problemas de datos van antes que la firma', () => {
    expect(() => validarConsentimiento(pedido({ tipo: 'X', firmaPng: 'mal' }))).toThrow(
      DatosInvalidosError,
    );
    expect(() => validarConsentimiento(pedido({ firmaPng: 'mal' }))).toThrow(FirmaInvalidaError);
  });
});

describe('inmutabilidad (FR-003)', () => {
  it('el puerto y su doble solo crean y leen; la entidad está congelada en su firmante', () => {
    const almacen = new AlmacenConsentimientos();
    const repo = new ConsentimientosMemoria(almacen);
    expect(Object.getOwnPropertyNames(Object.getPrototypeOf(repo)).sort()).toEqual(
      ['buscar', 'constructor', 'contarPorAtencion', 'crear', 'listarPorAtencion'].sort(),
    );
    const c = new ConsentimientoInformado({
      ...validarConsentimiento(pedido()),
      id: 'i',
      clinicaId: 'c',
      atencionId: 'a',
      firmadoEn: new Date(),
      registradoPor: 'u',
    });
    expect(Object.isFrozen(c.firmante)).toBe(true);
    expect('firmaPng' in resumenDe(c)).toBe(false);
  });
});

describe('ReglaConsentimientoRequerido', () => {
  const contexto = (requiere: boolean[]) =>
    ({
      atencion: { clinicaId: 'c', id: 'a' },
      servicios: requiere.map((r) => ({ requiereConsentimiento: r })),
    }) as unknown as ContextoFinalizacionAtencion;
  const tx = {} as never;
  const con = async (n: number) => {
    const almacen = new AlmacenConsentimientos();
    const repo = new ConsentimientosMemoria(almacen);
    for (let i = 0; i < n; i++) {
      await repo.crear(
        new ConsentimientoInformado({
          ...validarConsentimiento(pedido()),
          id: String(i),
          clinicaId: 'c',
          atencionId: 'a',
          firmadoEn: new Date(),
          registradoPor: 'u',
        }),
      );
    }
    return new ReglaConsentimientoRequerido(repo);
  };
  it('rechaza si algún servicio lo requiere y no hay ninguno firmado', async () => {
    await expect((await con(0)).verificar(contexto([false, true]), tx)).rejects.toThrow(
      ConsentimientoRequeridoError,
    );
  });
  it('deja pasar si ninguno lo requiere, o si hay al menos uno firmado', async () => {
    await expect((await con(0)).verificar(contexto([false]), tx)).resolves.toBeUndefined();
    await expect((await con(0)).verificar(contexto([]), tx)).resolves.toBeUndefined();
    await expect((await con(1)).verificar(contexto([true, true]), tx)).resolves.toBeUndefined();
  });
});
