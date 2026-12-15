// Feature M3-004
import type { Prisma } from '@prisma/client';
import { RegistrarCargosDeLaAtencionService } from '../../../src/application/services/cargos/registrar-cargos-de-la-atencion.service';
import { aDecimal } from '../../../src/domain/model/shared/decimal-texto';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { leerAtencion } from '../../../src/infrastructure/adapters/in/messaging/cargos/leer-atencion';
import { PrismaCargoRepository } from '../../../src/infrastructure/adapters/out/persistence/cargos/prisma-cargo.repository';
import { avisoAtencion } from '../../support/atencion-finalizada';

it('inserta una sola vez en orden y protege la clave por clínica sin sobrescribir', async () => {
  const ejecutar = jest.fn(async (_sql: Prisma.Sql) => 2);
  const tx = { $executeRaw: ejecutar } as unknown as ContextoTransaccion;
  const servicio = new RegistrarCargosDeLaAtencionService(new PrismaCargoRepository(), {
    recargo: async () => ({ tipo: 'NOCTURNO', porcentaje: aDecimal('30') }),
  });
  const atencion = leerAtencion(avisoAtencion());
  const producto = atencion.insumos[0];
  producto.lineaId = '00000000-1111-4222-8333-444444444444';
  producto.nombre = "Gotas de O'Brien";
  await servicio.registrar(atencion, tx);
  expect(ejecutar).toHaveBeenCalledTimes(1);
  const [sql] = ejecutar.mock.calls[0];
  expect(sql.text).toMatch(/INSERT INTO cargo/i);
  expect(sql.text).toMatch(
    /ON CONFLICT \(clinica_id, origen, origen_id, origen_linea\) DO NOTHING/i,
  );
  expect(sql.text).not.toContain(producto.nombre);
  expect(sql.values.filter((v) => v === atencion.clinicaId)).toHaveLength(2);
  expect(sql.values).toEqual(
    expect.arrayContaining([
      producto.nombre,
      producto.lineaId,
      atencion.servicios[0].lineaId,
      '28500.00',
    ]),
  );
  expect(sql.values.indexOf(producto.lineaId)).toBeLessThan(
    sql.values.indexOf(atencion.servicios[0].lineaId),
  );
});
