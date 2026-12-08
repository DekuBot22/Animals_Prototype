// Feature M4-012
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrdenDeCompraApi } from '../../api/ordenes-compra';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';

const API = '/api/ordenes-compra';
const DIRECCION = 'Carrera 7 # 45-18';
const VERSION_ERROR = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';
const orden: OrdenDeCompraApi = {
  ordenId: 'oc-1',
  sedeId: 's-1',
  proveedorId: 'pv-1',
  proveedor: 'Distribuidora del Caribe',
  numero: null,
  estado: 'BORRADOR',
  direccionEntrega: DIRECCION,
  observaciones: null,
  motivoCancelacion: null,
  correoPendiente: false,
  version: 1,
  creadaEn: '2026-12-05T02:30:00Z',
  enviadaEn: null,
  items: [
    {
      id: 'i-1',
      productoId: 'p-1',
      productoNombre: 'Amoxicilina',
      cantidad: '100.00',
      cantidadRecibida: '0.00',
      costoEstimado: '2000.00',
      manejaLote: true,
    },
  ],
};
const enviada: OrdenDeCompraApi = {
  ...orden,
  estado: 'ENVIADA',
  numero: 'OC-000001',
  version: 2,
  correoPendiente: true,
};
const pagina = <T,>(items: T[]) => ({
  status: 200,
  body: { items, total: items.length, pagina: 1, tamanoPagina: 20 },
});
const base: Record<string, Ruta> = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas' } },
  'GET /api/sedes': pagina([
    {
      sedeId: 's-1',
      nombre: 'Principal',
      ciudad: 'Bogotá',
      direccion: DIRECCION,
      telefono: null,
      activa: true,
    },
    {
      sedeId: 's-2',
      nombre: 'Norte',
      ciudad: 'Bogotá',
      direccion: 'Calle 90',
      telefono: null,
      activa: true,
    },
  ]),
  'GET /api/proveedores': pagina([
    { proveedorId: 'pv-1', razonSocial: orden.proveedor, activo: true },
  ]),
  'GET /admin/productos': pagina([{ productoId: 'p-1', codigo: 'AMX-250', nombre: 'Amoxicilina' }]),
  'GET /api/alertas': { status: 200, body: { items: [], resumen: {} } },
};
const abrir = (roles = ['ADMIN_CLINICA']) =>
  renderizarApp('/compras/ordenes', sesionDePrueba({ roles, sedes: ['s-1', 's-2'] }));

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('vet.m4.sedeActiva', 's-1');
  vi.restoreAllMocks();
});

describe('pantalla «Órdenes de compra»', () => {
  it('muestra la carga, el estado vacío y el acceso desde el menú', async () => {
    instalarFetch({ ...base, [`GET ${API}`]: pagina([]) });
    abrir();
    expect(screen.getByText('Cargando órdenes de compra…')).toBeInTheDocument();
    expect(await screen.findByText('No hay órdenes de compra')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Órdenes de compra' })).toBeInTheDocument();
  });

  it('precarga la dirección que da M0, permite editarla y agrega solo sugerencias elegidas', async () => {
    const usuario = userEvent.setup();
    const llamadas = instalarFetch({
      ...base,
      [`GET ${API}`]: pagina([]),
      [`GET ${API}/sugerencia`]: pagina([
        {
          productoId: 'p-1',
          nombre: 'Amoxicilina',
          existencia: '-5.00',
          stockMinimo: '10.00',
          cantidadSugerida: '25.00',
        },
        {
          productoId: 'p-2',
          nombre: 'Gasas',
          existencia: '1.00',
          stockMinimo: '2.00',
          cantidadSugerida: '3.00',
        },
      ]),
      [`POST ${API}`]: { status: 201, body: { ordenId: 'oc-2', estado: 'BORRADOR', version: 1 } },
    });
    abrir();
    const nueva = await screen.findByRole('button', { name: 'Nueva orden' });
    await waitFor(() => expect(nueva).toBeEnabled());
    await usuario.click(nueva);
    const modal = within(screen.getByRole('dialog'));
    const direccion = await modal.findByLabelText(/Dirección de entrega/);
    expect(direccion).toHaveValue(DIRECCION);
    await usuario.clear(direccion);
    await usuario.type(direccion, 'Nueva dirección');
    await usuario.selectOptions(modal.getByLabelText(/Proveedor/), 'pv-1');
    await usuario.click(modal.getByRole('button', { name: 'Sugerir productos' }));
    await usuario.click(await modal.findByRole('button', { name: 'Agregar Amoxicilina' }));
    expect(modal.getByLabelText(/Cantidad 1/)).toHaveValue('25.00');
    await usuario.click(modal.getByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByText('Borrador guardado')).toBeInTheDocument();
    expect(llamadas.find((llamada) => llamada.path === '/api/sedes')?.origen).toBe(
      'http://localhost:3000',
    );
    expect(
      llamadas.find((llamada) => llamada.path.endsWith('/sugerencia'))?.query.get('sedeId'),
    ).toBe('s-1');
    expect(
      llamadas.find((llamada) => llamada.path === API && llamada.method === 'POST')?.body,
    ).toEqual({
      sedeId: 's-1',
      proveedorId: 'pv-1',
      direccionEntrega: 'Nueva dirección',
      observaciones: '',
      items: [{ productoId: 'p-1', cantidad: '25.00' }],
    });
  });

  it('muestra el mensaje de conflicto, recarga la lista y usa la fecha de la clínica', async () => {
    const usuario = userEvent.setup();
    let consultadas = 0;
    instalarFetch({
      ...base,
      [`GET ${API}`]: () => pagina([{ ...orden, version: ++consultadas }]),
      [`PUT ${API}/oc-1`]: error(409, 'VERSION_EN_CONFLICTO', VERSION_ERROR),
    });
    abrir();
    expect(await screen.findByText('04 dic 2026 · 21:30')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Ver orden' }));
    await usuario.click(screen.getByRole('button', { name: 'Editar borrador' }));
    await usuario.click(await screen.findByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByText(VERSION_ERROR)).toBeInTheDocument();
    await waitFor(() => expect(consultadas).toBeGreaterThan(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('muestra el error de envío tal cual y reenvía una orden pendiente con su versión', async () => {
    const usuario = userEvent.setup();
    let actual = orden;
    const correo = 'El proveedor no tiene correo para enviar la orden.';
    const llamadas = instalarFetch({
      ...base,
      [`GET ${API}`]: () => pagina([actual]),
      [`POST ${API}/oc-1/envio`]: (peticion) => {
        if (peticion.body.reenviar) {
          actual = { ...enviada, correoPendiente: false, version: 3 };
          return {
            status: 200,
            body: { numero: enviada.numero, estado: enviada.estado, correoPendiente: false },
          };
        }
        return error(409, 'PROVEEDOR_SIN_EMAIL', correo);
      },
    });
    abrir();
    await usuario.click(await screen.findByRole('button', { name: 'Ver orden' }));
    await usuario.click(screen.getByRole('button', { name: 'Enviar orden' }));
    expect(await screen.findByText(correo)).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Cerrar' }));
    actual = enviada;
    await usuario.selectOptions(screen.getByLabelText('Estado'), 'ENVIADA');
    await usuario.click(await screen.findByRole('button', { name: 'Ver orden' }));
    await usuario.click(screen.getByRole('button', { name: 'Reenviar correo' }));
    expect(await screen.findByText('Correo reenviado')).toBeInTheDocument();
    expect(llamadas.filter((llamada) => llamada.path.endsWith('/envio')).at(-1)?.body).toEqual({
      version: 2,
      reenviar: true,
    });
  });

  it('el auxiliar registra la recepción en la sede de la orden y ve la advertencia por cantidad', async () => {
    const usuario = userEvent.setup();
    const llamadas = instalarFetch({
      ...base,
      [`GET ${API}`]: pagina([enviada]),
      [`POST ${API}/oc-1/recepciones`]: {
        status: 201,
        body: {
          entradaId: 'e-1',
          estadoOrden: 'RECIBIDA',
          advertencias: [
            { productoId: 'p-1', mensaje: 'La cantidad recibida supera la cantidad pedida.' },
          ],
        },
      },
    });
    abrir(['AUX_FARMACIA']);
    await usuario.click(await screen.findByRole('button', { name: 'Ver orden' }));
    expect(screen.queryByRole('button', { name: 'Nueva orden' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar orden' })).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Registrar recepción' }));
    const modal = within(screen.getByRole('dialog'));
    await usuario.type(modal.getByLabelText(/Documento del proveedor/), 'FV-001');
    await usuario.selectOptions(modal.getByLabelText(/Producto recibido 1/), 'p-1');
    await usuario.type(modal.getByLabelText(/Cantidad recibida 1/), '101');
    await usuario.type(modal.getByLabelText(/Código de lote 1/), 'AMX-1');
    fireEvent.change(modal.getByLabelText(/Fecha de vencimiento 1/), {
      target: { value: '2027-10-01' },
    });
    await usuario.click(modal.getByRole('button', { name: 'Confirmar recepción' }));
    expect(
      await screen.findByText('La cantidad recibida supera la cantidad pedida.'),
    ).toBeInTheDocument();
    const recepcion = llamadas.find((llamada) => llamada.path.endsWith('/recepciones'));
    expect(recepcion?.headers['X-Sede-Id']).toBe('s-1');
    expect(recepcion?.body).toEqual({
      documentoProveedor: 'FV-001',
      items: [
        {
          productoId: 'p-1',
          cantidad: '101',
          costoUnitario: '2000.00',
          codigoLote: 'AMX-1',
          fechaVencimiento: '2027-10-01',
        },
      ],
    });
  });

  it('envía la cancelación con el motivo y la versión de la orden', async () => {
    const usuario = userEvent.setup();
    const llamadas = instalarFetch({
      ...base,
      [`GET ${API}`]: pagina([orden]),
      [`POST ${API}/oc-1/cancelacion`]: { status: 200, body: { ...orden, estado: 'CANCELADA' } },
    });
    abrir();
    await usuario.click(await screen.findByRole('button', { name: 'Ver orden' }));
    await usuario.click(screen.getByRole('button', { name: 'Cancelar orden' }));
    const confirmar = screen.getByRole('button', { name: 'Confirmar cancelación' });
    expect(confirmar).toBeDisabled();
    await usuario.type(screen.getByLabelText(/Motivo de cancelación/), 'Pedido reemplazado');
    await usuario.click(confirmar);
    expect(await screen.findByText('Orden cancelada')).toBeInTheDocument();
    expect(llamadas.find((llamada) => llamada.path.endsWith('/cancelacion'))?.body).toEqual({
      motivo: 'Pedido reemplazado',
      version: 1,
    });
  });
});
