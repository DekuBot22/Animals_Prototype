// Feature M3-008
import { Prisma } from '@prisma/client';
import { prepararLinea } from '../../../src/domain/model/caja/venta-mostrador';
import { PrismaVentaMostradorRepository } from '../../../src/infrastructure/adapters/out/persistence/caja/prisma-venta-mostrador.repository';
import { OutboxRepository } from '../../../src/infrastructure/adapters/out/messaging/outbox.repository';
import { relojFijo } from '../../support/configuracion-fiscal';
import { crearClienteSqlFalso } from '../../support/sql-falso';
import { CLINICA_A, SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';
import { bolsa, item, ventaSimulada } from '../../support/venta-mostrador';

const acceso = new PrismaVentaMostradorRepository();
it('FOR SHARE restringe la sesión abierta por clínica, cajero, sede e id', async () => {
  const { llamadas, tx } = crearClienteSqlFalso({ queryRaw: [[{ id: SEDE_2 }]] });
  expect(await acceso.bloquearAbierta(CLINICA_A, USUARIO_1, SEDE_1, SEDE_2, tx)).toBe(true);
  expect(llamadas[0].sql).toContain(
    "WHERE clinica_id=?::uuid AND cajero_id=?::uuid AND sede_id=?::uuid AND id=?::uuid AND estado='ABIERTA' FOR SHARE",
  );
  expect(llamadas[0].valores).toEqual([CLINICA_A, USUARIO_1, SEDE_1, SEDE_2]);
  expect(await acceso.bloquearAbierta(CLINICA_A, USUARIO_1, SEDE_1, SEDE_2, tx)).toBe(false);
});
it('un INSERT por lote usa la clínica, la línea de origen y now() sin recargo', async () => {
  const { cliente, tx } = crearClienteSqlFalso();
  const cargos = [item, { productoId: SEDE_2, cantidad: '0.25' }].map(
    (i) => prepararLinea(USUARIO_1, SEDE_1, i, bolsa).cargo,
  );
  await acceso.insertarCargos(CLINICA_A, cargos, tx);
  expect(cliente.$executeRaw).toHaveBeenCalledTimes(1);
  const sql = Prisma.sql(...cliente.$executeRaw.mock.calls[0]);
  expect(sql.sql).toContain('INSERT INTO cargo');
  expect(sql.sql).not.toMatch(/recargo|tutor|mascota|hospitalizacion/);
  expect(sql.sql.match(/now\(\)/g)).toHaveLength(2);
  expect(sql.values).toEqual(
    cargos.flatMap((c) => [
      c.cargoId,
      CLINICA_A,
      SEDE_1,
      'VENTA_MOSTRADOR',
      USUARIO_1,
      c.origenLinea,
      'PRODUCTO',
      bolsa.codigo,
      bolsa.nombre,
      c.cantidad,
      bolsa.precioBase,
      'GENERAL',
      'PENDIENTE',
    ]),
  );
});
it('la venta recupera registrada_en y el outbox de la base serializa el sobre con su ruta', async () => {
  const t = ventaSimulada();
  await t.vender();
  const fecha = relojFijo();
  const { llamadas, tx } = crearClienteSqlFalso({ queryRaw: [[{ registradaEn: fecha }]] });
  const venta = t.ventas.insertar.mock.calls[0][0];
  expect(await acceso.insertar(venta, tx)).toBe(fecha);
  expect(llamadas[0].sql).toContain('RETURNING registrada_en');
  expect(llamadas[0].valores).toEqual([
    venta.ventaId,
    CLINICA_A,
    SEDE_1,
    venta.sesionCajaId,
    venta.facturaId,
    USUARIO_1,
  ]);
  const sobre = t.agregar.mock.calls[0][0];
  await new OutboxRepository().agregar(sobre, tx);
  expect(llamadas[1].sql).toContain('INSERT INTO outbox_evento');
  expect(llamadas[1].valores.slice(1)).toEqual([
    sobre.eventoId,
    'VENTA_MOSTRADOR_REGISTRADA',
    'facturacion.venta-mostrador.registrada',
    JSON.stringify(sobre),
  ]);
});
