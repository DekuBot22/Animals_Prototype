// Feature M3-012
import { RegistrarPagoService } from '../../../src/application/services/caja/registrar-pago.service';
import { aplicarMovimiento, leerPago, resumirSesion } from '../../../src/domain/model/caja/pago';
import { calcularArqueo } from '../../../src/domain/model/caja/sesion-caja';
import type { PagoRepositoryPort } from '../../../src/domain/ports/out/caja/pago.repository.port';
import { CLINICA_A, SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';
import { contextoVenta, tx } from '../../support/venta-mostrador';

const efectivo = { medio: 'EFECTIVO', valor: '89400', recibido: '100000' };
const tarjeta = { medio: 'TARJETA_DEBITO', valor: '50000', referencia: '  Ref 1  ' };
const factura = { estado: 'EMITIDA', total: '89400.00', saldo: '89400.00' } as const;
const motivo = 'Pago por error';
function preparar() {
  const pagos: jest.Mocked<PagoRepositoryPort> = {
    bloquearCaja: jest.fn().mockResolvedValue('actual'),
    bloquearFactura: jest.fn().mockResolvedValue(factura),
    original: jest.fn().mockResolvedValue({
      pagoId: SEDE_2,
      facturaId: SEDE_1,
      sesionCajaId: 'anterior',
      medio: 'TARJETA_DEBITO',
      valor: '50000.00',
    }),
    yaDevuelto: jest.fn().mockResolvedValue(false),
    insertar: jest.fn().mockResolvedValue('nuevo'),
    actualizarSaldo: jest.fn(),
    existeFactura: jest.fn().mockResolvedValue(true),
    listar: jest.fn().mockResolvedValue([]),
  };
  const ejecutar = jest.fn((trabajo) => trabajo(tx));
  const servicio = new RegistrarPagoService(
    {
      obtener: () => contextoVenta,
      obtenerOpcional: () => contextoVenta,
      clinicaId: () => CLINICA_A,
    },
    { ejecutar },
    pagos,
  );
  return { servicio, pagos, ejecutar };
}

it.each([
  [{ medio: 'CHEQUE' }, 'DATOS_INVALIDOS'],
  [{ medio: null }, 'DATOS_INVALIDOS'],
  [{ valor: undefined }, 'DATOS_INVALIDOS'],
  [{ valor: 23 }, 'DATOS_INVALIDOS'],
  ...['0', '-1', '1.001', '10000000000', '1e4', '', '1,2'].map((valor) => [
    { valor },
    'VALOR_INVALIDO',
  ]),
  [{ recibido: undefined }, 'DATOS_INVALIDOS'],
  [{ recibido: 100000 }, 'DATOS_INVALIDOS'],
  [{ recibido: '10000000000' }, 'VALOR_INVALIDO'],
  [{ recibido: '1.234' }, 'VALOR_INVALIDO'],
  [{ recibido: '-1' }, 'VALOR_INVALIDO'],
  [{ recibido: '89399.99' }, 'EFECTIVO_INSUFICIENTE'],
  [{ recibido: '0' }, 'EFECTIVO_INSUFICIENTE'],
  [{ ...tarjeta, referencia: '   ' }, 'REFERENCIA_REQUERIDA'],
  [{ ...tarjeta, referencia: undefined }, 'REFERENCIA_REQUERIDA'],
  [{ ...tarjeta, referencia: 'x'.repeat(101) }, 'DATOS_INVALIDOS'],
  [{ ...tarjeta, referencia: 3 }, 'DATOS_INVALIDOS'],
] as [object, string][])('valida %j antes de consultar la caja', async (parcial, codigo) => {
  const t = preparar();
  await expect(t.servicio.registrar(SEDE_1, { ...efectivo, ...parcial })).rejects.toMatchObject({
    codigo,
    http: 400,
  });
  expect(t.ejecutar).not.toHaveBeenCalled();
});
it.each(['TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA'])(
  'sin cambio con %s',
  async (medio) => {
    const { servicio, pagos } = preparar();
    expect(await servicio.registrar(SEDE_1, { ...tarjeta, medio, recibido: 'mal' })).toEqual({
      pagoId: 'nuevo',
      saldo: '39400.00',
      estadoPago: 'PARCIAL',
      cambio: null,
    });
    expect(pagos.insertar.mock.calls[0][2]).toMatchObject({
      medio,
      referencia: 'Ref 1',
      recibido: null,
      cambio: null,
    });
    expect(
      leerPago({ ...tarjeta, medio, referencia: ' ' + 'x'.repeat(100) }).referencia,
    ).toHaveLength(100);
  },
);
it('efectivo ignora referencia y calcula hasta el último centavo', () => {
  expect(
    leerPago({ ...efectivo, referencia: 123, valor: '0.01', recibido: '9999999999.99' }),
  ).toMatchObject({ cambio: '9999999999.98', referencia: null });
  expect(leerPago({ ...efectivo, valor: '9999999999.99', recibido: '9999999999.99' }).cambio).toBe(
    '0.00',
  );
  expect(aplicarMovimiento(factura, leerPago(efectivo))).toEqual({
    saldo: '0.00',
    estadoPago: 'PAGADA',
  });
});
it('bloquea caja y factura antes de insertar y actualizar en la misma transacción', async () => {
  const { servicio, pagos: p } = preparar();
  await servicio.registrar(SEDE_1, efectivo);
  expect(p.bloquearCaja).toHaveBeenCalledWith(CLINICA_A, USUARIO_1, SEDE_1, tx);
  expect(p.bloquearFactura).toHaveBeenCalledWith(CLINICA_A, SEDE_1, tx);
  expect(p.insertar).toHaveBeenCalledWith(
    CLINICA_A,
    SEDE_1,
    expect.objectContaining({ sesionCajaId: 'actual', sedeId: SEDE_1, registradoPor: USUARIO_1 }),
    tx,
  );
  expect(p.actualizarSaldo).toHaveBeenCalledWith(
    CLINICA_A,
    SEDE_1,
    { saldo: '0.00', estadoPago: 'PAGADA' },
    tx,
  );
  const orden = [p.bloquearCaja, p.bloquearFactura, p.insertar, p.actualizarSaldo].map(
    (f) => f.mock.invocationCallOrder[0],
  );
  expect(orden).toEqual([...orden].sort((a, b) => a - b));
});
it('caja antes que identificadores y factura antes que saldo', async () => {
  const { servicio, pagos: p } = preparar();
  p.bloquearCaja.mockResolvedValue(null);
  await expect(servicio.registrar('x', efectivo)).rejects.toMatchObject({
    codigo: 'CAJA_NO_ABIERTA',
  });
  await expect(servicio.devolver('x', motivo)).rejects.toMatchObject({ codigo: 'CAJA_NO_ABIERTA' });
  p.bloquearCaja.mockResolvedValue('caja');
  await expect(servicio.registrar('x', efectivo)).rejects.toMatchObject({
    codigo: 'FACTURA_NO_ENCONTRADA',
  });
  await expect(servicio.devolver('x', motivo)).rejects.toMatchObject({
    codigo: 'PAGO_NO_ENCONTRADO',
  });
  expect(p.bloquearFactura).not.toHaveBeenCalled();
  expect(p.original).not.toHaveBeenCalled();
  p.bloquearFactura.mockResolvedValue(null);
  await expect(servicio.registrar(SEDE_1, efectivo)).rejects.toMatchObject({
    codigo: 'FACTURA_NO_ENCONTRADA',
  });
  p.bloquearFactura.mockResolvedValue({ ...factura, estado: 'ANULADA', saldo: '0' });
  await expect(servicio.registrar(SEDE_1, efectivo)).rejects.toMatchObject({
    codigo: 'FACTURA_ANULADA',
  });
  expect(p.insertar).not.toHaveBeenCalled();
});
it.each(['0.00', '89399.99'])('rechaza un valor mayor que el saldo %s', async (saldo) => {
  const { servicio, pagos: p } = preparar();
  p.bloquearFactura.mockResolvedValue({ ...factura, saldo });
  await expect(servicio.registrar(SEDE_1, efectivo)).rejects.toMatchObject({
    codigo: 'PAGO_EXCEDE_SALDO',
  });
  expect(p.insertar).not.toHaveBeenCalled();
});
it.each([undefined, 5, ' 123456789 ', 'x'.repeat(501)])(
  'rechaza motivo %p antes de la caja',
  async (m) => {
    const t = preparar();
    await expect(t.servicio.devolver(SEDE_2, m)).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'motivo' }],
    });
    expect(t.ejecutar).not.toHaveBeenCalled();
  },
);
it('solo devuelve pagos de la clínica y comprueba la devolución después de bloquear', async () => {
  const { servicio, pagos: p } = preparar();
  p.original.mockResolvedValueOnce(null);
  await expect(servicio.devolver(SEDE_2, motivo)).rejects.toMatchObject({
    codigo: 'PAGO_NO_ENCONTRADO',
  });
  expect(p.bloquearFactura).not.toHaveBeenCalled();
  p.yaDevuelto.mockResolvedValue(true);
  await expect(servicio.devolver(SEDE_2, motivo)).rejects.toMatchObject({
    codigo: 'PAGO_YA_DEVUELTO',
  });
  expect(p.insertar).not.toHaveBeenCalled();
  expect(p.bloquearFactura.mock.invocationCallOrder[0]).toBeLessThan(
    p.yaDevuelto.mock.invocationCallOrder[0],
  );
});
it.each([10, 500])(
  'devuelve en la caja actual con el mismo medio y motivo de %i caracteres',
  async (largo) => {
    const { servicio, pagos: p } = preparar();
    p.bloquearFactura.mockResolvedValue({ ...factura, saldo: '39400.00' });
    expect(await servicio.devolver(SEDE_2, ' ' + 'a'.repeat(largo) + ' ')).toEqual({
      devolucionId: 'nuevo',
      saldo: '89400.00',
      estadoPago: 'PENDIENTE',
    });
    expect(p.insertar).toHaveBeenCalledWith(
      CLINICA_A,
      SEDE_1,
      {
        tipo: 'DEVOLUCION',
        medio: 'TARJETA_DEBITO',
        valor: '50000.00',
        sesionCajaId: 'actual',
        sedeId: SEDE_1,
        registradoPor: USUARIO_1,
        referencia: null,
        recibido: null,
        cambio: null,
        pagoOriginalId: SEDE_2,
        motivo: 'a'.repeat(largo),
      },
      tx,
    );
    const pasos = [
      p.bloquearCaja,
      p.original,
      p.bloquearFactura,
      p.yaDevuelto,
      p.insertar,
      p.actualizarSaldo,
    ];
    const orden = pasos.map((f) => f.mock.invocationCallOrder[0]);
    expect(orden).toEqual([...orden].sort((a, b) => a - b));
    for (const f of pasos) expect(f.mock.calls[0].at(-1)).toBe(tx);
  },
);
it.each([
  ['9999999999.99', '0', '0.01', '0'],
  ['0', '9999999999.99', '0', '0.01'],
  ['0', '0', '0', '10000000000'],
])('tope del arqueo con base %s y contado %s', (base, contado, pagos, devoluciones) => {
  const { totalesPorMedio: t } = resumirSesion([]);
  Object.assign(t.EFECTIVO, { pagos, devoluciones });
  expect(() => calcularArqueo(base, contado, t)).toThrow(
    expect.objectContaining({
      codigo: 'DATOS_INVALIDOS',
      detalles: [
        { campo: 'efectivoContado', problema: 'El arqueo excede el importe máximo permitido.' },
      ],
    }),
  );
});
