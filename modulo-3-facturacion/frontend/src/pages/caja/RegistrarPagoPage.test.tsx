// Feature M3-012
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';

const ruta = '/caja/facturas/f1/pago';
const detalle = 'GET /api/facturas/f1';
const actual = 'GET /api/cajas/sesiones/actual';
const pagar = 'POST /api/facturas/f1/pagos';
const devolver = 'POST /api/pagos/p1/devolucion';
const factura = {
  facturaId: 'f1',
  numero: 'FE-1',
  total: '89400.00',
  saldo: '89400.00',
  estado: 'EMITIDA',
  estadoPago: 'PENDIENTE',
  pagos: [],
  emitidaEn: '2026-12-16T04:00:00Z',
  cufe: null,
  emisor: { razonSocial: 'Patitas' },
  adquiriente: { nombre: 'Ana' },
  lineas: [],
  subtotal: '89400.00',
  totalImpuestos: '0.00',
  totalRecargos: '0.00',
};
const pago = {
  pagoId: 'p1',
  tipo: 'PAGO',
  medio: 'EFECTIVO',
  valor: '89400.00',
  registradoEn: '2026-12-16T04:30:00Z',
  devuelto: false,
};
const pagada = { ...factura, saldo: '0.00', estadoPago: 'PAGADA', pagos: [pago] };
const tarjeta = { ...pago, medio: 'TARJETA_DEBITO', valor: '50000.00', referencia: 'ABC' };
const parcial = { ...factura, saldo: '39400.00', estadoPago: 'PARCIAL', pagos: [tarjeta] };
const ok = (body: object) => ({ status: 200, body });
const pagina = (items: object[]) => ok({ items, pagina: 1, tamanoPagina: 20, total: items.length });
function entrar(extra: Record<string, Ruta> = {}, rol = 'CAJERO', destino = ruta) {
  const llamadas = instalarFetch({
    'GET /api/clinica': ok({ nombreComercial: 'Patitas' }),
    'GET /api/sedes': pagina([{ sedeId: 's-1', nombre: 'Centro', activa: true }]),
    [actual]: ok({ sedeId: 's-1' }),
    [detalle]: ok(factura),
    ...extra,
  });
  renderizarApp(destino, sesionDePrueba({ roles: [rol] }));
  return llamadas;
}
beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});
const cambiar = (etiqueta: string, value: string) =>
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value } });
const pulsar = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
async function confirmarDevolucion() {
  fireEvent.click(await screen.findByRole('button', { name: 'Devolver' }));
  expect(screen.getByRole('dialog', { name: 'Devolver pago' })).toBeInTheDocument();
  cambiar('Motivo', 'corto');
  expect(screen.getByRole('button', { name: 'Confirmar devolución' })).toBeDisabled();
  cambiar('Motivo', '  Cobro por error  ');
  pulsar('Confirmar devolución');
}

it('Pago total con cambio, saldo nuevo y aviso de factura pagada', async () => {
  let cobrada = false;
  const llamadas = entrar({
    [detalle]: () => ok(cobrada ? pagada : factura),
    [pagar]: () => {
      cobrada = true;
      return {
        status: 201,
        body: { pagoId: 'p1', saldo: '0.00', cambio: '10600.00', estadoPago: 'PAGADA' },
      };
    },
  });
  expect(await screen.findByLabelText('Valor')).toHaveValue('89400.00');
  expect(screen.queryByRole('link', { name: 'Cobrar factura' })).toBeNull();
  expect(screen.getByText('Aún no hay pagos ni devoluciones.')).toBeInTheDocument();
  cambiar('Efectivo recibido', '100000');
  expect(screen.getByText('Cambio previsto $ 10.600,00')).toBeInTheDocument();
  pulsar('Registrar pago');
  await screen.findByText('Factura pagada.');
  expect(
    screen.getByText('Pago registrado. Cambio $ 10.600,00. Nuevo saldo $ 0,00.'),
  ).toBeInTheDocument();
  expect(screen.getByText('15 dic 2026 · 23:30')).toBeInTheDocument();
  expect(screen.queryByLabelText('Valor')).toBeNull();
  expect(llamadas.find((p) => p.method === 'POST')).toMatchObject({
    headers: { 'X-Sede-Id': 's-1' },
    body: { medio: 'EFECTIVO', valor: '89400.00', recibido: '100000' },
  });
});
it('Pago mixto propone el saldo tras la tarjeta y cobra el resto en efectivo', async () => {
  const estados = [
    factura,
    parcial,
    { ...pagada, pagos: [tarjeta, { ...pago, pagoId: 'p2', valor: '39400.00' }] },
  ];
  let paso = 0;
  const llamadas = entrar({
    [detalle]: () => ok(estados[paso]),
    [pagar]: () => {
      paso++;
      return { status: 201, body: { ...estados[paso], cambio: paso === 1 ? null : '0.00' } };
    },
  });
  await screen.findByLabelText('Valor');
  cambiar('Medio de pago', 'TARJETA_DEBITO');
  cambiar('Valor', '50000');
  cambiar('Referencia', ' ABC ');
  pulsar('Registrar pago');
  await screen.findByText('Parcial');
  expect(screen.getByLabelText('Valor')).toHaveValue('39400.00');
  expect(screen.getByText('Pago registrado. Nuevo saldo $ 39.400,00.')).toBeInTheDocument();
  cambiar('Efectivo recibido', '39400');
  pulsar('Registrar pago');
  await screen.findByText('Factura pagada.');
  expect(llamadas.filter((p) => p.method === 'POST').map((p) => p.body)).toEqual([
    { medio: 'TARJETA_DEBITO', valor: '50000', referencia: 'ABC' },
    { medio: 'EFECTIVO', valor: '39400.00', recibido: '39400' },
  ]);
});
it('Sin referencia impide pagar con tarjeta', async () => {
  const llamadas = entrar();
  await screen.findByLabelText('Valor');
  cambiar('Medio de pago', 'TARJETA_CREDITO');
  cambiar('Referencia', '  ');
  pulsar('Registrar pago');
  expect(
    screen.getByText('Los pagos con tarjeta o transferencia necesitan referencia.'),
  ).toBeInTheDocument();
  expect(llamadas.some((p) => p.method === 'POST')).toBe(false);
});
it('Devolución pide el motivo y muestra el pago devuelto y el saldo pendiente', async () => {
  let devuelto = false;
  const llamadas = entrar({
    [detalle]: () =>
      ok(
        devuelto
          ? {
              ...factura,
              pagos: [
                { ...pago, devuelto: true },
                { ...pago, pagoId: 'd1', tipo: 'DEVOLUCION', motivo: 'Cobro por error' },
              ],
            }
          : pagada,
      ),
    [devolver]: () => {
      devuelto = true;
      return {
        status: 201,
        body: { devolucionId: 'd1', saldo: factura.saldo, estadoPago: 'PENDIENTE' },
      };
    },
  });
  await confirmarDevolucion();
  await screen.findByText('Devuelto');
  expect(screen.getByText('Cobro por error')).toBeInTheDocument();
  expect(screen.getByLabelText('Valor')).toHaveValue(factura.saldo);
  expect(screen.queryByRole('button', { name: 'Devolver' })).toBeNull();
  expect(llamadas.find((p) => p.method === 'POST')).toMatchObject({
    headers: { 'X-Sede-Id': 's-1' },
    body: { motivo: 'Cobro por error' },
  });
});
it('Sin caja ofrece Mi caja y bloquea ambas operaciones', async () => {
  entrar({
    [detalle]: ok(parcial),
    [actual]: error(409, 'CAJA_NO_ABIERTA', 'El usuario no tiene una caja abierta en la sede.'),
  });
  expect(await screen.findByRole('link', { name: 'Ir a Mi caja' })).toHaveAttribute(
    'href',
    '/caja',
  );
  expect(screen.queryByLabelText('Valor')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Devolver' })).toBeNull();
});
it.each([
  ['PAGO_EXCEDE_SALDO', 'El pago supera el saldo de la factura.'],
  ['PAGO_YA_DEVUELTO', 'El pago ya fue devuelto.'],
])('recarga la factura y conserva el aviso ante %s', async (codigo, mensaje) => {
  const esPago = codigo === 'PAGO_EXCEDE_SALDO';
  let conflicto = false;
  entrar({
    [detalle]: () => ok(conflicto ? parcial : esPago ? factura : pagada),
    [esPago ? pagar : devolver]: () => {
      conflicto = true;
      return error(409, codigo, mensaje);
    },
  });
  if (esPago) {
    await screen.findByLabelText('Valor');
    cambiar('Efectivo recibido', '100000');
    pulsar('Registrar pago');
  } else await confirmarDevolucion();
  await screen.findByText('Parcial');
  expect(screen.getByText(mensaje)).toBeInTheDocument();
  expect(screen.getByLabelText('Valor')).toHaveValue(parcial.saldo);
});
it.each([
  ['CAJERO', 'EMITIDA', '89400.00', true],
  ['ADMIN_CLINICA', 'EMITIDA', '89400.00', false],
  ['CAJERO', 'ANULADA', '89400.00', false],
  ['CAJERO', 'EMITIDA', '0.00', false],
] as const)(
  'Cobrar en el detalle para %s con factura %s y saldo %s',
  async (rol, estado, saldo, visible) => {
    const f = {
      ...factura,
      estado,
      saldo,
      adquirienteNombre: 'Ana',
      adquirienteNumeroDocumento: '123',
    };
    entrar(
      { 'GET /api/cuentas': pagina([]), 'GET /api/facturas': pagina([f]), [detalle]: ok(f) },
      rol,
      '/caja/cuentas',
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'Facturas emitidas' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir la factura FE-1' }));
    await screen.findByLabelText('Factura FE-1');
    const enlace = screen.queryByRole('link', { name: 'Cobrar' });
    if (visible) {
      expect(enlace).toHaveAttribute('href', ruta);
      fireEvent.click(enlace!);
      expect(await screen.findByLabelText('Valor')).toHaveValue(saldo);
    } else expect(enlace).toBeNull();
  },
);
it('impide el acceso directo al administrador', async () => {
  const llamadas = entrar({}, 'ADMIN_CLINICA');
  await screen.findByRole('heading', { name: 'Impuestos y facturación' });
  expect(screen.queryByText('Cobrar factura')).toBeNull();
  expect(llamadas.some((p) => p.path === '/api/facturas/f1')).toBe(false);
});
