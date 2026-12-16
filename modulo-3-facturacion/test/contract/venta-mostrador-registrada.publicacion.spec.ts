// Feature M3-008
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  PATRON_UUID,
  validarSobre,
  type SobreEvento,
} from '../../src/domain/model/shared/sobre-evento';
import type { VentaMostradorRegistradaDatos } from '../../src/domain/model/caja/venta-mostrador';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { bolsa, contextoVenta, ventaSimulada } from '../support/venta-mostrador';

it('VENTA_MOSTRADOR_REGISTRADA coincide con el ejemplo completo del contrato y la ruta', async () => {
  const doc = readFileSync(
    resolve(
      __dirname,
      '../../features/008-registrar-venta-de-mostrador/2-technical/contracts/evento-VENTA_MOSTRADOR_REGISTRADA.md',
    ),
    'utf8',
  );
  const ejemplo = JSON.parse(
    doc.slice(doc.indexOf('{'), doc.lastIndexOf('}') + 1),
  ) as SobreEvento<VentaMostradorRegistradaDatos>;
  const {
    clinicaId,
    correlacionId,
    zonaHoraria,
    datos: {
      sedeId,
      items: [{ productoId }],
    },
  } = ejemplo;
  const t = ventaSimulada(
    {
      ...contextoVenta,
      clinicaId,
      sedeActiva: sedeId,
      sedes: [sedeId],
      correlacionId,
      zonaHoraria,
    },
    () => new Date('2026-12-02T21:05:00Z'),
  );
  t.farmacia.obtenerProducto.mockResolvedValue({ ...bolsa, productoId });
  const { ventaId } = await t.vender({ items: [{ productoId, cantidad: '2' }] });
  expect(t.agregar).toHaveBeenCalledTimes(1);
  const sobre = t.agregar.mock.calls[0][0];
  const lineaId = t.ventas.insertarCargos.mock.calls[0][1][0].origenLinea;
  expect(validarSobre(sobre).valido).toBe(true);
  for (const id of [sobre.eventoId, ventaId, lineaId]) expect(id).toMatch(PATRON_UUID);
  expect(sobre).toStrictEqual({
    ...ejemplo,
    eventoId: sobre.eventoId,
    datos: { ...ejemplo.datos, ventaId, items: [{ ...ejemplo.datos.items[0], lineaId }] },
  });
  expect(MODULO.eventosPublicados).toContainEqual(
    expect.objectContaining({
      tipoEvento: sobre.tipoEvento,
      routingKey: 'facturacion.venta-mostrador.registrada',
    }),
  );
});
