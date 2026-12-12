// Feature M2-008
import type { Prisma } from '@prisma/client';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { PrismaCitaCambioRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita-cambio.repository';
import type { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { fechaCita } from '../../support/citas';
import { CLINICA_A, USUARIO_1 } from '../../support/tokens';

const citaId = 'c158ef82-fc2c-48bc-9ff0-09b302a82349';
const ahora = fechaCita('10:20');
const adaptador = new PrismaCitaCambioRepository({} as PrismaService);

it.each([
  ['EN_SALA', 'estado = ?, llegada_en = ?', ['EN_SALA', ahora]],
  ['NO_ASISTIO', 'estado = ?', ['NO_ASISTIO']],
] as const)(
  'El UPDATE de %s escribe las columnas previstas con auditoría, clínica y versión',
  async (estado, columnas, valores) => {
    const $executeRaw = jest.fn().mockResolvedValue(1);
    const tx = { $executeRaw } as unknown as ContextoTransaccion;
    await adaptador.actualizar(CLINICA_A, citaId, 3, { estado, usuarioId: USUARIO_1, ahora }, tx);
    const [sql, campos, ...parametros] = $executeRaw.mock.calls[0] as [
      TemplateStringsArray,
      Prisma.Sql,
      ...unknown[],
    ];
    expect(campos.sql).toBe(columnas);
    expect(campos.values).toEqual(valores);
    expect(sql.join('?')).toMatch(
      /WHERE clinica_id = \?::uuid AND id = \?::uuid AND version = \?::integer/,
    );
    expect(sql.join('?')).toContain('version = version + 1');
    expect(sql.join('?')).toContain('actualizado_por = ?::uuid, actualizado_en = ?');
    expect(parametros).toEqual([USUARIO_1, ahora, CLINICA_A, citaId, 3]);
  },
);
