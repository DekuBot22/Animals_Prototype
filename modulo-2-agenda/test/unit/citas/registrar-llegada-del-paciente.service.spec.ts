// Feature M2-008
// Feature M2-010
// Feature M2-009
import { RegistrarLlegadaDelPacienteService } from '../../../src/application/services/citas/registrar-llegada-del-paciente.service';
import { ESTADOS_AGENDA, type EstadoAgenda } from '../../../src/domain/model/citas/agenda';
import {
  validarDiaDeLlegada,
  validarToleranciaInasistencia,
} from '../../../src/domain/model/citas/llegada';
import type { CitaBloqueada } from '../../../src/domain/ports/out/citas/cita-cambio.repository.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../src/domain/ports/out/transaccion.port';
import { fechaCita } from '../../support/citas';
import { VET_M0 } from '../../support/horarios';
import { CLINICA_A, SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

const citaId = 'c158ef82-fc2c-48bc-9ff0-09b302a82349';
const zonaHoraria = 'America/Bogota';
const inicio = fechaCita('10:00');
const versionActual = { version: 1 };
const cita: CitaBloqueada = {
  atencionId: null,
  mascotaId: 'bec926ec-3122-40ed-9c8b-1ef2d74f8922',
  atiendeVeterinarioId: null,
  sedeId: SEDE_1,
  estado: 'PROGRAMADA',
  version: 1,
  inicio,
  veterinarioId: VET_M0.veterinarioId,
  duracionMin: 30,
  zonaHoraria,
};

function preparar(ahora: Date, fila: CitaBloqueada | null = cita) {
  const tx: ContextoTransaccion = { __tipo: 'ContextoTransaccion' };
  const transaccion: TransaccionPort = { ejecutar: (trabajo) => trabajo(tx) };
  const datos = {
    clinicaId: CLINICA_A,
    usuarioId: USUARIO_1,
    nombre: 'Ana Pérez',
    roles: ['RECEPCIONISTA'],
    sedes: [SEDE_1, SEDE_2],
    sedeActiva: SEDE_1,
    zonaHoraria,
    correlacionId: 'correlacion',
  };
  const cambios = {
    bloquear: jest.fn().mockResolvedValue(fila),
    actualizar: jest.fn().mockResolvedValue(undefined),
    registrar: jest.fn().mockResolvedValue(undefined),
  };
  const caso = new RegistrarLlegadaDelPacienteService(
    { clinicaId: () => CLINICA_A, obtener: () => datos, obtenerOpcional: () => datos },
    cambios,
    transaccion,
    () => ahora,
  );
  return { caso, cambios, tx };
}

it('Llegada: a las 09:50 registra la cita de las 10:00 con auditoría y sin historial', async () => {
  const ahora = fechaCita('09:50');
  const { caso, cambios, tx } = preparar(ahora);
  await expect(caso.llegada(citaId, versionActual)).resolves.toEqual({
    estado: 'EN_SALA',
    llegadaEn: '2026-12-21T09:50:00-05:00',
    version: 2,
  });
  expect(cambios.bloquear).toHaveBeenCalledWith(CLINICA_A, citaId, tx);
  expect(cambios.actualizar).toHaveBeenCalledWith(
    CLINICA_A,
    citaId,
    1,
    { estado: 'EN_SALA', usuarioId: USUARIO_1, ahora },
    tx,
  );
  expect(cambios.registrar).not.toHaveBeenCalled();
});

it.each([
  ['mañana', '2026-12-22'],
  ['ayer', '2026-12-20'],
])('Otro día: una cita de %s se rechaza sin actualizar', async (_dia, fecha) => {
  const { caso, cambios } = preparar(fechaCita('09:50'), {
    ...cita,
    inicio: fechaCita('10:00', fecha),
  });
  await expect(caso.llegada(citaId, versionActual)).rejects.toMatchObject({
    codigo: 'CITA_NO_ES_DE_HOY',
  });
  expect(cambios.actualizar).not.toHaveBeenCalled();
});

it('Hoy local: incluye las 20:00 y la medianoche inicial, excluye la medianoche siguiente y las 00:30 de mañana', () => {
  const ahora = fechaCita('19:50');
  expect(() => validarDiaDeLlegada(fechaCita('20:00'), ahora, zonaHoraria)).not.toThrow();
  expect(() => validarDiaDeLlegada(fechaCita('00:00'), ahora, zonaHoraria)).not.toThrow();
  for (const hora of ['00:00', '00:30']) {
    expect(() => validarDiaDeLlegada(fechaCita(hora, '2026-12-22'), ahora, zonaHoraria)).toThrow(
      'Solo se registra la llegada de citas de hoy.',
    );
  }
});

it('Inasistencia: a las 10:20 guarda el estado y el historial con la misma transacción', async () => {
  const ahora = fechaCita('10:20');
  const { caso, cambios, tx } = preparar(ahora);
  await expect(caso.inasistencia(citaId, versionActual)).resolves.toEqual({
    estado: 'NO_ASISTIO',
    version: 2,
  });
  expect(cambios.actualizar).toHaveBeenCalledWith(
    CLINICA_A,
    citaId,
    1,
    { estado: 'NO_ASISTIO', usuarioId: USUARIO_1, ahora },
    tx,
  );
  expect(cambios.registrar).toHaveBeenCalledWith(
    {
      clinicaId: CLINICA_A,
      citaId,
      tipo: 'INASISTENCIA',
      inicioAnterior: inicio,
      inicioNuevo: null,
      veterinarioAnteriorId: VET_M0.veterinarioId,
      veterinarioNuevoId: null,
      motivo: null,
      observacion: null,
      registradoPor: USUARIO_1,
      registradoPorNombre: 'Ana Pérez',
      registradoEn: ahora,
    },
    tx,
  );
  expect(cambios.registrar.mock.calls[0][1]).toBe(cambios.actualizar.mock.calls[0][4]);
});

it('Demasiado pronto: a las 10:05 se rechaza sin actualizar ni guardar historial', async () => {
  const { caso, cambios } = preparar(fechaCita('10:05'));
  await expect(caso.inasistencia(citaId, versionActual)).rejects.toMatchObject({
    codigo: 'TRANSICION_NO_PERMITIDA',
  });
  expect(cambios.actualizar).not.toHaveBeenCalled();
  expect(cambios.registrar).not.toHaveBeenCalled();
});

it('Tolerancia: rechaza un milisegundo antes y permite exactamente a las 10:15', () => {
  const limite = fechaCita('10:15');
  expect(() => validarToleranciaInasistencia(inicio, new Date(limite.getTime() - 1))).toThrow(
    'El estado actual de la cita no permite esta acción.',
  );
  expect(() => validarToleranciaInasistencia(inicio, limite)).not.toThrow();
});

const acciones = ['llegada', 'inasistencia'] as const;
const combinaciones = acciones.flatMap((accion) =>
  ESTADOS_AGENDA.map((estado) => [accion, estado] as const),
);

it.each(combinaciones)('Transición de %s desde %s', async (accion, estado: EstadoAgenda) => {
  const { caso, cambios } = preparar(fechaCita('10:20'), { ...cita, estado });
  if (estado === 'PROGRAMADA') {
    await expect(caso[accion](citaId, versionActual)).resolves.toMatchObject({
      estado: accion === 'llegada' ? 'EN_SALA' : 'NO_ASISTIO',
    });
  } else {
    await expect(caso[accion](citaId, versionActual)).rejects.toMatchObject({
      codigo: 'TRANSICION_NO_PERMITIDA',
    });
    expect(cambios.actualizar).not.toHaveBeenCalled();
  }
});

it('Cancelada de mañana: la transición se comprueba antes del día local', async () => {
  const { caso } = preparar(fechaCita('09:50'), {
    ...cita,
    inicio: fechaCita('10:00', '2026-12-22'),
    estado: 'CANCELADA',
  });
  await expect(caso.llegada(citaId, versionActual)).rejects.toMatchObject({
    codigo: 'TRANSICION_NO_PERMITIDA',
  });
});

it.each(acciones)(
  '%s: primero sede activa, después versión, después transición',
  async (accion) => {
    const ajena = preparar(fechaCita('10:20'), { ...cita, sedeId: SEDE_2, estado: 'CANCELADA' });
    await expect(ajena.caso[accion](citaId, { version: 0 })).rejects.toMatchObject({
      codigo: 'CITA_NO_ENCONTRADA',
    });
    const propia = preparar(fechaCita('10:20'), { ...cita, estado: 'CANCELADA' });
    await expect(propia.caso[accion](citaId, { version: 0 })).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
    expect(ajena.cambios.actualizar).not.toHaveBeenCalled();
    expect(propia.cambios.actualizar).not.toHaveBeenCalled();
  },
);
