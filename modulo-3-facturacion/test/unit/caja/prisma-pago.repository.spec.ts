// Feature M3-012
import { PrismaPagosDeSesion } from '../../../src/infrastructure/adapters/out/persistence/caja/prisma-pagos-de-sesion';
import { PrismaPagoRepository } from '../../../src/infrastructure/adapters/out/persistence/caja/prisma-pago.repository';
import type { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { crearClienteSqlFalso } from '../../support/sql-falso';
import { CLINICA_A, SEDE_1, USUARIO_1 } from '../../support/tokens';

it('el conflicto único de la devolución da PAGO_YA_DEVUELTO sin interpretar mensajes de Prisma', async () => {
  const { tx, llamadas } = crearClienteSqlFalso({ queryRaw: [[]] });
  const acceso = new PrismaPagoRepository({} as PrismaService);
  await expect(
    acceso.insertar(
      CLINICA_A,
      SEDE_1,
      {
        tipo: 'DEVOLUCION',
        medio: 'TRANSFERENCIA',
        valor: '0.01',
        motivo: 'Pago duplicado',
        sedeId: SEDE_1,
        sesionCajaId: USUARIO_1,
        registradoPor: USUARIO_1,
        pagoOriginalId: SEDE_1,
        referencia: null,
        recibido: null,
        cambio: null,
      },
      tx,
    ),
  ).rejects.toMatchObject({ codigo: 'PAGO_YA_DEVUELTO', http: 409 });
  expect(llamadas[0].sql).toContain(
    'ON CONFLICT (clinica_id,pago_original_id) DO NOTHING RETURNING id',
  );
});
it('suma por medio con el cliente del cierre y filtros de clínica y sesión', async () => {
  const filas = [
    ['PAGO', 'EFECTIVO', '10.10'],
    ['PAGO', 'EFECTIVO', '0.20'],
    ['DEVOLUCION', 'EFECTIVO', '1.00'],
    ['DEVOLUCION', 'TRANSFERENCIA', '3.00'],
  ].map(([tipo, medio, valor], i) => ({ pagoId: String(i), tipo, medio, valor }));
  const { tx, llamadas } = crearClienteSqlFalso({ queryRaw: [filas] });
  const normal = crearClienteSqlFalso();
  const acceso = new PrismaPagosDeSesion(normal.cliente as unknown as PrismaService);
  const r = await acceso.resumen(CLINICA_A, SEDE_1, tx);
  expect(normal.llamadas).toHaveLength(0);
  expect(llamadas[0]).toMatchObject({
    sql: expect.stringMatching(/WHERE clinica_id=\?::uuid AND sesion_caja_id=\?::uuid/),
    valores: [CLINICA_A, SEDE_1],
  });
  expect(r.pagos).toEqual(filas);
  expect(r.totalesPorMedio).toEqual({
    EFECTIVO: { pagos: '10.30', devoluciones: '1.00', neto: '9.30' },
    TRANSFERENCIA: { pagos: '0.00', devoluciones: '3.00', neto: '-3.00' },
    TARJETA_CREDITO: { pagos: '0.00', devoluciones: '0.00', neto: '0.00' },
    TARJETA_DEBITO: { pagos: '0.00', devoluciones: '0.00', neto: '0.00' },
  });
  await acceso.resumen(CLINICA_A, SEDE_1);
  expect(normal.llamadas[0]).toEqual(llamadas[0]);
});
it('bloqueos por clínica, sesión abierta de la sede y factura sin restricción de sede', async () => {
  const { tx, llamadas } = crearClienteSqlFalso();
  const acceso = new PrismaPagoRepository({} as PrismaService);
  await acceso.bloquearCaja(CLINICA_A, USUARIO_1, SEDE_1, tx);
  await acceso.bloquearFactura(CLINICA_A, SEDE_1, tx);
  expect(llamadas[0]).toMatchObject({
    sql: expect.stringMatching(/clinica_id=.*cajero_id=.*sede_id=.*estado='ABIERTA' FOR SHARE$/),
    valores: [CLINICA_A, USUARIO_1, SEDE_1],
  });
  expect(llamadas[1]).toMatchObject({
    sql: expect.stringMatching(/WHERE clinica_id=\?::uuid AND id=\?::uuid FOR UPDATE$/),
    valores: [CLINICA_A, SEDE_1],
  });
});
