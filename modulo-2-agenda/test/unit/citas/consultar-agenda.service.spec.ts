// Feature M2-006
import { ConsultarAgendaService } from '../../../src/application/services/citas/consultar-agenda.service';
import { CitaNoEncontradaError } from '../../../src/domain/errors/cita-no-encontrada.error';
import {
  DatosInvalidosError,
  SedeNoPermitidaError,
} from '../../../src/domain/errors/error-dominio';
import { Agenda } from '../../../src/domain/model/citas/agenda';
import { calcularEnZona } from '../../../src/domain/model/citas/calcular-en-zona';
import { CLINICA_A, SEDE_1 } from '../../support/tokens';
import { FRANJA, VET_M0, VETERINARIO } from '../../support/horarios';

const zonaHoraria = 'America/New_York';

it('Máximo 31 días de calendario, aunque cambie el offset dentro del rango', () => {
  const agenda = new Agenda('2026-10-15', '2026-11-14', zonaHoraria);
  expect(agenda.rango).toEqual({
    inicio: new Date('2026-10-15T04:00:00Z'),
    fin: new Date('2026-11-15T05:00:00Z'),
  });
  expect(() => new Agenda('2026-10-15', '2026-11-15', zonaHoraria)).toThrow(DatosInvalidosError);
});

it('Hasta anterior a desde se rechaza en el dominio', () => {
  expect(() => new Agenda('2026-12-21', '2026-12-20', zonaHoraria)).toThrow(DatosInvalidosError);
});

it('Acepta desde el 1800-01-01 en Bogotá', () => {
  expect(() => new Agenda('1800-01-01', '1800-01-02', 'America/Bogota')).not.toThrow();
});

it.each([
  ['desde', '2011-12-30', '2011-12-31', 'Pacific/Apia'],
  ['hasta', '9999-12-30', '9999-12-31', 'America/Bogota'],
])(
  'Rechaza %s si no se puede calcular su límite en la zona de la clínica',
  (campo, desde, hasta, zona) => {
    expect(() => new Agenda(desde, hasta, zona)).toThrow(
      expect.objectContaining({
        name: 'DatosInvalidosError',
        detalles: [expect.objectContaining({ campo })],
      }),
    );
  },
);

it('Conserva el error original si el cálculo en zona falla con un error distinto de RangeError', () => {
  expect(() =>
    calcularEnZona('desde', () => {
      throw new TypeError('Error ajeno al rango');
    }),
  ).toThrow(TypeError);
});

function preparar(sedeActiva?: string) {
  const citas = {
    listarAgenda: jest.fn().mockResolvedValue([]),
    obtenerDetalleAgenda: jest.fn().mockResolvedValue(null),
  };
  const horarios = {
    listarAgendas: jest.fn().mockResolvedValue([]),
    listarBloqueos: jest.fn().mockResolvedValue([]),
    obtenerAgenda: jest.fn(),
  };
  const contexto = {
    clinicaId: () => CLINICA_A,
    obtener: () => ({
      sedeActiva,
      zonaHoraria,
      clinicaId: CLINICA_A,
      roles: [],
      sedes: [],
      correlacionId: 'correlacion',
    }),
    obtenerOpcional: () => undefined,
  };
  return { caso: new ConsultarAgendaService(contexto, citas, horarios), citas, horarios };
}

it('El caso de uso consulta citas, franjas y bloqueos usando la clínica y la sede del contexto', async () => {
  const { caso, citas, horarios } = preparar(SEDE_1);
  const fecha = '2026-12-21';
  await expect(
    caso.listar({ desde: fecha, hasta: fecha, veterinarioId: VETERINARIO, estado: 'ATENDIDA' }),
  ).resolves.toEqual({ items: [], veterinarios: [], franjas: [], bloqueos: [] });
  const inicio = new Date('2026-12-21T05:00:00Z');
  const fin = new Date('2026-12-22T05:00:00Z');
  expect(citas.listarAgenda).toHaveBeenCalledWith(
    CLINICA_A,
    SEDE_1,
    { inicio, fin },
    {
      veterinarioId: VETERINARIO,
      estado: 'ATENDIDA',
    },
  );
  expect(horarios.listarAgendas).toHaveBeenCalledWith(CLINICA_A, SEDE_1, {
    incluirHistoricas: true,
  });
  expect(horarios.listarBloqueos).toHaveBeenCalledWith(CLINICA_A, {
    veterinarioId: VETERINARIO,
    desde: inicio,
    hasta: fin,
  });
});

it('Incluye al veterinario inactivo con franja de la sede aunque no tenga citas en el rango', async () => {
  const { caso, horarios } = preparar(SEDE_1);
  horarios.listarAgendas.mockResolvedValue([{ ...VET_M0, franjas: [FRANJA], activoEnM0: false }]);
  await expect(caso.listar({ desde: '2026-12-21', hasta: '2026-12-21' })).resolves.toMatchObject({
    items: [],
    franjas: [{ veterinarioId: VETERINARIO }],
    veterinarios: [{ veterinarioId: VETERINARIO, nombre: VET_M0.nombre, activo: false }],
  });
});

it('Sin sede activa, el caso de uso de listado tampoco permite leer citas', async () => {
  const { caso, citas } = preparar();
  await expect(caso.listar({ desde: '2026-12-21', hasta: '2026-12-21' })).rejects.toThrow(
    SedeNoPermitidaError,
  );
  expect(citas.listarAgenda).not.toHaveBeenCalled();
});

it('Sin cita en la clínica, el detalle devuelve el error de dominio', async () => {
  const { caso, citas } = preparar();
  await expect(caso.detalle(VETERINARIO)).rejects.toThrow(CitaNoEncontradaError);
  expect(citas.obtenerDetalleAgenda).toHaveBeenCalledWith(CLINICA_A, VETERINARIO);
});
