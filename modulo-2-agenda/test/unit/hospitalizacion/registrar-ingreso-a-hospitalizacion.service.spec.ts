// Feature M2-012
import { Prisma } from '@prisma/client';
import { DependenciaNoDisponibleError } from '../../../src/domain/errors/error-dominio';
import { Jaula } from '../../../src/domain/model/hospitalizacion/jaula';
import { validarDatosIngreso } from '../../../src/domain/model/hospitalizacion/hospitalizacion';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { RegistrarIngresoAHospitalizacionService } from '../../../src/application/services/hospitalizacion/registrar-ingreso-a-hospitalizacion.service';
import { traducirDuplicadoHospitalizacion } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/error-duplicado-hospitalizacion';
import { PrismaOcupacionJaulas } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-ocupacion-jaulas.adapter';
import type { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { CAMPOS_JAULA } from '../../support/jaulas';
import { FICHA_PACIENTE, MASCOTA_ID } from '../../support/pacientes';
import { CLINICA_A, SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

const jaulaId = '46ad7aa2-0462-4d10-8499-66f887a55d55';
const datos = { mascotaId: MASCOTA_ID, jaulaId, motivo: 'Observación', infeccioso: true };
const ahora = new Date('2026-12-12T16:35:00Z');
const tx: ContextoTransaccion = { __tipo: 'ContextoTransaccion' };
const jaula = new Jaula({
  ...CAMPOS_JAULA,
  clinicaId: CLINICA_A,
  sedeId: SEDE_1,
  jaulaId,
  estado: 'FUERA_DE_SERVICIO',
  version: 1,
  tamanoMaximo: 'MEDIANO',
});

function preparar() {
  const ficha = {
    ...FICHA_PACIENTE,
    mascota: { ...FICHA_PACIENTE.mascota, tamano: 'GIGANTE' as const },
  };
  const contexto = {
    clinicaId: () => CLINICA_A,
    obtener: () => ({
      clinicaId: CLINICA_A,
      sedeActiva: SEDE_1,
      usuarioId: USUARIO_1,
      nombre: 'Ana Pérez',
      zonaHoraria: 'America/Bogota',
      roles: ['VETERINARIO'],
      sedes: [SEDE_1, SEDE_2],
      correlacionId: 'prueba',
    }),
    obtenerOpcional: () => undefined,
  };
  const pacientes = { obtenerFicha: jest.fn().mockResolvedValue(ficha) };
  const jaulas = { bloquear: jest.fn().mockResolvedValue(jaula) };
  const hospitalizaciones = {
    existeActiva: jest.fn().mockResolvedValue(true),
    insertar: jest.fn().mockResolvedValue('h-1'),
  };
  const tramos = { insertar: jest.fn().mockResolvedValue('t-1') };
  const ocupacion = { listarOcupadas: jest.fn().mockResolvedValue(new Set([jaulaId])) };
  const transaccion = { ejecutar: jest.fn((trabajo) => trabajo(tx)) };
  const servicio = new RegistrarIngresoAHospitalizacionService(
    contexto,
    pacientes,
    jaulas,
    hospitalizaciones,
    tramos,
    ocupacion,
    transaccion,
    () => ahora,
  );
  return { servicio, pacientes, jaulas, hospitalizaciones, tramos, ocupacion, transaccion, ficha };
}

it('Orden: datos inválidos, M1 y mascota fallecida se resuelven antes de abrir la transacción', async () => {
  const f = preparar();
  await expect(f.servicio.registrar({ ...datos, infeccioso: 'true' })).rejects.toMatchObject({
    codigo: 'DATOS_INVALIDOS',
  });
  expect(f.pacientes.obtenerFicha).not.toHaveBeenCalled();
  f.pacientes.obtenerFicha.mockRejectedValueOnce(
    new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE'),
  );
  await expect(f.servicio.registrar(datos)).rejects.toMatchObject({
    codigo: 'PACIENTES_NO_DISPONIBLE',
  });
  f.pacientes.obtenerFicha.mockResolvedValueOnce({
    ...f.ficha,
    mascota: { ...f.ficha.mascota, estado: 'FALLECIDA' },
  });
  await expect(f.servicio.registrar(datos)).rejects.toMatchObject({ codigo: 'MASCOTA_FALLECIDA' });
  expect(f.transaccion.ejecutar).not.toHaveBeenCalled();
});

it('Orden dentro de la transacción: sede/archivo, estancia activa, servicio, ocupación, tamaño y aislamiento', async () => {
  const f = preparar();
  const registrar = () => f.servicio.registrar(datos);
  f.jaulas.bloquear.mockResolvedValueOnce(new Jaula({ ...jaula.datos, sedeId: SEDE_2 }));
  await expect(registrar()).rejects.toMatchObject({ codigo: 'JAULA_NO_ENCONTRADA' });
  f.jaulas.bloquear.mockResolvedValueOnce(new Jaula({ ...jaula.datos, estado: 'ARCHIVADA' }));
  await expect(registrar()).rejects.toMatchObject({ codigo: 'JAULA_NO_ENCONTRADA' });
  expect(f.hospitalizaciones.existeActiva).not.toHaveBeenCalled();
  await expect(registrar()).rejects.toMatchObject({ codigo: 'MASCOTA_YA_HOSPITALIZADA' });
  f.hospitalizaciones.existeActiva.mockResolvedValue(false);
  await expect(registrar()).rejects.toMatchObject({ codigo: 'JAULA_FUERA_DE_SERVICIO' });
  expect(f.ocupacion.listarOcupadas).not.toHaveBeenCalled();
  f.jaulas.bloquear.mockResolvedValue(new Jaula({ ...jaula.datos, estado: 'ACTIVA' }));
  await expect(registrar()).rejects.toMatchObject({ codigo: 'JAULA_OCUPADA' });
  f.ocupacion.listarOcupadas.mockResolvedValue(new Set());
  await expect(registrar()).rejects.toMatchObject({ codigo: 'TAMANO_NO_COMPATIBLE' });
  f.pacientes.obtenerFicha.mockResolvedValue(FICHA_PACIENTE);
  await expect(registrar()).rejects.toMatchObject({ codigo: 'REQUIERE_AISLAMIENTO' });
  expect(f.hospitalizaciones.insertar).not.toHaveBeenCalled();
  expect(f.tramos.insertar).not.toHaveBeenCalled();
  expect(f.jaulas.bloquear).toHaveBeenCalledWith(CLINICA_A, jaulaId, tx);
  expect(f.ocupacion.listarOcupadas).toHaveBeenCalledWith(CLINICA_A, SEDE_1, [jaulaId], tx);
});

it.each(['GENERAL', 'AISLAMIENTO', 'UCI'] as const)(
  'Un paciente no infeccioso de tamaño NO_APLICA puede ingresar a %s',
  async (area) => {
    const f = preparar();
    f.jaulas.bloquear.mockResolvedValue(new Jaula({ ...jaula.datos, estado: 'ACTIVA', area }));
    f.pacientes.obtenerFicha.mockResolvedValue({
      ...f.ficha,
      mascota: { ...f.ficha.mascota, tamano: 'NO_APLICA' },
    });
    f.hospitalizaciones.existeActiva.mockResolvedValue(false);
    f.ocupacion.listarOcupadas.mockResolvedValue(new Set());
    await expect(f.servicio.registrar({ ...datos, infeccioso: false })).resolves.toEqual({
      hospitalizacionId: 'h-1',
      tramoId: 't-1',
      ingresoEn: '2026-12-12T11:35:00-05:00',
      version: 1,
    });
    expect(f.pacientes.obtenerFicha.mock.invocationCallOrder[0]).toBeLessThan(
      f.transaccion.ejecutar.mock.invocationCallOrder[0],
    );
    expect(f.tramos.insertar).toHaveBeenCalledWith(
      expect.objectContaining({ area, hospitalizacionId: 'h-1', desde: ahora, hasta: null }),
      tx,
    );
  },
);

it.each([
  ['mascota inválida', { mascotaId: 'inválido' }],
  ['jaula nula', { jaulaId: null }],
  ['atención inválida', { atencionId: 'inválido' }],
  ['atención nula', { atencionId: null }],
  ['infeccioso ausente', { infeccioso: undefined }],
  ['motivo vacío', { motivo: ' ' }],
  ['motivo largo', { motivo: 'x'.repeat(1001) }],
  ['diagnóstico largo', { diagnosticoIngreso: 'x'.repeat(1001) }],
  ['carácter nulo en diagnóstico', { diagnosticoIngreso: '\u0000' }],
  ['hora del cliente', { ingresoEn: '2026-12-12' }],
])('Valida forma y límites del ingreso (%s)', (_caso, entrada) => {
  expect(() => validarDatosIngreso({ ...datos, ...entrada })).toThrow(
    'Uno o más datos no cumplen las reglas; revise los campos marcados.',
  );
});

it('Normaliza los campos opcionales y conserva el límite de 1000 caracteres', () => {
  const motivo = 'x'.repeat(1000);
  expect(
    validarDatosIngreso({ ...datos, motivo: ` ${motivo} `, diagnosticoIngreso: ' \t ' }),
  ).toEqual({
    ...datos,
    motivo,
    diagnosticoIngreso: null,
    atencionId: null,
  });
});

it('Tarifa congelada: el tramo insertado conserva la tarifa y los datos vigentes al ingresar', async () => {
  const f = preparar();
  let datosVigentes = { ...jaula.datos, estado: 'ACTIVA' as const };
  f.jaulas.bloquear.mockImplementation(async () => new Jaula({ ...datosVigentes }));
  f.pacientes.obtenerFicha.mockResolvedValue(FICHA_PACIENTE);
  f.hospitalizaciones.existeActiva.mockResolvedValue(false);
  f.ocupacion.listarOcupadas.mockResolvedValue(new Set());

  await f.servicio.registrar({ ...datos, infeccioso: false });
  datosVigentes = {
    ...datosVigentes,
    codigo: 'G-02',
    area: 'UCI',
    tarifaNoche: '90000.00',
    categoriaImpuesto: 'EXENTO',
  };
  expect(f.tramos.insertar).toHaveBeenCalledWith(
    expect.objectContaining({
      tarifaNoche: '80000.00',
      jaulaCodigo: 'G-01',
      area: 'GENERAL',
      categoriaImpuesto: 'GENERAL',
    }),
    tx,
  );
});

function errorSql(message: string, code = '23505') {
  return new Prisma.PrismaClientKnownRequestError('Error SQL', {
    code: 'P2010',
    clientVersion: 'prueba',
    meta: { code, message },
  });
}

// Mensajes de PostgreSQL 16 copiados de la corrida real anterior a esta corrección.
const duplicadoJaula =
  'Key (clinica_id, jaula_id)=(ab5e594d-2aaf-4975-93d4-7062e534a0f3, 17eac8d7-840a-4a24-af5a-37c17b77b1c4) already exists.';
const duplicadoMascota =
  'Key (clinica_id, mascota_id)=(c07380ab-43e5-4256-b337-470fc470e3d1, a2b3653d-8a12-4369-8127-d8b5229e7861) already exists.';

it.each([
  ['JAULA_OCUPADA', duplicadoJaula, 'tramo_hospitalizacion_jaula_abierta_uq'],
  ['MASCOTA_YA_HOSPITALIZADA', duplicadoMascota, 'hospitalizacion_mascota_activa_uq'],
])(
  'Traduce el 23505 de PostgreSQL a %s con las columnas de la clave o el nombre del índice',
  (codigo, mensajeReal, indice) => {
    for (const mensaje of [
      mensajeReal,
      `duplicate key value violates unique constraint "${indice}"`,
    ]) {
      expect(() => traducirDuplicadoHospitalizacion(errorSql(mensaje))).toThrow(
        expect.objectContaining({ codigo }),
      );
    }
  },
);

it('Solo traduce las violaciones de los dos índices parciales', () => {
  for (const error of [
    errorSql(
      'Key (clinica_id, id)=(ab5e594d-2aaf-4975-93d4-7062e534a0f3, 17eac8d7-840a-4a24-af5a-37c17b77b1c4) already exists.',
    ),
    errorSql('duplicate key value violates unique constraint "hospitalizacion_pkey"'),
    errorSql(duplicadoJaula, '23514'),
  ]) {
    expect(() => traducirDuplicadoHospitalizacion(error)).toThrow(error);
  }
});

it('La ocupación usa tramos abiertos de la clínica y sede, con el cliente de la transacción cuando existe', async () => {
  const consultaGeneral = jest.fn().mockResolvedValue([]);
  const consultaTransaccional = jest.fn().mockResolvedValue([{ jaulaId }]);
  const prisma = {
    tramoHospitalizacion: { findMany: consultaGeneral },
  } as unknown as PrismaService;
  const tx = {
    tramoHospitalizacion: { findMany: consultaTransaccional },
  } as unknown as ContextoTransaccion;
  const ocupacion = new PrismaOcupacionJaulas(prisma);
  const filtro = {
    where: {
      clinicaId: CLINICA_A,
      jaulaId: { in: [jaulaId] },
      hasta: null,
      jaula: { sedeId: SEDE_1 },
    },
    select: { jaulaId: true },
  };
  await expect(ocupacion.listarOcupadas(CLINICA_A, SEDE_1, [])).resolves.toEqual(new Set());
  expect(consultaGeneral).not.toHaveBeenCalled();
  await expect(ocupacion.listarOcupadas(CLINICA_A, SEDE_1, [jaulaId], tx)).resolves.toEqual(
    new Set([jaulaId]),
  );
  expect(consultaTransaccional).toHaveBeenCalledWith(filtro);
  expect(consultaGeneral).not.toHaveBeenCalled();
  await expect(ocupacion.listarOcupadas(CLINICA_A, SEDE_1, [jaulaId])).resolves.toEqual(new Set());
  expect(consultaGeneral).toHaveBeenCalledWith(filtro);
});
