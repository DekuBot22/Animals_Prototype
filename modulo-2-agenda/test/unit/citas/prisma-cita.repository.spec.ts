// Feature M2-005
// Feature M2-011
import { Prisma } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { citaProgramada } from '../../../src/domain/model/citas/cita';
import { PrismaCitaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita.repository';
import type { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { fechaCita } from '../../support/citas';
import { VET_M0 } from '../../support/horarios';
import { FICHA_PACIENTE, SERVICIO_AGENDA, SERVICIO_ID } from '../../support/pacientes';
import { CLINICA_A, SEDE_1, USUARIO_1 } from '../../support/tokens';

const datos = {
  clinicaId: CLINICA_A,
  sedeId: SEDE_1,
  usuarioId: USUARIO_1,
  zonaHoraria: 'America/Bogota',
  agendadaEn: fechaCita('08:00'),
  ficha: FICHA_PACIENTE,
};
const programada = citaProgramada(datos, fechaCita('10:00'), VET_M0, {
  ...SERVICIO_AGENDA,
  servicioId: SERVICIO_ID,
});
const migracion = () =>
  readFileSync('prisma/migrations/20261210000100_agendar_cita/migration.sql', 'utf8');

it.each([
  ['del veterinario', 'veterinario', 'HORARIO_OCUPADO'],
  ['de la mascota', 'mascota', 'MASCOTA_CON_CITA_EN_ESE_HORARIO'],
])('Exclusión %s en la migración y traducción de 23P01', async (_sujeto, campo, codigo) => {
  const nombre = `cita_${campo}_sin_cruce`;
  expect(migracion()).toMatch(
    new RegExp(
      `CONSTRAINT ${nombre} EXCLUDE USING gist \\(\\s*clinica_id WITH =, ${campo}_id WITH =, tstzrange\\(inicio, fin, '\\[\\)'\\) WITH &&\\s*\\) WHERE \\(tipo = 'PROGRAMADA' AND estado IN \\('PROGRAMADA', 'EN_SALA', 'EN_ATENCION'\\)\\)`,
    ),
  );
  const error = new Prisma.PrismaClientKnownRequestError('Raw query failed', {
    code: 'P2010',
    clientVersion: '5.22.0',
    meta: {
      code: '23P01',
      message: `ERROR: conflicting key value violates exclusion constraint "${nombre}"`,
    },
  });
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    $executeRaw: jest.fn().mockRejectedValue(error),
  } as unknown as ContextoTransaccion;
  const repo = new PrismaCitaRepository({} as PrismaService);
  await expect(repo.insertar(programada, tx)).rejects.toMatchObject({ codigo, http: 409 });
});

it('Aislamiento Prisma: las dos lecturas filtran la clínica aun con veterinarios compartidos', async () => {
  const findMany = jest.fn().mockResolvedValue([]);
  const repo = new PrismaCitaRepository({ cita: { findMany } } as unknown as PrismaService);
  const rango = { inicio: fechaCita('10:00'), fin: fechaCita('10:30') };
  await repo.listarProgramadas(CLINICA_A, [VET_M0.veterinarioId], rango);
  await repo.listar({
    clinicaId: CLINICA_A,
    veterinarioId: VET_M0.veterinarioId,
    desde: rango.inicio,
    hasta: rango.fin,
  });
  expect(findMany).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({ where: expect.objectContaining({ clinicaId: CLINICA_A }) }),
  );
  expect(findMany).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({
      where: expect.objectContaining({
        clinicaId: CLINICA_A,
        OR: expect.arrayContaining([
          { tipo: 'URGENCIA', inicio: { gte: rango.inicio, lt: rango.fin } },
        ]),
      }),
    }),
  );
});

it('La escritura copia alertas, contacto y servicio con parámetros y clínica explícitos', async () => {
  const $executeRaw = jest.fn().mockResolvedValue(1);
  const repo = new PrismaCitaRepository({} as PrismaService);
  const $queryRaw = jest.fn().mockResolvedValue([]);
  await repo.insertar(programada, { $executeRaw, $queryRaw } as unknown as ContextoTransaccion);
  expect($queryRaw.mock.calls.map(([sql]: [TemplateStringsArray]) => sql.join('?'))).toEqual([
    expect.stringContaining('pg_advisory_xact_lock(20701'),
    expect.stringContaining('pg_advisory_xact_lock(20702'),
  ]);
  const [fragmentos, ...valores] = $executeRaw.mock.calls[0] as [
    TemplateStringsArray,
    ...unknown[],
  ];
  expect(fragmentos.join('')).toContain('clinica_id, id, sede_id');
  expect(fragmentos.join('')).toContain('zona_horaria, agendada_en');
  expect(fragmentos.join('')).not.toMatch(/precio/);
  expect(valores).toEqual(
    expect.arrayContaining([
      CLINICA_A,
      SEDE_1,
      FICHA_PACIENTE.mascota.mascotaId,
      FICHA_PACIENTE.mascota.nombre,
      FICHA_PACIENTE.mascota.especie.nombre,
      JSON.stringify(FICHA_PACIENTE.mascota.alertas),
      FICHA_PACIENTE.tutor.tutorId,
      FICHA_PACIENTE.tutor.nombre,
      FICHA_PACIENTE.tutor.email,
      FICHA_PACIENTE.tutor.telefono,
      FICHA_PACIENTE.tutor.aceptaRecordatorios,
      datos.zonaHoraria,
      datos.agendadaEn,
      datos.usuarioId,
      SERVICIO_ID,
      SERVICIO_AGENDA.codigo,
      SERVICIO_AGENDA.nombre,
      SERVICIO_AGENDA.duracionMin,
    ]),
  );
});
