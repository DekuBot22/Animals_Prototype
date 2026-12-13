// Feature M2-015
import { VersionEnConflictoError } from '../../../src/domain/errors/error-dominio';
import { CalculadoraNoches } from '../../../src/domain/model/hospitalizacion/noche-cobrable';
import {
  AHORA_ALTA,
  INGRESO_ALTA,
  TRAMO_ALTA,
  tramosConTraslado,
  ZONA_ALTA,
} from '../../support/alta-hospitalaria';

const calculadora = new CalculadoraNoches();

it.each(['00:20:00', '23:59:00'])('Cuenta las fechas locales desde un ingreso a las %s', (hora) => {
  const ingreso = new Date(`2026-12-02T${hora}-05:00`);
  const noches = calculadora.calcular(
    [{ ...TRAMO_ALTA, desde: ingreso }],
    ingreso,
    AHORA_ALTA,
    ZONA_ALTA,
  );
  expect(noches.map(({ fecha }) => fecha)).toEqual(['2026-12-02', '2026-12-03']);
});

it.each([
  ['2026-12-02T23:59:59-05:00', 'UCI-01'],
  ['2026-12-03T00:00:00-05:00', 'G-03'],
  ['2026-12-03T00:00:01-05:00', 'G-03'],
])('Medianoche: el traslado a %s asigna la noche anterior a %s', (traslado, codigo) => {
  const noches = calculadora.calcular(
    tramosConTraslado(traslado),
    INGRESO_ALTA,
    AHORA_ALTA,
    ZONA_ALTA,
  );
  expect(noches.map(({ fecha, jaulaCodigo }) => [fecha, jaulaCodigo])).toEqual([
    ['2026-12-02', codigo],
    ['2026-12-03', 'UCI-01'],
  ]);
});

it('Mismo día con traslado: cobra una noche con todos los datos congelados del tramo abierto', () => {
  const tramos = tramosConTraslado('2026-12-02T10:00:00-05:00');
  const alta = new Date('2026-12-02T11:00:00-05:00');
  expect(calculadora.calcular(tramos, INGRESO_ALTA, alta, ZONA_ALTA)).toEqual([
    {
      fecha: '2026-12-02',
      tramoId: tramos[1].tramoId,
      jaulaId: tramos[1].jaulaId,
      jaulaCodigo: 'UCI-01',
      area: 'UCI',
      tarifaNoche: '150000.00',
      categoriaImpuesto: 'EXENTO',
    },
  ]);
});

it('Zona distinta del servidor: en Tokio se cobran el 2 y el 3 aunque los instantes sean del 1 y el 3 en UTC', () => {
  const ingreso = new Date('2026-12-01T15:20:00Z');
  const alta = new Date('2026-12-03T16:00:00Z');
  const tramos = tramosConTraslado('2026-12-02T15:00:00Z', { ...TRAMO_ALTA, desde: ingreso });
  const noches = calculadora.calcular(tramos, ingreso, alta, 'Asia/Tokyo');
  expect(noches.map(({ fecha, tarifaNoche }) => [fecha, tarifaNoche])).toEqual([
    ['2026-12-02', '80000.00'],
    ['2026-12-03', '150000.00'],
  ]);
});

it('Respeta el corte a las 23:59:59 cuando la medianoche siguiente salta por horario de verano', () => {
  const ingreso = new Date('2018-11-03T12:00:00-03:00');
  const alta = new Date('2018-11-04T03:00:00-02:00');
  const tramos = tramosConTraslado('2018-11-03T23:59:59-03:00', { ...TRAMO_ALTA, desde: ingreso });
  expect(calculadora.calcular(tramos, ingreso, alta, 'America/Sao_Paulo')[0]).toMatchObject({
    fecha: '2018-11-03',
    jaulaCodigo: 'UCI-01',
  });
});

it('Treinta noches con varios traslados: asigna cada grupo al tramo correspondiente', () => {
  const ingreso = new Date('2026-12-01T05:20:00Z');
  const alta = new Date('2026-12-31T16:00:00Z');
  const tramos = tramosConTraslado('2026-12-11T10:00:00-05:00', { ...TRAMO_ALTA, desde: ingreso });
  const segundoTraslado = new Date('2026-12-21T10:00:00-05:00');
  tramos[1] = { ...tramos[1], hasta: segundoTraslado };
  tramos.push({ ...TRAMO_ALTA, tramoId: 'tercero', desde: segundoTraslado });
  const noches = calculadora.calcular(tramos, ingreso, alta, ZONA_ALTA);
  expect(noches.map(({ tramoId }) => tramoId)).toEqual(
    tramos.flatMap(({ tramoId }) => Array.from({ length: 10 }, () => tramoId)),
  );
  expect(noches.map(({ fecha }) => fecha)).toEqual(
    Array.from({ length: 30 }, (_, i) => '2026-12-' + String(i + 1).padStart(2, '0')),
  );
});

it.each(['23:59:59.000', '23:59:59.500', '23:59:59.999'])(
  'Ingreso a las %s con el alta al día siguiente: una noche con el tramo inicial',
  (hora) => {
    const ingreso = new Date(`2026-12-02T${hora}-05:00`);
    const alta = new Date('2026-12-03T10:00:00-05:00');
    const noches = calculadora.calcular(
      [{ ...TRAMO_ALTA, desde: ingreso }],
      ingreso,
      alta,
      ZONA_ALTA,
    );
    expect(noches.map(({ fecha, tramoId }) => [fecha, tramoId])).toEqual([
      ['2026-12-02', TRAMO_ALTA.tramoId],
    ]);
  },
);

it.each([
  ['2026-12-02T23:59:59.000-05:00', 'UCI-01'],
  ['2026-12-02T23:59:59.500-05:00', 'UCI-01'],
  ['2026-12-02T23:59:59.999-05:00', 'UCI-01'],
  ['2026-12-03T00:00:00.000-05:00', 'G-03'],
])(
  'El corte es el último milisegundo del día: traslado a %s cobra la noche en %s',
  (traslado, codigo) => {
    const noches = calculadora.calcular(
      tramosConTraslado(traslado),
      INGRESO_ALTA,
      AHORA_ALTA,
      ZONA_ALTA,
    );
    expect(noches[0]).toMatchObject({ fecha: '2026-12-02', jaulaCodigo: codigo });
  },
);

it('Horario de verano: ingreso en el último milisegundo del día tiene noche en São Paulo', () => {
  const ingreso = new Date('2018-11-03T23:59:59.999-03:00');
  const alta = new Date('2018-11-04T03:00:00-02:00');
  const noches = calculadora.calcular(
    [{ ...TRAMO_ALTA, desde: ingreso }],
    ingreso,
    alta,
    'America/Sao_Paulo',
  );
  expect(noches.map(({ fecha }) => fecha)).toEqual(['2018-11-03']);
});

it('Falla con un error de dominio VERSION_EN_CONFLICTO si faltan noches o el tramo del corte', () => {
  const sinNoches = () => calculadora.calcular([TRAMO_ALTA], AHORA_ALTA, INGRESO_ALTA, ZONA_ALTA);
  expect(sinNoches).toThrow(VersionEnConflictoError);
  const sinTramo = () => calculadora.calcular([], INGRESO_ALTA, AHORA_ALTA, ZONA_ALTA);
  expect(sinTramo).toThrow(VersionEnConflictoError);
  expect(sinTramo).toThrow(expect.objectContaining({ codigo: 'VERSION_EN_CONFLICTO' }));
});
