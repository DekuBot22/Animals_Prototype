// Feature M2-009
import { ConsultarSalaDeEsperaService } from '../../../src/application/services/citas/consultar-sala-de-espera.service';
import { ESTADOS_AGENDA, type EstadoAgenda } from '../../../src/domain/model/citas/agenda';
import { SalaEspera, type CitaEnSalaGuardada } from '../../../src/domain/model/citas/sala-espera';
import { transicionDeCita } from '../../../src/domain/model/citas/transiciones-cita';
import { fechaCita, OTRO_VETERINARIO, transaccionEnMemoria } from '../../support/citas';
import { FICHA_PACIENTE } from '../../support/pacientes';
import { CLINICA_A, SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

const USUARIO_2 = OTRO_VETERINARIO.veterinarioId;
const ahora = fechaCita('10:30');
const datos = {
  clinicaId: CLINICA_A,
  sedeActiva: SEDE_1,
  sedes: [SEDE_1, SEDE_2],
  usuarioId: USUARIO_1,
  nombre: 'Dra. Ana',
  roles: ['VETERINARIO'],
  zonaHoraria: 'America/Bogota',
  correlacionId: 'consulta',
};
const mascotaId = FICHA_PACIENTE.mascota.mascotaId;
const cita = {
  sedeId: SEDE_1,
  estado: 'EN_SALA' as EstadoAgenda,
  version: 1,
  inicio: fechaCita('10:00'),
  veterinarioId: USUARIO_2,
  duracionMin: 15,
  zonaHoraria: datos.zonaHoraria,
  mascotaId,
  atiendeVeterinarioId: USUARIO_1,
};
const fila: CitaEnSalaGuardada = {
  citaId: 'programada',
  tipo: 'PROGRAMADA',
  estado: 'EN_SALA',
  inicio: cita.inicio,
  llegadaEn: fechaCita('09:50'),
  atencionIniciadaEn: null,
  mascotaId,
  mascotaNombre: 'Luna',
  especieNombre: 'Canino',
  alertas: FICHA_PACIENTE.mascota.alertas,
  tutorNombre: 'Andrea',
  servicioId: null,
  servicioNombre: null,
  veterinarioId: USUARIO_2,
  veterinarioNombre: 'Dr. Ruiz',
  atiendeVeterinarioId: null,
  atiendeVeterinarioNombre: null,
  version: 1,
};

function preparar(
  estado: EstadoAgenda = 'EN_SALA',
  cambiosFila: Partial<typeof cita> = {},
  basePacientes = 'https://pacientes.test/',
) {
  const cambios = {
    bloquear: jest.fn().mockResolvedValue({ ...cita, estado, ...cambiosFila }),
    actualizar: jest.fn().mockResolvedValue(undefined),
  };
  const acceso = { listar: jest.fn().mockResolvedValue([fila]) };
  const caso = new ConsultarSalaDeEsperaService(
    { clinicaId: () => CLINICA_A, obtener: () => datos, obtenerOpcional: () => datos },
    acceso,
    cambios,
    transaccionEnMemoria,
    () => ahora,
    basePacientes,
  );
  return { caso, cambios, acceso };
}

it('La espera es cero si la llegada es posterior al reloj de la consulta', () => {
  const sala = new SalaEspera(ahora, datos.zonaHoraria);
  const [item] = sala.proyectar([{ ...fila, llegadaEn: fechaCita('10:31') }]);

  expect(item.minutosEspera).toBe(0);
});

it('Orden: urgencias por llegada, programadas por inicio y desempate por citaId', () => {
  const sala = new SalaEspera(ahora, datos.zonaHoraria);
  const urgencia = { ...fila, tipo: 'URGENCIA' as const, llegadaEn: fechaCita('10:05') };
  const items = sala.proyectar([
    { ...fila, citaId: 'programada-b' },
    { ...urgencia, citaId: 'urgencia-tarde', llegadaEn: fechaCita('10:06') },
    { ...fila, citaId: 'programada-a', llegadaEn: fechaCita('09:55'), estado: 'EN_ATENCION' },
    { ...urgencia, citaId: 'urgencia-temprana' },
    {
      ...fila,
      citaId: 'programada-previa',
      inicio: fechaCita('09:30'),
      llegadaEn: fechaCita('10:15'),
    },
  ]);
  expect(items.map((item) => item.citaId)).toEqual([
    'urgencia-temprana',
    'urgencia-tarde',
    'programada-previa',
    'programada-a',
    'programada-b',
  ]);
});

it('Pide solo hoy local de la sede activa y proyecta alertas y minutos de espera', async () => {
  const { caso, acceso } = preparar();
  acceso.listar.mockResolvedValue([
    {
      ...fila,
      estado: 'EN_ATENCION',
      atencionIniciadaEn: new Date('2026-12-21T10:05:59-05:00'),
      atiendeVeterinarioId: USUARIO_1,
      atiendeVeterinarioNombre: datos.nombre,
    },
    { ...fila, citaId: 'esperando', inicio: fechaCita('10:15') },
  ]);
  const { items } = await caso.listar();
  expect(acceso.listar).toHaveBeenCalledWith(CLINICA_A, SEDE_1, {
    inicio: fechaCita('00:00'),
    fin: fechaCita('00:00', '2026-12-22'),
  });
  expect(items[0]).toMatchObject({
    alertas: FICHA_PACIENTE.mascota.alertas,
    minutosEspera: 15,
    llegadaEn: '2026-12-21T09:50:00-05:00',
    atiende: { veterinarioId: USUARIO_1, nombre: datos.nombre },
  });
  expect(items[1]).toMatchObject({ minutosEspera: 40, atiende: null });
});

it('Atender: escribe al veterinario del token aunque la cita esté asignada a otro y devuelve el enlace', async () => {
  const { caso, cambios } = preparar();
  expect(await caso.atender('cita', { version: 1 })).toEqual({
    estado: 'EN_ATENCION',
    urlAtencion: 'https://pacientes.test/atenciones?mascotaId=' + mascotaId + '&citaId=cita',
    version: 2,
  });
  expect(cambios.actualizar).toHaveBeenCalledWith(
    CLINICA_A,
    'cita',
    1,
    {
      estado: 'EN_ATENCION',
      ahora,
      usuarioId: USUARIO_1,
      atiende: { veterinarioId: USUARIO_1, nombre: datos.nombre },
    },
    expect.anything(),
  );
});

it('Atender conserva la ruta de la base de M1 con barra final', async () => {
  const { caso } = preparar('EN_SALA', {}, 'https://pacientes.test/m1/');

  const { urlAtencion } = await caso.atender('cita', { version: 1 });

  expect(urlAtencion).toBe(
    `https://pacientes.test/m1/atenciones?mascotaId=${mascotaId}&citaId=cita`,
  );
});

it('Ya tomada: la transición se comprueba antes de la versión', async () => {
  const { caso, cambios } = preparar('EN_ATENCION', { version: 2 });
  await expect(caso.atender('cita', { version: 1 })).rejects.toMatchObject({
    codigo: 'TRANSICION_NO_PERMITIDA',
  });
  expect(cambios.actualizar).not.toHaveBeenCalled();
});

it('Devolver: usa la variante que conserva la llegada', async () => {
  const { caso, cambios } = preparar('EN_ATENCION');
  await expect(caso.devolver('cita', { version: 1 })).resolves.toEqual({
    estado: 'EN_SALA',
    version: 2,
  });
  expect(cambios.actualizar).toHaveBeenCalledWith(
    CLINICA_A,
    'cita',
    1,
    {
      estado: 'EN_SALA',
      desdeAtencion: true,
      ahora,
      usuarioId: USUARIO_1,
    },
    expect.anything(),
  );
});

it('De otro: comprueba al responsable antes de la versión', async () => {
  const { caso, cambios } = preparar('EN_ATENCION', {
    atiendeVeterinarioId: USUARIO_2,
    version: 2,
  });
  await expect(caso.devolver('cita', { version: 1 })).rejects.toMatchObject({
    codigo: 'NO_ES_QUIEN_ATIENDE',
  });
  expect(cambios.actualizar).not.toHaveBeenCalled();
});

it.each(['atender', 'devolver'] as const)(
  '%s exige la sede activa antes de comprobar el estado',
  async (accion) => {
    const { caso } = preparar('CANCELADA', { sedeId: SEDE_2 });
    await expect(caso[accion]('cita', { version: 0 })).rejects.toMatchObject({
      codigo: 'CITA_NO_ENCONTRADA',
    });
  },
);

it.each(ESTADOS_AGENDA)('Comprueba las dos transiciones para %s', async (estado) => {
  const { caso } = preparar(estado);
  if (estado === 'EN_SALA') {
    await expect(caso.atender('cita', { version: 0 })).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
  } else {
    await expect(caso.atender('cita', { version: 1 })).rejects.toMatchObject({
      codigo: 'TRANSICION_NO_PERMITIDA',
    });
  }
  if (estado === 'EN_ATENCION') {
    await expect(caso.devolver('cita', { version: 0 })).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
  } else {
    await expect(caso.devolver('cita', { version: 1 })).rejects.toMatchObject({
      codigo: 'TRANSICION_NO_PERMITIDA',
    });
  }
});

it.each(['llegada', 'inasistencia', 'reprogramar', 'cancelar', 'tomar'] as const)(
  'Una cita en atención rechaza %s',
  (accion) => {
    expect(() => transicionDeCita(accion, 'EN_ATENCION')).toThrow(
      'El estado actual de la cita no permite esta acción.',
    );
  },
);
