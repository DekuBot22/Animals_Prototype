// Feature M2-007
// Feature M2-011
import { Prisma } from '@prisma/client';
import type { CambioCita } from '../../../src/domain/model/citas/cambio-cita';
import type { ActualizacionCita } from '../../../src/domain/ports/out/citas/cita-cambio.repository.port';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { PrismaCitaCambioRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita-cambio.repository';
import type { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { fechaCita } from '../../support/citas';
import { VET_M0 } from '../../support/horarios';
import { CLINICA_A, USUARIO_1 } from '../../support/tokens';

const id = 'c158ef82-fc2c-48bc-9ff0-09b302a82349';
const ahora = fechaCita('09:00');
const reprogramacion: ActualizacionCita = {
  estado: 'PROGRAMADA',
  inicio: fechaCita('15:00'),
  fin: fechaCita('15:30'),
  veterinario: VET_M0,
  usuarioId: USUARIO_1,
  ahora,
};
const cancelacion: CambioCita = {
  clinicaId: CLINICA_A,
  citaId: id,
  registradoPor: USUARIO_1,
  registradoPorNombre: 'Ana Pérez',
  registradoEn: ahora,
  tipo: 'CANCELACION',
  motivo: 'OTRO',
  observacion: 'Nota',
  inicioAnterior: null,
  inicioNuevo: null,
  veterinarioAnteriorId: null,
  veterinarioNuevoId: null,
};

it('Bloqueo y UPDATE filtran por clínica y el UPDATE usa la versión esperada', async () => {
  const $queryRaw = jest.fn().mockResolvedValue([{ mascotaId: id }]);
  const $executeRaw = jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(0);
  const tx = { $queryRaw, $executeRaw } as unknown as ContextoTransaccion;
  const repo = new PrismaCitaCambioRepository({} as PrismaService);

  await repo.bloquear(CLINICA_A, id, tx);
  const [seleccion, ...filtro] = $queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
  expect(seleccion.join('?')).toMatch(
    /FROM cita\s+WHERE clinica_id = \?::uuid AND id = \?::uuid\s+FOR UPDATE/,
  );
  expect(filtro).toEqual([CLINICA_A, id]);

  await repo.actualizar(CLINICA_A, id, 2, reprogramacion, tx);
  const [sql, campos, usuario, fecha, ...claves] = $executeRaw.mock.calls[0] as [
    TemplateStringsArray,
    Prisma.Sql,
    string,
    Date,
    ...unknown[],
  ];
  expect(sql.join('?')).toMatch(
    /WHERE clinica_id = \?::uuid AND id = \?::uuid AND version = \?::integer/,
  );
  expect(sql.join('?')).toContain('version = version + 1');
  expect(claves).toEqual([CLINICA_A, id, 2]);
  expect($queryRaw.mock.calls[1][0].join('?')).toContain('pg_advisory_xact_lock(20701');
  expect($queryRaw.mock.calls[2][0].join('?')).toContain(
    'WHERE clinica_id = ?::uuid AND id = ?::uuid',
  );
  expect($queryRaw.mock.calls[3][0].join('?')).toContain('pg_advisory_xact_lock(20702');
  expect(usuario).toBe(USUARIO_1);
  expect(fecha).toBe(ahora);
  expect(campos.sql).toContain('agendada_en = ?');
  expect(campos.values[2]).toBe(ahora);
  await expect(repo.actualizar(CLINICA_A, id, 2, reprogramacion, tx)).rejects.toMatchObject({
    codigo: 'VERSION_EN_CONFLICTO',
  });
});

it('Inserta el historial con el cliente de la transacción y la clínica del cambio', async () => {
  const create = jest.fn().mockResolvedValue({});
  const fueraDeTransaccion = jest.fn();
  const tx = { citaCambio: { create } } as unknown as ContextoTransaccion;
  const repo = new PrismaCitaCambioRepository({
    citaCambio: { create: fueraDeTransaccion },
  } as unknown as PrismaService);
  await repo.registrar(cancelacion, tx);
  expect(create).toHaveBeenCalledWith({ data: { ...cancelacion, id: expect.any(String) } });
  expect(fueraDeTransaccion).not.toHaveBeenCalled();
});

it('Historial ordena por fecha e ID y filtra la cita y los nombres de veterinarios por clínica', async () => {
  const findMany = jest.fn().mockResolvedValue([
    {
      ...cancelacion,
      id,
      tipo: 'REPROGRAMACION',
      veterinarioAnteriorId: VET_M0.veterinarioId,
      veterinarioNuevoId: 'sin-copia',
      registradoPor: null,
      registradoPorNombre: null,
    },
  ]);
  const nombres = jest
    .fn()
    .mockResolvedValue([{ veterinarioId: VET_M0.veterinarioId, nombre: VET_M0.nombre }]);
  const repo = new PrismaCitaCambioRepository({
    citaCambio: { findMany },
    veterinarioAgenda: { findMany: nombres },
  } as unknown as PrismaService);
  const cambios = await repo.listarCambios(CLINICA_A, id);
  expect(findMany).toHaveBeenCalledWith({
    where: { clinicaId: CLINICA_A, citaId: id },
    orderBy: [{ registradoEn: 'asc' }, { id: 'asc' }],
  });
  expect(nombres).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { clinicaId: CLINICA_A, veterinarioId: { in: [VET_M0.veterinarioId, 'sin-copia'] } },
    }),
  );
  expect(cambios).toEqual([
    expect.objectContaining({
      veterinarioAnterior: { veterinarioId: VET_M0.veterinarioId, nombre: VET_M0.nombre },
      veterinarioNuevo: null,
      registradoPor: null,
    }),
  ]);
});

it.each([
  ['cita_veterinario_sin_cruce', 'HORARIO_OCUPADO'],
  ['cita_mascota_sin_cruce', 'MASCOTA_CON_CITA_EN_ESE_HORARIO'],
])('El UPDATE traduce 23P01 de %s a %s', async (restriccion, codigo) => {
  const error = new Prisma.PrismaClientKnownRequestError('Raw query failed', {
    code: 'P2010',
    clientVersion: '5.22.0',
    meta: { code: '23P01', message: '"' + restriccion + '"' },
  });
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    $executeRaw: jest.fn().mockRejectedValue(error),
  } as unknown as ContextoTransaccion;
  const repo = new PrismaCitaCambioRepository({} as PrismaService);
  await expect(repo.actualizar(CLINICA_A, id, 1, reprogramacion, tx)).rejects.toMatchObject({
    codigo,
    http: 409,
  });
});
