// Feature M3-010
import type { Prisma } from '@prisma/client';
import { PrismaCargoFacturacionRepository } from '../../../src/infrastructure/adapters/out/persistence/facturas/prisma-cargo-facturacion.repository';
import type { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { crearClienteSqlFalso } from '../../support/sql-falso';
import { CLINICA_A, SEDE_1, SEDE_2 } from '../../support/tokens';

it('Bloqueo de cargos en una sentencia por clínica con ORDER BY id antes de FOR UPDATE', async () => {
  const { cliente, tx } = crearClienteSqlFalso();
  // El adaptador recibe un objeto Prisma.sql ya compuesto, con los parámetros expandidos.
  cliente.$queryRaw.mockResolvedValueOnce([]);
  const acceso = new PrismaCargoFacturacionRepository(cliente as unknown as PrismaService);
  await acceso.bloquearPorIds(CLINICA_A, [SEDE_2, SEDE_1], tx);
  expect(cliente.$queryRaw).toHaveBeenCalledTimes(1);
  expect(cliente.$executeRaw).not.toHaveBeenCalled();
  const consulta = cliente.$queryRaw.mock.calls[0][0] as unknown as Prisma.Sql;
  expect(consulta.sql.replace(/\s+/g, ' ').trim()).toMatch(
    /FROM cargo WHERE clinica_id = \?::uuid AND id = ANY\(.+\) ORDER BY id FOR UPDATE$/i,
  );
  expect(consulta.values).toEqual([CLINICA_A, SEDE_2, SEDE_1]);
});
