// Feature M3-008
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';
const producto = {
  productoId: 'p1',
  codigo: 'A1',
  nombre: 'Alimento',
  presentacion: 'Bolsa',
  unidad: 'BOLSA',
  precioBase: '85000.00',
  existenciaSede: '10',
  requiereReceta: false,
};
const factura = { facturaId: 'f1', numero: 'FE-1', total: '202300.00', saldo: '202300.00' };
const venta = { ventaId: 'v1', factura, advertencias: [] };
const buscar = 'GET /api/farmacia/productos';
const vender = 'POST /api/ventas-mostrador';
const actual = 'GET /api/cajas/sesiones/actual';
function entrar(extra: Record<string, Ruta> = {}) {
  const llamadas = instalarFetch({
    'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas' } },
    'GET /api/sedes': { status: 200, body: { items: [{ sedeId: 's-1', nombre: 'Centro' }] } },
    [actual]: { status: 200, body: { sedeId: 's-1' } },
    [buscar]: { status: 200, body: { items: [producto] } },
    [vender]: { status: 201, body: venta },
    ...extra,
  });
  renderizarApp('/caja/venta', sesionDePrueba({ roles: ['CAJERO'] }));
  return llamadas;
}
beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});
async function consultar() {
  fireEvent.change(await screen.findByLabelText('Buscar producto'), { target: { value: 'Ali' } });
  fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
}
async function agregar() {
  await consultar();
  fireEvent.click(await screen.findByRole('button', { name: 'Agregar Alimento' }));
  fireEvent.change(screen.getByLabelText('Cantidad de Alimento'), { target: { value: '2' } });
}
const facturar = () => fireEvent.click(screen.getByRole('button', { name: 'Vender y facturar' }));
it('Venta a consumidor final con sede y enlace para cobrar', async () => {
  const llamadas = entrar();
  await agregar();
  expect(screen.getByLabelText('Consumidor final')).toBeChecked();
  facturar();
  expect(await screen.findByRole('link', { name: 'Cobrar' })).toHaveAttribute(
    'href',
    '/caja/facturas/f1/pago',
  );
  expect(screen.getByText('Factura FE-1')).toBeInTheDocument();
  expect(screen.getAllByText('$ 202.300,00')).toHaveLength(2);
  expect(llamadas.find((l) => l.path === '/api/farmacia/productos')?.query.get('q')).toBe('Ali');
  expect(llamadas.find((l) => l.method === 'POST')).toMatchObject({
    headers: { 'X-Sede-Id': 's-1' },
    body: {
      items: [{ productoId: 'p1', cantidad: '2' }],
      adquiriente: { tipo: 'CONSUMIDOR_FINAL' },
    },
  });
});
it('Requiere receta impide agregar', async () => {
  entrar({ [buscar]: { status: 200, body: { items: [{ ...producto, requiereReceta: true }] } } });
  await consultar();
  expect(await screen.findByRole('button', { name: 'Agregar Alimento' })).toBeDisabled();
  expect(screen.getByText(/requiere receta/i)).toBeInTheDocument();
});
it('Sin existencia avisa antes y después sin impedir la venta', async () => {
  entrar({
    [buscar]: { status: 200, body: { items: [{ ...producto, existenciaSede: '1.99' }] } },
    [vender]: {
      status: 201,
      body: { ...venta, advertencias: [{ productoId: 'p1', codigo: 'EXISTENCIA_INSUFICIENTE' }] },
    },
  });
  await agregar();
  expect(screen.getByText(/existencia insuficiente/i)).toBeInTheDocument();
  facturar();
  await screen.findByText('Factura FE-1');
  expect(screen.getByText(/existencia insuficiente/i)).toHaveTextContent('Alimento');
});
it('Sin caja ofrece ir a Mi caja', async () => {
  entrar({
    [actual]: error(409, 'CAJA_NO_ABIERTA', 'El usuario no tiene una caja abierta en la sede.'),
  });
  expect(await screen.findByRole('link', { name: 'Ir a Mi caja' })).toHaveAttribute(
    'href',
    '/caja',
  );
  expect(screen.queryByText('Vender y facturar')).toBeNull();
});
it('M4 caído muestra el mensaje legible', async () => {
  const mensaje = 'Farmacia no respondió a tiempo. Intente de nuevo en unos segundos.';
  entrar({ [buscar]: error(424, 'FARMACIA_NO_DISPONIBLE', mensaje) });
  await consultar();
  expect(await screen.findByText(mensaje)).toBeInTheDocument();
});
it('Otro con NIT', async () => {
  const llamadas = entrar();
  await agregar();
  fireEvent.click(screen.getByLabelText('Otro'));
  for (const [label, value] of [
    ['Tipo de documento', 'NIT'],
    ['Número de documento', '90001'],
    ['Nombre o razón social', 'Empresa'],
    ['Correo electrónico', 'ventas@example.org'],
  ]) {
    fireEvent.change(screen.getByLabelText(new RegExp('^' + label)), { target: { value } });
  }
  facturar();
  await screen.findByText('Factura FE-1');
  expect(llamadas.find((l) => l.method === 'POST')?.body.adquiriente).toMatchObject({
    tipo: 'OTRO',
    tipoDocumento: 'NIT',
    numeroDocumento: '90001',
    nombre: 'Empresa',
    email: 'ventas@example.org',
  });
});

it('quita un producto agregado', async () => {
  entrar();
  await agregar();
  fireEvent.click(screen.getByRole('button', { name: 'Quitar Alimento' }));
  expect(screen.queryByLabelText('Cantidad de Alimento')).toBeNull();
  expect(screen.getByText('Agregue un producto para empezar la venta.')).toBeInTheDocument();
});
it('si la caja cierra al vender, avisa y enlaza a Mi caja', async () => {
  const cerrada = error(409, 'CAJA_NO_ABIERTA', 'El usuario no tiene una caja abierta en la sede.');
  let abierta = true;
  entrar({
    [actual]: () => (abierta ? { status: 200, body: { sedeId: 's-1' } } : cerrada),
    [vender]: () => {
      abierta = false;
      return cerrada;
    },
  });
  await agregar();
  facturar();
  expect(await screen.findByRole('link', { name: 'Ir a Mi caja' })).toHaveAttribute(
    'href',
    '/caja',
  );
  expect(screen.getByText('No tiene una caja abierta en esta sede.')).toBeInTheDocument();
});
