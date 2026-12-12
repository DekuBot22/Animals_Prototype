// Feature M2-009
import type { Prisma } from '@prisma/client';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { PrismaCitaCambioRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita-cambio.repository';
import { PrismaSalaEsperaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-sala-espera.repository';
import type { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  configurarPacientesFrontUrl,
  EntornoInvalidoError,
} from '../../../src/infrastructure/config/entorno';
import { fechaCita } from '../../support/citas';
import { CLINICA_A, SEDE_1, USUARIO_1 } from '../../support/tokens';

const ahora = fechaCita('10:05');

it('El acceso a la sala acota clínica, sede, hoy local y los dos estados', async () => {
  const findMany = jest.fn().mockResolvedValue([]);
  const sala = new PrismaSalaEsperaRepository({ cita: { findMany } } as unknown as PrismaService);
  const rango = { inicio: fechaCita('00:00'), fin: fechaCita('00:00', '2026-12-22') };

  await sala.listar(CLINICA_A, SEDE_1, rango);
  expect(findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        clinicaId: CLINICA_A,
        sedeId: SEDE_1,
        inicio: { gte: rango.inicio, lt: rango.fin },
        estado: { in: ['EN_SALA', 'EN_ATENCION'] },
      },
    }),
  );
});

it('El UPDATE de atender escribe los tres campos de atención y conserva la llegada', async () => {
  const $executeRaw = jest.fn().mockResolvedValue(1);
  const tx = { $executeRaw } as unknown as ContextoTransaccion;
  const cambios = new PrismaCitaCambioRepository({} as PrismaService);

  await cambios.actualizar(
    CLINICA_A,
    'cita',
    1,
    {
      estado: 'EN_ATENCION',
      usuarioId: USUARIO_1,
      ahora,
      atiende: { veterinarioId: USUARIO_1, nombre: 'Dra. Ana' },
    },
    tx,
  );
  const campos = $executeRaw.mock.calls[0][1] as Prisma.Sql;
  expect(campos.sql).toMatch(
    /estado = \?, atencion_iniciada_en = \?,\s+atiende_veterinario_id = \?::uuid,\s+atiende_veterinario_nombre = \?/,
  );
  expect(campos.sql).not.toContain('llegada_en');
  expect(campos.values).toEqual(['EN_ATENCION', ahora, USUARIO_1, 'Dra. Ana']);
});

it('El UPDATE de devolver conserva llegada_en y limpia los tres campos de atención', async () => {
  const $executeRaw = jest.fn().mockResolvedValue(1);
  const tx = { $executeRaw } as unknown as ContextoTransaccion;
  const cambios = new PrismaCitaCambioRepository({} as PrismaService);

  await cambios.actualizar(
    CLINICA_A,
    'cita',
    2,
    { estado: 'EN_SALA', desdeAtencion: true, usuarioId: USUARIO_1, ahora },
    tx,
  );
  const campos = $executeRaw.mock.calls[0][1] as Prisma.Sql;
  expect(campos.sql).not.toContain('llegada_en');
  expect(campos.sql).toMatch(
    /atencion_iniciada_en = NULL,\s+atiende_veterinario_id = NULL, atiende_veterinario_nombre = NULL/,
  );
  expect(campos.values).toEqual(['EN_SALA']);
});

it('Valida PACIENTES_FRONT_URL y aplica el valor de desarrollo si falta', () => {
  expect(configurarPacientesFrontUrl({})).toBe('http://localhost:5171');
  expect(configurarPacientesFrontUrl({ PACIENTES_FRONT_URL: '  ' })).toBe('http://localhost:5171');
  expect(configurarPacientesFrontUrl({ PACIENTES_FRONT_URL: ' https://pacientes.test/m1/ ' })).toBe(
    'https://pacientes.test/m1/',
  );
  for (const url of [
    'pacientes.test',
    'ftp://pacientes.test',
    'https://pacientes.test/?id=1',
    'https://pacientes.test/#',
  ]) {
    const configurar = () => configurarPacientesFrontUrl({ PACIENTES_FRONT_URL: url });
    expect(configurar).toThrow(EntornoInvalidoError);
    expect(configurar).toThrow(
      'PACIENTES_FRONT_URL debe ser una URL http(s) sin consulta ni fragmento',
    );
  }
});
