// Feature BASE
import Decimal from 'decimal.js';
import { SobreEventoInvalidoError } from '../../../src/domain/errors/error-dominio';
import {
  construirSobre,
  problemasDeDatos,
  validarSobre,
} from '../../../src/domain/model/shared/sobre-evento';
import { CLINICA_A } from '../../support/tokens';
import { CORRELACION, sobreAtencionFinalizada } from '../../support/sobres';

const base = {
  tipoEvento: 'ALTA_REGISTRADA',
  moduloOrigen: 'AGENDA',
  clinicaId: CLINICA_A,
  correlacionId: CORRELACION,
  datos: { hospitalizacionId: '88888888-8888-4888-8888-888888888888', total: '120000.00' },
};

describe('SobreEvento', () => {
  it('construye el sobre completo con valores por defecto', () => {
    const sobre = construirSobre({ ...base, ocurridoEn: new Date('2026-12-01T20:30:00Z') });
    expect(sobre).toMatchObject({
      tipoEvento: 'ALTA_REGISTRADA',
      version: 1,
      moduloOrigen: 'AGENDA',
      clinicaId: CLINICA_A,
      zonaHoraria: 'America/Bogota',
      correlacionId: CORRELACION,
      ocurridoEn: '2026-12-01T15:30:00-05:00',
    });
    expect(sobre.eventoId).toMatch(/^[0-9a-f-]{36}$/);
    expect(validarSobre(sobre).valido).toBe(true);
  });

  it('usa la zona de la clínica para ocurridoEn y permite version 2', () => {
    const sobre = construirSobre({
      ...base,
      zonaHoraria: 'America/New_York',
      version: 2,
      ocurridoEn: new Date('2026-07-01T12:00:00Z'),
    });
    expect(sobre.ocurridoEn).toBe('2026-07-01T08:00:00-04:00');
    expect(sobre.version).toBe(2);
  });

  it('rechaza un sobre con importes como número decimal', () => {
    expect(() => construirSobre({ ...base, datos: { total: 120000.5 } })).toThrow(
      SobreEventoInvalidoError,
    );
  });

  it('rechaza instantes Date dentro de datos (deben ir con offset como texto)', () => {
    const problemas = problemasDeDatos({ cuando: new Date() });
    expect(problemas).toEqual([
      { campo: 'datos.cuando', problema: expect.stringContaining('texto ISO 8601') },
    ]);
  });

  it('acepta enteros, textos, nulos, listas y Decimal (se serializa como texto)', () => {
    expect(
      problemasDeDatos({ n: 3, t: 'x', nulo: null, lista: [{ a: true }], d: new Decimal('1.50') }),
    ).toEqual([]);
    expect(problemasDeDatos({ n: Number.NaN })).toHaveLength(1);
    expect(problemasDeDatos({ f: () => 1 })).toHaveLength(1);
    expect(problemasDeDatos({ lista: [1.5] })[0].campo).toBe('datos.lista[0]');
    expect(problemasDeDatos({ u: undefined })).toHaveLength(1);
  });

  it('rechaza envolturas inválidas al construir', () => {
    expect(() => construirSobre({ ...base, clinicaId: 'no-es-uuid' })).toThrow(
      SobreEventoInvalidoError,
    );
    expect(() => construirSobre({ ...base, tipoEvento: 'alta registrada' })).toThrow(
      SobreEventoInvalidoError,
    );
    expect(() => construirSobre({ ...base, zonaHoraria: 'Marte/Olimpo' })).toThrow(
      SobreEventoInvalidoError,
    );
  });

  describe('validarSobre', () => {
    it('acepta el ejemplo del contrato', () => {
      expect(validarSobre(sobreAtencionFinalizada()).valido).toBe(true);
    });

    it.each([
      ['no es objeto', 'texto'],
      ['es un arreglo', []],
      ['es nulo', null],
    ])('rechaza si %s', (_nombre, valor) => {
      const r = validarSobre(valor);
      expect(r.valido).toBe(false);
    });

    it.each([
      ['eventoId', { eventoId: '123' }],
      ['tipoEvento', { tipoEvento: 'minusculas' }],
      ['version', { version: 0 }],
      ['version', { version: 1.5 }],
      ['ocurridoEn', { ocurridoEn: '2026-12-01T15:30:00' }],
      ['moduloOrigen', { moduloOrigen: ' ' }],
      ['clinicaId', { clinicaId: 7 }],
      ['zonaHoraria', { zonaHoraria: 'xx' }],
      ['correlacionId', { correlacionId: undefined }],
      ['datos', { datos: [] }],
    ])('señala el campo %s cuando es inválido', (campo, cambio) => {
      const r = validarSobre({ ...sobreAtencionFinalizada(), ...cambio });
      expect(r.valido).toBe(false);
      if (!r.valido) expect(r.problemas.map((p) => p.campo)).toContain(campo);
    });
  });
});
