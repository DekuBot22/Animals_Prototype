// Feature M2-007
import { ReprogramarOCancelarCitaService } from '../../../src/application/services/citas/reprogramar-o-cancelar-cita.service';
import { ESTADOS_AGENDA } from '../../../src/domain/model/citas/agenda';
import { cancelacionManual } from '../../../src/domain/model/citas/cambio-cita';
import { citaProgramada } from '../../../src/domain/model/citas/cita';
import type { FichaPaciente } from '../../../src/domain/model/citas/ficha-paciente';
import { transicionDeCita } from '../../../src/domain/model/citas/transiciones-cita';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { CambiosCitaEnMemoria } from '../../support/cita-cambio';
import { fechaCita, OTRO_VETERINARIO } from '../../support/citas';
import { FRANJA, HorariosEnMemoria, VET_M0 } from '../../support/horarios';
import { FICHA_PACIENTE, SERVICIO_AGENDA, SERVICIO_ID } from '../../support/pacientes';
import { CLINICA_A, SEDE_1, USUARIO_1 } from '../../support/tokens';

const ahora = fechaCita('09:00');
const solicitud = { version: 1, inicio: '2026-12-21T15:00:00-05:00' };
const cancelacion = { version: 1, motivo: 'SOLICITUD_TUTOR' };

async function preparar() {
  const horarios = new HorariosEnMemoria();
  const citas = new CambiosCitaEnMemoria(horarios);
  const peticion = {
    clinicaId: CLINICA_A,
    usuarioId: USUARIO_1,
    nombre: 'Ana Pérez',
    roles: ['RECEPCIONISTA'],
    sedes: [SEDE_1],
    zonaHoraria: 'Asia/Kathmandu',
    correlacionId: 'correlacion',
  };
  const tx: ContextoTransaccion = { __tipo: 'ContextoTransaccion' };
  const caso = new ReprogramarOCancelarCitaService(
    { clinicaId: () => CLINICA_A, obtener: () => peticion, obtenerOpcional: () => peticion },
    citas,
    citas,
    horarios,
    { ejecutar: async (trabajo) => trabajo(tx) },
    () => ahora,
  );
  const guardar = jest.spyOn(citas, 'registrar');
  const actualizar = jest.spyOn(citas, 'actualizar');
  const leer = jest.spyOn(citas, 'obtenerDetalleAgenda');
  await horarios.reemplazarFranjas(CLINICA_A, VET_M0, [{ ...FRANJA, horaFin: '17:00' }], 0, ahora);
  await horarios.reemplazarFranjas(
    CLINICA_A,
    OTRO_VETERINARIO,
    [{ ...FRANJA, horaFin: '17:00' }],
    0,
    ahora,
  );
  const datos = {
    clinicaId: CLINICA_A,
    sedeId: SEDE_1,
    usuarioId: USUARIO_1,
    zonaHoraria: 'America/Bogota',
    ficha: FICHA_PACIENTE,
    agendadaEn: fechaCita('08:00'),
  };
  const servicio = { ...SERVICIO_AGENDA, servicioId: SERVICIO_ID };
  const reservar = (inicio: string, vet = VET_M0, ficha: FichaPaciente = datos.ficha) =>
    citas.insertar(citaProgramada({ ...datos, ficha }, fechaCita(inicio), vet, servicio));
  const id = await reservar('10:00');
  return { caso, citas, horarios, id, guardar, actualizar, leer, tx, reservar };
}

it.each(ESTADOS_AGENDA)('Transiciones manuales desde %s', (estado) => {
  const reprogramar = () => transicionDeCita('reprogramar', estado);
  const cancelar = () => transicionDeCita('cancelar', estado);
  if (estado === 'PROGRAMADA') expect(reprogramar()).toBe('PROGRAMADA');
  else expect(reprogramar).toThrow('El estado actual de la cita no permite esta acción.');
  if (estado === 'PROGRAMADA' || estado === 'EN_SALA') expect(cancelar()).toBe('CANCELADA');
  else expect(cancelar).toThrow('El estado actual de la cita no permite esta acción.');
});

it('La tabla incluye las transiciones previstas para llegada, inasistencia, sala y mascota inactiva', () => {
  expect(transicionDeCita('llegada', 'PROGRAMADA')).toBe('EN_SALA');
  expect(transicionDeCita('inasistencia', 'PROGRAMADA')).toBe('NO_ASISTIO');
  expect(transicionDeCita('tomar', 'EN_SALA')).toBe('EN_ATENCION');
  expect(transicionDeCita('devolver', 'EN_ATENCION')).toBe('EN_SALA');
  expect(transicionDeCita('cancelarPorMascotaInactiva', 'PROGRAMADA')).toBe('CANCELADA');
  expect(transicionDeCita('cancelarPorMascotaInactiva', 'EN_SALA')).toBe('CANCELADA');
});

it('Reprogramar escribe hora y veterinario anteriores en la misma transacción y usa el offset del token', async () => {
  const { caso, id, guardar, actualizar, leer, tx } = await preparar();
  const detalle = await caso.reprogramar(id, solicitud);
  expect(detalle).toMatchObject({ inicio: '2026-12-22T01:45:00+05:45', version: 2 });
  expect(actualizar).toHaveBeenCalledWith(
    CLINICA_A,
    id,
    1,
    expect.objectContaining({
      ahora,
      inicio: fechaCita('15:00'),
      fin: fechaCita('15:30'),
    }),
    tx,
  );
  expect(guardar).toHaveBeenCalledWith(
    expect.objectContaining({
      clinicaId: CLINICA_A,
      citaId: id,
      tipo: 'REPROGRAMACION',
      inicioAnterior: fechaCita('10:00'),
      inicioNuevo: fechaCita('15:00'),
      veterinarioAnteriorId: VET_M0.veterinarioId,
      veterinarioNuevoId: VET_M0.veterinarioId,
      registradoPor: USUARIO_1,
      registradoPorNombre: 'Ana Pérez',
      registradoEn: ahora,
    }),
    tx,
  );
  expect(leer).toHaveBeenLastCalledWith(CLINICA_A, id, tx);
});

it('Cancelar conserva el historial y libera el espacio; Historial muestra autor, fecha y motivo', async () => {
  const { caso, id, citas } = await preparar();
  await caso.reprogramar(id, solicitud);
  await expect(caso.cancelar(id, { ...cancelacion, version: 2 })).resolves.toMatchObject({
    estado: 'CANCELADA',
    version: 3,
  });
  expect(
    await citas.listarProgramadas(CLINICA_A, [VET_M0.veterinarioId], {
      inicio: fechaCita('15:00'),
      fin: fechaCita('15:30'),
    }),
  ).toEqual([]);
  const { items } = await caso.cambios(id);
  expect(items).toHaveLength(2);
  expect(items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        tipo: 'REPROGRAMACION',
        inicioAnterior: '2026-12-21T20:45:00+05:45',
      }),
      expect.objectContaining({ tipo: 'CANCELACION', motivo: 'SOLICITUD_TUTOR' }),
    ]),
  );
  expect(
    items.every(
      (item) =>
        item.registradoPor?.nombre === 'Ana Pérez' &&
        item.registradoEn === '2026-12-21T19:45:00+05:45',
    ),
  ).toBe(true);
});

it('Espacio ocupado, fuera de horario y en el pasado se distinguen', async () => {
  const { caso, id, reservar, actualizar, guardar } = await preparar();
  const ficha = {
    ...FICHA_PACIENTE,
    mascota: { ...FICHA_PACIENTE.mascota, mascotaId: '9858f0e2-57a2-4659-9ff3-725a3ce73467' },
  };
  await reservar('15:00', VET_M0, ficha);
  for (const [inicio, codigo] of [
    ['2026-12-21T15:00:00-05:00', 'HORARIO_OCUPADO'],
    ['2026-12-21T17:00:00-05:00', 'FUERA_DE_HORARIO'],
    ['2026-12-21T08:45:00-05:00', 'CITA_EN_EL_PASADO'],
  ]) {
    await expect(caso.reprogramar(id, { ...solicitud, inicio })).rejects.toMatchObject({ codigo });
  }
  expect(actualizar).not.toHaveBeenCalled();
  expect(guardar).not.toHaveBeenCalled();
});

it('Ya en sala y Atendida se rechazan antes de escribir', async () => {
  const { caso, id, citas, guardar, actualizar } = await preparar();
  citas.estadosAgenda.set(id, 'EN_SALA');
  await expect(caso.reprogramar(id, solicitud)).rejects.toMatchObject({
    codigo: 'TRANSICION_NO_PERMITIDA',
  });
  citas.estadosAgenda.set(id, 'ATENDIDA');
  await expect(caso.cancelar(id, cancelacion)).rejects.toMatchObject({
    codigo: 'TRANSICION_NO_PERMITIDA',
  });
  expect(actualizar).not.toHaveBeenCalled();
  expect(guardar).not.toHaveBeenCalled();
});

it('Excluye su propio espacio y comprueba la versión antes de evaluar la transición', async () => {
  const { caso, id } = await preparar();
  await expect(
    caso.reprogramar(id, { ...solicitud, inicio: '2026-12-21T10:15:00-05:00' }),
  ).resolves.toMatchObject({ version: 2 });
  await caso.cancelar(id, { ...cancelacion, version: 2 });
  await expect(caso.reprogramar(id, solicitud)).rejects.toMatchObject({
    codigo: 'VERSION_EN_CONFLICTO',
  });
});

it('Otro veterinario se valida en la sede de la cita y se comprueba el cruce por mascota', async () => {
  const { caso, id, horarios, reservar } = await preparar();
  await reservar('15:00', OTRO_VETERINARIO);
  await expect(caso.reprogramar(id, solicitud)).rejects.toMatchObject({
    codigo: 'MASCOTA_CON_CITA_EN_ESE_HORARIO',
  });
  await horarios.sincronizarVeterinarios(CLINICA_A, [VET_M0], ahora);
  await expect(
    caso.reprogramar(id, { ...solicitud, veterinarioId: OTRO_VETERINARIO.veterinarioId }),
  ).rejects.toMatchObject({ codigo: 'VETERINARIO_NO_ENCONTRADO' });
});

it('Cancelación manual rechaza MASCOTA_INACTIVADA y requiere observación con OTRO', () => {
  expect(() => cancelacionManual('MASCOTA_INACTIVADA')).toThrow('Uno o más datos no cumplen');
  expect(() => cancelacionManual('OTRO', ' \t\n ')).toThrow('Uno o más datos no cumplen');
  expect(cancelacionManual('OTRO', ' A petición del tutor ')).toEqual({
    motivo: 'OTRO',
    observacion: 'A petición del tutor',
  });
});
