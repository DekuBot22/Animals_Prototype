// Feature M1-010
// T012: reglas del dominio de servicios, insumos y vacunas aplicadas (puras, sin Nest ni Prisma).
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { DosisNoCorrespondeError } from '../../../src/domain/errors/dosis-no-corresponde.error';
import { DosisRequeridaError } from '../../../src/domain/errors/dosis-requerida.error';
import { LoteNoValidoError } from '../../../src/domain/errors/lote-no-valido.error';
import { ProximaDosisInvalidaError } from '../../../src/domain/errors/proxima-dosis-invalida.error';
import { DosisEsquema } from '../../../src/domain/model/catalogos/esquema-vacunacion';
import {
  advertenciasDeExistencia,
  elegirLote,
  esVacuna,
  exigirSinDatosDeVacuna,
  exigirTopesDeLinea,
  resolverDosisAplicada,
  validarInsumoPedido,
  validarServicioPedido,
} from '../../../src/domain/model/clinica/insumo-aplicado';
import { VacunaAplicada } from '../../../src/domain/model/clinica/vacuna-aplicada';
import { productoJeringa, productoVacuna } from '../../support/farmacia-simulada';

const UUID = 'a1111111-1111-4111-8111-111111111111';
const HOY = '2026-12-01';

const dosis = (cambios: Partial<ConstructorParameters<typeof DosisEsquema>[0]> = {}) =>
  new DosisEsquema({
    id: UUID,
    dosisCodigo: 'RABIA',
    nombre: 'Rabia',
    orden: 1,
    edadMinimaSemanas: 12,
    intervaloDias: 365,
    activa: true,
    ...cambios,
  });

describe('validarServicioPedido', () => {
  it('acepta un servicio con cantidad entera desde 1', () => {
    expect(validarServicioPedido({ servicioId: UUID, cantidad: 2 })).toEqual({
      servicioId: UUID,
      cantidad: 2,
    });
  });
  it.each([0, -1, 1.5, '2', null, undefined])('rechaza la cantidad %p', (cantidad) => {
    expect(() => validarServicioPedido({ servicioId: UUID, cantidad })).toThrow(
      DatosInvalidosError,
    );
  });
  it('la cantidad llega hasta 99999999 (tope del contrato con Facturación): 100000000 se rechaza', () => {
    expect(validarServicioPedido({ servicioId: UUID, cantidad: 99_999_999 }).cantidad).toBe(
      99_999_999,
    );
    expect(() => validarServicioPedido({ servicioId: UUID, cantidad: 100_000_000 })).toThrow(
      DatosInvalidosError,
    );
  });
  it.each([100_000_000, 0])('indica el rango de la cantidad del servicio para %i', (cantidad) => {
    expect(() => validarServicioPedido({ servicioId: UUID, cantidad })).toThrow(
      expect.objectContaining({
        codigo: 'DATOS_INVALIDOS',
        detalles: [{ campo: 'cantidad', problema: 'Debe ser un número entero de 1 a 99999999' }],
      }),
    );
  });
  it('rechaza un servicioId que no es identificador', () => {
    expect(() => validarServicioPedido({ servicioId: 'x', cantidad: 1 })).toThrow(
      DatosInvalidosError,
    );
  });
});

describe('validarInsumoPedido', () => {
  const base = { productoId: UUID, loteId: UUID, cantidad: '1' };
  it('la cantidad es texto decimal mayor que 0 con hasta 2 decimales', () => {
    expect(validarInsumoPedido({ ...base, cantidad: '0.50' }).cantidad).toBe('0.50');
    for (const cantidad of [1, '0', '-1', '1.234', '', 'abc', null])
      expect(() => validarInsumoPedido({ ...base, cantidad })).toThrow(DatosInvalidosError);
  });
  it('el lote es opcional (ausente o null da null) pero, si viene, debe ser un identificador', () => {
    const { loteId: _quitado, ...sinLote } = base;
    expect(validarInsumoPedido(sinLote).loteId).toBeNull();
    expect(validarInsumoPedido({ ...base, loteId: null }).loteId).toBeNull();
    expect(validarInsumoPedido(base).loteId).toBe(UUID);
    expect(() => validarInsumoPedido({ ...base, loteId: 'x' })).toThrow(DatosInvalidosError);
  });
  it('la dosis y la próxima dosis son opcionales, con formato válido', () => {
    expect(validarInsumoPedido(base)).toMatchObject({ dosisCodigo: null, proximaDosisFecha: null });
    expect(
      validarInsumoPedido({ ...base, dosisCodigo: ' RABIA ', proximaDosisFecha: '2027-12-01' }),
    ).toMatchObject({ dosisCodigo: 'RABIA', proximaDosisFecha: '2027-12-01' });
    expect(() => validarInsumoPedido({ ...base, proximaDosisFecha: '2027-13-01' })).toThrow(
      DatosInvalidosError,
    );
    expect(() => validarInsumoPedido({ ...base, dosisCodigo: '  ' })).toThrow(DatosInvalidosError);
  });
});

describe('topes del contrato con Facturación (tramo de integración)', () => {
  it('la cantidad de un insumo llega hasta 99999999.99; 100000000.00 se rechaza', () => {
    const base = { productoId: UUID, loteId: UUID };
    expect(validarInsumoPedido({ ...base, cantidad: '99999999.99' }).cantidad).toBe('99999999.99');
    expect(() => validarInsumoPedido({ ...base, cantidad: '100000000.00' })).toThrow(
      DatosInvalidosError,
    );
  });
  it('el precio unitario tiene su propio tope incluso con media unidad', () => {
    expect(() => exigirTopesDeLinea('0.50', '9999999999.99', 'cantidad')).not.toThrow();
    expect(() => exigirTopesDeLinea('0.50', '10000000000.00', 'cantidad')).toThrow(
      DatosInvalidosError,
    );
  });
  it('la cantidad de un servicio de un borrador anterior se comprueba aunque sea gratis', () => {
    expect(() => exigirTopesDeLinea(100_000_000, '0.00', 'servicios')).toThrow(DatosInvalidosError);
  });
  it('el total de la línea llega hasta 9999999999.99 exactos; un centavo más se rechaza', () => {
    expect(() => exigirTopesDeLinea(1, '9999999999.99', 'cantidad')).not.toThrow();
    expect(() => exigirTopesDeLinea('3', '3333333333.33', 'cantidad')).not.toThrow();
    expect(() => exigirTopesDeLinea('99999999.99', '100.00', 'cantidad')).not.toThrow();
    expect(() => exigirTopesDeLinea('3', '3333333333.34', 'cantidad')).toThrow(DatosInvalidosError);
    expect(() => exigirTopesDeLinea('99999999.99', '100.01', 'cantidad')).toThrow(
      DatosInvalidosError,
    );
    expect(() => exigirTopesDeLinea(2, '5000000000.00', 'servicios')).toThrow(DatosInvalidosError);
  });
});

describe('elegirLote (FR-002 y decisión de diseño de insumos sin lote)', () => {
  const vacuna = productoVacuna();
  const producto = { ...vacuna, categoria: 'MEDICAMENTO' as const };
  const sinLote = { ...productoJeringa(), categoria: 'INSUMO' as const };
  it('devuelve el lote de la sede aunque sea otro que el primero', () => {
    expect(elegirLote(producto, 'b2222222-2222-4222-8222-222222222222', HOY)?.codigoLote).toBe(
      'L-2027-009',
    );
  });
  it('un producto sin manejo de lote se agrega sin lote (null); con un lote es DATOS_INVALIDOS', () => {
    expect(elegirLote(sinLote, null, HOY)).toBeNull();
    expect(() => elegirLote(sinLote, UUID, HOY)).toThrow(DatosInvalidosError);
  });
  it('un producto con lote sin loteId es DATOS_INVALIDOS (campo loteId), también una vacuna', () => {
    for (const p of [producto, vacuna, { ...sinLote, categoria: 'VACUNA' as const }]) {
      expect(() => elegirLote(p as never, null, HOY)).toThrow(DatosInvalidosError);
    }
  });
  it('un lote que vence hoy se puede usar; el que venció ayer no', () => {
    const lotes = [
      { loteId: UUID, codigoLote: 'A', fechaVencimiento: HOY, cantidadDisponible: '1' },
      {
        loteId: 'c1111111-1111-4111-8111-111111111111',
        codigoLote: 'B',
        fechaVencimiento: '2026-11-30',
        cantidadDisponible: '1',
      },
    ];
    const conLotes = { lotes, manejaLote: true, categoria: 'MEDICAMENTO' as const };
    expect(elegirLote(conLotes, UUID, HOY)?.codigoLote).toBe('A');
    expect(() => elegirLote(conLotes, 'c1111111-1111-4111-8111-111111111111', HOY)).toThrow(
      LoteNoValidoError,
    );
  });
  it('un lote que no es del producto es LOTE_NO_VALIDO', () => {
    expect(() => elegirLote(producto, 'c9999999-9999-4999-8999-999999999999', HOY)).toThrow(
      LoteNoValidoError,
    );
  });
});

describe('advertenciasDeExistencia (FR-006)', () => {
  it('avisa cuando lo ya agregado del lote más lo nuevo supera lo disponible, sin bloquear', () => {
    expect(advertenciasDeExistencia({ cantidadDisponible: '4.00' }, '3', '2')).toEqual([
      'EXISTENCIA_INSUFICIENTE',
    ]);
    expect(advertenciasDeExistencia({ cantidadDisponible: '4.00' }, '2', '2')).toEqual([]);
    expect(advertenciasDeExistencia({ cantidadDisponible: '0.00' }, '0.01', '0')).toEqual([
      'EXISTENCIA_INSUFICIENTE',
    ]);
  });
});

describe('vacunas: dosis y próxima dosis (FR-004)', () => {
  it('solo los productos de categoría VACUNA son vacunas', () => {
    expect(esVacuna({ categoria: 'VACUNA' })).toBe(true);
    expect(esVacuna({ categoria: 'MEDICAMENTO' })).toBe(false);
  });
  it('sin dosis es DOSIS_REQUERIDA; dosis fuera del esquema o retirada es DOSIS_NO_CORRESPONDE', () => {
    const pedido = { dosisCodigo: null, proximaDosisFecha: null };
    expect(() => resolverDosisAplicada(pedido, [dosis()], HOY)).toThrow(DosisRequeridaError);
    expect(() => resolverDosisAplicada({ ...pedido, dosisCodigo: 'OTRA' }, [dosis()], HOY)).toThrow(
      DosisNoCorrespondeError,
    );
    expect(() =>
      resolverDosisAplicada({ ...pedido, dosisCodigo: 'RABIA' }, [dosis({ activa: false })], HOY),
    ).toThrow(DosisNoCorrespondeError);
  });
  it('la próxima dosis sugerida es hoy más el intervalo; sin intervalo no hay próxima dosis', () => {
    const pedido = { dosisCodigo: 'RABIA', proximaDosisFecha: null };
    expect(resolverDosisAplicada(pedido, [dosis()], HOY).proximaDosisFecha).toBe('2027-12-01');
    expect(
      resolverDosisAplicada(pedido, [dosis({ intervaloDias: null })], HOY).proximaDosisFecha,
    ).toBeNull();
  });
  it('se puede ajustar a una fecha posterior a hoy; hoy o antes es PROXIMA_DOSIS_INVALIDA', () => {
    const con = (f: string) => ({ dosisCodigo: 'RABIA', proximaDosisFecha: f });
    expect(resolverDosisAplicada(con('2026-12-02'), [dosis()], HOY).proximaDosisFecha).toBe(
      '2026-12-02',
    );
    for (const f of [HOY, '2026-11-30'])
      expect(() => resolverDosisAplicada(con(f), [dosis()], HOY)).toThrow(
        ProximaDosisInvalidaError,
      );
  });
  it('un insumo que no es vacuna no lleva dosis ni próxima dosis', () => {
    expect(() =>
      exigirSinDatosDeVacuna({ dosisCodigo: null, proximaDosisFecha: null }),
    ).not.toThrow();
    expect(() => exigirSinDatosDeVacuna({ dosisCodigo: 'RABIA', proximaDosisFecha: null })).toThrow(
      DatosInvalidosError,
    );
    expect(() =>
      exigirSinDatosDeVacuna({ dosisCodigo: null, proximaDosisFecha: '2027-01-01' }),
    ).toThrow(DatosInvalidosError);
  });
});

describe('VacunaAplicada (NFR-001, SC-001)', () => {
  const datos = {
    id: UUID,
    clinicaId: UUID,
    sedeId: UUID,
    mascotaId: UUID,
    atencionId: UUID,
    insumoLineaId: UUID,
    productoId: UUID,
    nombreVacuna: 'Vacuna',
    loteId: UUID,
    codigoLote: 'L-1',
    dosisCodigo: 'RABIA',
    dosisNombre: 'Rabia',
    aplicadaEn: new Date('2026-12-02T03:55:00Z'),
    proximaDosisFecha: null,
    veterinarioId: UUID,
    veterinarioNombre: 'Dra. Gómez',
  };
  it('exige lote y dosis', () => {
    expect(new VacunaAplicada(datos).codigoLote).toBe('L-1');
    for (const c of [
      { codigoLote: '' },
      { loteId: ' ' },
      { dosisCodigo: '' },
      { dosisNombre: ' ' },
    ])
      expect(() => new VacunaAplicada({ ...datos, ...c })).toThrow();
  });
});
