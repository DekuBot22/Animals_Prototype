// Feature M3-008
import { randomUUID } from 'node:crypto';
import { DependenciaNoDisponibleError } from '../../../src/domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import { leerItems } from '../../../src/domain/model/caja/venta-mostrador';
import { PATRON_UUID } from '../../../src/domain/model/shared/sobre-evento';
import { CLINICA_A, SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';
import {
  bolsa,
  item,
  pedido,
  ventaSimulada,
  contextoVenta,
  tx,
} from '../../support/venta-mostrador';

describe('Entrada antes de consultar la caja', () => {
  it.each(
    [
      undefined,
      null,
      {},
      'x',
      [null],
      [{}],
      [{ ...item, productoId: 'mal' }],
      [item, { ...item, productoId: item.productoId.toUpperCase() }],
      Array.from({ length: 101 }, () => ({ ...item, productoId: randomUUID() })),
    ].map((items) => ({ items })),
  )('rechaza lista inválida %#', async ({ items }) => {
    const t = ventaSimulada();
    await expect(t.vender({ items })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      http: 400,
    });
    expect(t.actual).not.toHaveBeenCalled();
  });
  it('distingue la lista vacía', async () => {
    await expect(ventaSimulada().vender({ items: [] })).rejects.toMatchObject({
      codigo: 'VENTA_SIN_ITEMS',
      http: 400,
    });
  });
  it.each([undefined, null, 2, '', '0', '-1', '2.001', '1e3', '100000000', '12,1'])(
    'cantidad inválida %p',
    (cantidad) => {
      expect(() => leerItems([{ ...item, cantidad }])).toThrow(
        expect.objectContaining({
          codigo: 'DATOS_INVALIDOS',
          detalles: [expect.objectContaining({ campo: 'items[0].cantidad' })],
        }),
      );
    },
  );
  it('permite 100 productos, centésimas y el máximo de numeric(10,2)', () => {
    const items = Array.from({ length: 100 }, (_, i) => ({
      productoId: randomUUID(),
      cantidad: i ? '0.01' : '99999999.99',
    }));
    expect(leerItems(items)).toEqual(items);
  });
  it.each([{ tipo: 'TUTOR' }, { tipo: 'X' }, { tipo: 'OTRO', email: 'mal' }])(
    'rechaza adquiriente %j',
    async (adquiriente) => {
      const t = ventaSimulada();
      await expect(t.vender({ ...pedido, adquiriente })).rejects.toMatchObject({
        codigo: 'DATOS_INVALIDOS',
      });
      expect(t.actual).not.toHaveBeenCalled();
    },
  );
  it('Otro exige documento y nombre', async () => {
    await expect(
      ventaSimulada().vender({ ...pedido, adquiriente: { tipo: 'OTRO', nombre: 'Empresa' } }),
    ).rejects.toMatchObject({ codigo: 'DATOS_ADQUIRIENTE_INCOMPLETOS' });
  });
});
it.each([null, { sedeId: SEDE_2 }])('sin caja en la sede no se llama a M4 (%j)', async (sesion) => {
  const t = ventaSimulada();
  t.actual.mockResolvedValue(sesion);
  await expect(t.vender()).rejects.toMatchObject({ codigo: 'CAJA_NO_ABIERTA' });
  expect(t.farmacia.obtenerProducto).not.toHaveBeenCalled();
  expect(t.ejecutar).not.toHaveBeenCalled();
});
it('si cierra durante la consulta a M4 no hay cargos', async () => {
  const t = ventaSimulada();
  t.ventas.bloquearAbierta.mockResolvedValue(false);
  await expect(t.vender()).rejects.toMatchObject({ codigo: 'CAJA_NO_ABIERTA' });
  expect(t.ventas.insertarCargos).not.toHaveBeenCalled();
});
it.each([
  new ProductoNoEncontradoError(),
  new DependenciaNoDisponibleError('FARMACIA_NO_DISPONIBLE'),
])('propaga %p antes de abrir la transacción', async (error) => {
  const t = ventaSimulada();
  t.farmacia.obtenerProducto.mockRejectedValue(error);
  await expect(t.vender()).rejects.toBe(error);
  expect(t.ejecutar).not.toHaveBeenCalled();
});
it('rechaza un producto con receta incluso en la segunda línea', async () => {
  const t = ventaSimulada();
  t.farmacia.obtenerProducto
    .mockResolvedValueOnce(bolsa)
    .mockResolvedValueOnce({ ...bolsa, productoId: SEDE_2, requiereReceta: true });
  await expect(t.vender({ items: [item, { ...item, productoId: SEDE_2 }] })).rejects.toMatchObject({
    codigo: 'PRODUCTO_REQUIERE_RECETA',
    http: 409,
  });
  expect(t.ejecutar).not.toHaveBeenCalled();
});
it('consumidor final por defecto y productos sin recargo', async () => {
  const t = ventaSimulada();
  const r = await t.vender();
  expect(t.emitir.mock.calls[0][0]).toMatchObject({
    origen: 'VENTA_MOSTRADOR',
    tutorId: null,
    adquiriente: { tipo: 'CONSUMIDOR_FINAL', tutorId: null },
  });
  expect(t.ventas.insertarCargos.mock.calls[0][1]).toMatchObject([
    {
      origen: 'VENTA_MOSTRADOR',
      origenId: r.ventaId,
      sedeId: SEDE_1,
      estado: 'PENDIENTE',
      tipo: 'PRODUCTO',
      codigo: bolsa.codigo,
      descripcion: bolsa.nombre,
      precioUnitario: '85000.00',
      categoriaImpuesto: 'GENERAL',
      cantidad: '2',
      tutorId: null,
      mascotaId: null,
      hospitalizacionId: null,
      recargoTipo: null,
      recargoPorcentaje: null,
      recargoValor: null,
    },
  ]);
});
it('caja, M4, transacción y mismo tx hasta el outbox con líneas únicas', async () => {
  const t = ventaSimulada();
  t.farmacia.obtenerProducto
    .mockResolvedValueOnce({ ...bolsa, existenciaSede: '2' })
    .mockResolvedValueOnce({ ...bolsa, productoId: SEDE_2, unidad: 'KG', existenciaSede: '0.09' });
  const segundo = { productoId: SEDE_2, cantidad: '0.10' };
  const r = await t.vender({
    items: [item, segundo],
    adquiriente: { tipo: 'OTRO', tipoDocumento: 'NIT', numeroDocumento: '123', nombre: ' SAS ' },
  });
  const orden = [
    t.actual,
    t.farmacia.obtenerProducto,
    t.ejecutar,
    t.ventas.bloquearAbierta,
    t.ventas.insertarCargos,
    t.emitir,
    t.ventas.insertar,
    t.agregar,
  ].flatMap((f) => f.mock.invocationCallOrder);
  expect(orden).toHaveLength(9);
  expect(orden).toEqual([...orden].sort((a, b) => a - b));
  expect(t.actual).toHaveBeenCalledWith(CLINICA_A, USUARIO_1);
  expect(t.farmacia.obtenerProducto.mock.calls).toEqual([[item.productoId], [SEDE_2]]);
  expect(t.ventas.bloquearAbierta).toHaveBeenCalledWith(
    CLINICA_A,
    USUARIO_1,
    SEDE_1,
    USUARIO_1,
    tx,
  );
  for (const fn of [
    t.ventas.bloquearAbierta,
    t.ventas.insertarCargos,
    t.emitir,
    t.ventas.insertar,
    t.agregar,
  ])
    expect(fn.mock.calls[0].at(-1)).toBe(tx);
  const cargos = t.ventas.insertarCargos.mock.calls[0][1];
  expect(t.ventas.insertarCargos.mock.calls[0][0]).toBe(CLINICA_A);
  expect(t.emitir.mock.calls[0][0]).toMatchObject({
    cargoIds: cargos.map((c) => c.cargoId),
    adquiriente: { tipo: 'OTRO', nombre: 'SAS' },
  });
  expect(t.ventas.insertar.mock.calls[0][0]).toEqual({
    clinicaId: CLINICA_A,
    ventaId: r.ventaId,
    sedeId: SEDE_1,
    sesionCajaId: USUARIO_1,
    facturaId: r.factura.facturaId,
    registradaPor: USUARIO_1,
  });
  expect(r.advertencias).toEqual([{ productoId: SEDE_2, codigo: 'EXISTENCIA_INSUFICIENTE' }]);
  expect(r.ventaId).toMatch(PATRON_UUID);
  expect(cargos[0].origenLinea).not.toBe(cargos[1].origenLinea);
  expect(t.agregar.mock.calls[0][0]).toMatchObject({
    correlacionId: contextoVenta.correlacionId,
    datos: {
      ventaId: r.ventaId,
      items: [
        { ...item, lineaId: cargos[0].origenLinea, unidad: 'BOLSA' },
        { ...segundo, lineaId: cargos[1].origenLinea, unidad: 'KG' },
      ],
    },
  });
});
it('la hora de registro viene de la venta y el hecho del reloj', async () => {
  const t = ventaSimulada();
  t.ventas.insertar.mockResolvedValue(new Date('2027-01-01T04:29:58Z'));
  await t.vender({ ...pedido, adquiriente: { tipo: 'CONSUMIDOR_FINAL' } });
  expect(t.agregar.mock.calls[0][0]).toMatchObject({
    ocurridoEn: '2026-12-31T23:30:00-05:00',
    datos: { registradaEn: '2026-12-31T23:29:58-05:00' },
  });
});

it('informa el primer ítem fallido aunque el segundo responda antes', async () => {
  const t = ventaSimulada();
  t.farmacia.obtenerProducto
    .mockImplementationOnce(async () => {
      await Promise.resolve();
      return { ...bolsa, requiereReceta: true };
    })
    .mockRejectedValueOnce(new ProductoNoEncontradoError());
  await expect(t.vender({ items: [item, { ...item, productoId: SEDE_2 }] })).rejects.toMatchObject({
    codigo: 'PRODUCTO_REQUIERE_RECETA',
  });
  expect(t.ejecutar).not.toHaveBeenCalled();
});
it.each(['TUTOR', 'DESCONOCIDO'])('solo ofrece adquirientes de venta para %s', async (tipo) => {
  await expect(ventaSimulada().vender({ ...pedido, adquiriente: { tipo } })).rejects.toMatchObject({
    detalles: [{ campo: 'adquiriente.tipo', problema: 'Seleccione Consumidor final u Otro.' }],
  });
});
