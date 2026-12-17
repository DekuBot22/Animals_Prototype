// Feature M2-005
// Feature M2-006
// Feature M2-007
import { AgendarCitaService } from '../../../src/application/services/citas/agendar-cita.service';
import {
  CalculadoraDisponibilidad,
  rangoDelDia,
} from '../../../src/domain/model/citas/calculadora-disponibilidad';
import { citaProgramada, rangoDeCita } from '../../../src/domain/model/citas/cita';
import { validarInicioCita } from '../../../src/domain/model/citas/inicio-cita';
import { ValidadorEspacioCita } from '../../../src/domain/model/citas/validador-espacio-cita';
import {
  horarioCubre,
  type AgendaGuardada,
} from '../../../src/domain/model/horarios/agenda-veterinario';
import { fechaConOffset } from '../../../src/domain/model/shared/fechas';
import type { ContextoPeticionPort } from '../../../src/domain/ports/out/contexto-peticion.port';
import type { TransaccionPort } from '../../../src/domain/ports/out/transaccion.port';
import { CitasEnMemoria, fechaCita, FECHA_CITA, transaccionEnMemoria } from '../../support/citas';
import { cita, FRANJA, HorariosEnMemoria, VET_M0, VETERINARIO } from '../../support/horarios';
import { FICHA_PACIENTE, MASCOTA_ID, SERVICIO_AGENDA, SERVICIO_ID } from '../../support/pacientes';
import { CLINICA_A, SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

const zona = 'America/Bogota';
const agenda: AgendaGuardada = {
  ...VET_M0,
  franjas: [FRANJA],
  version: 1,
  activoEnM0: true,
  sincronizadoEn: fechaCita('07:00'),
};
const citaDeDiez = cita({ inicio: fechaCita('10:00'), fin: fechaCita('10:30') });
const fecha = rangoDelDia(FECHA_CITA, zona);

it('conserva los cuartos de hora locales cuando el día ya empezó y el offset tiene segundos', () => {
  const [primero] = CalculadoraDisponibilidad.calcular(
    [{ agenda, bloqueos: [], citas: [] }],
    SEDE_1,
    rangoDelDia('1900-01-01', zona),
    zona,
    30,
    new Date('1900-01-01T12:56:17Z'),
  );
  const inicio = new Date('1900-01-01T13:11:16Z');
  expect(primero?.inicio).toEqual(inicio);
  expect(validarInicioCita(fechaConOffset(inicio, zona), zona)).toEqual(inicio);
});

it('acepta el fin de franja a medianoche aunque el offset ISO redondeado indique el día anterior', () => {
  // París en 1900 tenía un desplazamiento de +00:09:21.
  const franja = { ...FRANJA, horaInicio: '23:00', horaFin: '24:00' };
  const rango = rangoDeCita(new Date('1900-01-01T23:35:39Z'), 15);
  expect(horarioCubre([franja], SEDE_1, rango, 'Europe/Paris')).toBe(true);
});

it('Solo las citas programadas activas quitan espacios, incluidas las EN_SALA y EN_ATENCION', () => {
  const ahora = fechaCita('10:00');
  const disponibles = (citas: ReturnType<typeof cita>[]) =>
    CalculadoraDisponibilidad.calcular(
      [{ agenda, bloqueos: [], citas }],
      SEDE_1,
      fecha,
      zona,
      30,
      ahora,
    ).map((espacio) => espacio.inicio);
  expect(
    disponibles(
      ['CANCELADA', 'ATENDIDA', 'NO_ASISTIO'].map((estado) => ({ ...citaDeDiez, estado })),
    ),
  ).toContainEqual(ahora);
  for (const estado of ['PROGRAMADA', 'EN_SALA', 'EN_ATENCION']) {
    expect(disponibles([{ ...citaDeDiez, estado }])).not.toContainEqual(ahora);
  }
  const urgencia = {
    ...citaDeDiez,
    tipo: 'URGENCIA',
    estado: 'EN_SALA',
    inicio: fechaCita('10:05'),
    fin: fechaCita('10:05'),
  };
  expect(disponibles([urgencia])).toContainEqual(ahora);
  expect(() =>
    ValidadorEspacioCita.validar(agenda, SEDE_1, citaDeDiez, zona, [], [urgencia]),
  ).not.toThrow();
});

it('Nunca cubre un hueco entre franjas ni une dos franjas de sedes distintas', () => {
  const rango = rangoDeCita(fechaCita('11:45'), 30);
  for (const segunda of [
    { ...FRANJA, horaInicio: '12:15', horaFin: '14:00' },
    { ...FRANJA, sedeId: SEDE_2, horaInicio: '12:00', horaFin: '14:00' },
  ]) {
    expect(() =>
      ValidadorEspacioCita.validar(
        { ...agenda, franjas: [FRANJA, segunda] },
        SEDE_1,
        rango,
        zona,
        [],
        [],
      ),
    ).toThrow('El espacio está fuera del horario del veterinario o dentro de un bloqueo.');
  }
});

it('La duración puede diferir del paso y la última cita puede terminar a medianoche local', () => {
  const nocturna = { ...agenda, franjas: [{ ...FRANJA, horaInicio: '23:00', horaFin: '24:00' }] };
  const [primero, segundo] = CalculadoraDisponibilidad.calcular(
    [{ agenda: nocturna, citas: [], bloqueos: [] }],
    SEDE_1,
    fecha,
    zona,
    20,
    fechaCita('23:01'),
  );
  expect([primero.inicio, primero.fin, segundo.inicio, segundo.fin]).toEqual([
    fechaCita('23:15'),
    fechaCita('23:35'),
    fechaCita('23:30'),
    fechaCita('23:50'),
  ]);
  expect(() =>
    ValidadorEspacioCita.validar(
      nocturna,
      SEDE_1,
      rangoDeCita(fechaCita('23:45'), 15),
      zona,
      [],
      [],
    ),
  ).not.toThrow();
});

const contexto: ContextoPeticionPort = {
  obtener: () => ({
    clinicaId: CLINICA_A,
    sedeActiva: SEDE_1,
    zonaHoraria: zona,
    usuarioId: USUARIO_1,
    roles: ['RECEPCIONISTA'],
    sedes: [SEDE_1, SEDE_2],
    correlacionId: 'prueba',
  }),
  obtenerOpcional: () => undefined,
  clinicaId: () => CLINICA_A,
};

it('Valida el campo de las fechas extremas en disponibilidad y alta', async () => {
  const pacientes = { obtenerFicha: jest.fn(), obtenerServicio: jest.fn() };
  const servicio = new AgendarCitaService(
    contexto,
    pacientes,
    new HorariosEnMemoria(),
    new CitasEnMemoria(),
    transaccionEnMemoria,
    () => fechaCita('09:00'),
  );
  const errorDe = (campo: string) => ({
    codigo: 'DATOS_INVALIDOS',
    detalles: [expect.objectContaining({ campo })],
  });
  await expect(
    servicio.disponibilidad({ servicioId: SERVICIO_ID, fecha: '9999-12-31' }),
  ).rejects.toMatchObject(errorDe('fecha'));
  await expect(
    servicio.agendar({
      mascotaId: MASCOTA_ID,
      servicioId: SERVICIO_ID,
      veterinarioId: VETERINARIO,
      inicio: '1800-01-01T10:00:00-05:00',
    }),
  ).rejects.toMatchObject(errorDe('inicio'));
  expect(pacientes.obtenerServicio).not.toHaveBeenCalled();
  expect(pacientes.obtenerFicha).not.toHaveBeenCalled();

  pacientes.obtenerServicio.mockResolvedValue({ ...SERVICIO_AGENDA, agendable: true });
  await expect(
    servicio.disponibilidad({ servicioId: SERVICIO_ID, fecha: '1800-01-01' }),
  ).resolves.toMatchObject({ espacios: [] });
});

it.each([
  ['otra sede', SEDE_2, 'PROGRAMADA', SERVICIO_ID],
  ['estado CANCELADA', SEDE_1, 'CANCELADA', SERVICIO_ID],
  ['estado EN_SALA', SEDE_1, 'EN_SALA', SERVICIO_ID],
  ['otro servicio', SEDE_1, 'PROGRAMADA', '887db5dc-fe88-4ee4-9b41-c9a89a782f18'],
] as const)(
  'La disponibilidad con citaId rechaza %s',
  async (_caso, sedeId, estado, servicioId) => {
    const citas = new CitasEnMemoria();
    const citaId = await citas.insertar(
      citaProgramada(
        {
          clinicaId: CLINICA_A,
          sedeId,
          usuarioId: USUARIO_1,
          zonaHoraria: zona,
          agendadaEn: fechaCita('08:00'),
          ficha: FICHA_PACIENTE,
        },
        fechaCita('10:00'),
        VET_M0,
        { ...SERVICIO_AGENDA, servicioId: SERVICIO_ID },
      ),
    );
    citas.estadosAgenda.set(citaId, estado);
    const obtenerDetalleAgenda = jest.spyOn(citas, 'obtenerDetalleAgenda');
    const pacientes = { obtenerFicha: jest.fn(), obtenerServicio: jest.fn() };
    const servicio = new AgendarCitaService(
      contexto,
      pacientes,
      new HorariosEnMemoria(),
      citas,
      transaccionEnMemoria,
      () => fechaCita('09:00'),
    );

    await expect(
      servicio.disponibilidad({ servicioId, fecha: FECHA_CITA, citaId }),
    ).rejects.toMatchObject({ codigo: 'CITA_NO_ENCONTRADA' });
    expect(obtenerDetalleAgenda).toHaveBeenCalledWith(CLINICA_A, citaId);
    expect(pacientes.obtenerServicio).not.toHaveBeenCalled();
  },
);

it('Consulta M1 antes de entrar en la transacción y valida y escribe con la misma manija', async () => {
  const horarios = new HorariosEnMemoria();
  const citas = new CitasEnMemoria();
  const llamadas: string[] = [];
  const tx = { __tipo: 'ContextoTransaccion' } as const;
  const instante = fechaCita('09:00');
  await horarios.reemplazarFranjas(CLINICA_A, VET_M0, [FRANJA], 0, instante);
  const agendaGuardada = await horarios.obtenerAgenda(CLINICA_A, VETERINARIO);
  const lecturas = {
    listarAgendas: jest.fn(),
    obtenerAgenda: jest.fn().mockResolvedValue(agendaGuardada),
    listarBloqueos: jest.fn().mockResolvedValue([]),
  };
  const persistencia = {
    listarProgramadas: jest.fn().mockResolvedValue([]),
    insertar: jest.fn(citas.insertar.bind(citas)),
    obtenerDetalleAgenda: jest.fn().mockResolvedValue(null),
  };
  const transaccion: TransaccionPort = {
    ejecutar: async (trabajo) => {
      llamadas.push('transacción');
      return trabajo(tx);
    },
  };
  const servicio = new AgendarCitaService(
    contexto,
    {
      obtenerFicha: async () => {
        llamadas.push('ficha');
        return FICHA_PACIENTE;
      },
      obtenerServicio: async () => {
        llamadas.push('servicio');
        return { ...SERVICIO_AGENDA, agendable: true };
      },
    },
    lecturas,
    persistencia,
    transaccion,
    () => instante,
  );
  const respuesta = await servicio.agendar({
    mascotaId: MASCOTA_ID,
    servicioId: SERVICIO_ID,
    veterinarioId: VETERINARIO,
    inicio: '2026-12-21T10:00:00-05:00',
  });
  expect(llamadas).toEqual(['ficha', 'servicio', 'transacción']);
  expect(lecturas.obtenerAgenda).toHaveBeenCalledWith(CLINICA_A, VETERINARIO, tx);
  expect(lecturas.listarBloqueos.mock.calls[0][2]).toBe(tx);
  expect(persistencia.listarProgramadas.mock.calls[0][3]).toBe(tx);
  expect(persistencia.insertar).toHaveBeenCalledWith(
    expect.objectContaining({ clinicaId: CLINICA_A, agendadaEn: instante }),
    tx,
  );
  expect(citas.citas.get(respuesta.citaId)?.estado).toBe('PROGRAMADA');

  const instantes = [instante, fechaCita('10:01')];
  const lento = new AgendarCitaService(
    contexto,
    {
      obtenerFicha: async () => FICHA_PACIENTE,
      obtenerServicio: async () => ({ ...SERVICIO_AGENDA, agendable: true }),
    },
    lecturas,
    persistencia,
    transaccionEnMemoria,
    () => instantes.shift() ?? instante,
  );
  await expect(
    lento.agendar({
      mascotaId: MASCOTA_ID,
      servicioId: SERVICIO_ID,
      veterinarioId: VETERINARIO,
      inicio: '2026-12-21T10:00:00-05:00',
    }),
  ).rejects.toMatchObject({ codigo: 'CITA_EN_EL_PASADO' });
  expect(persistencia.insertar).toHaveBeenCalledTimes(1);
});
