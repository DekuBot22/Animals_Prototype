// Feature M3-014
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';

const ruta = '/caja/facturas/f1/anular';
const detalle = 'GET /api/facturas/f1';
const anular = 'POST /api/facturas/f1/anulacion';
const ok = (body: object) => ({ status: 200, body });
const pagina = (items: object[]) => ok({ items, pagina: 1, tamanoPagina: 20, total: items.length });
const factura = {
  facturaId: 'f1',
  numero: 'FE-1',
  origen: 'CUENTA',
  total: '89400.00',
  saldo: '89400.00',
  estado: 'EMITIDA',
  estadoPago: 'PENDIENTE',
  estadoDian: 'NO_APLICA',
  pagos: [],
  version: 1,
  emitidaEn: '2026-12-16T04:00:00Z',
  cufe: null,
  emisor: { razonSocial: 'Patitas' },
  adquiriente: { tipo: 'TUTOR', nombre: 'Ana Gómez', tipoDocumento: 'CC', numeroDocumento: '1' },
  lineas: [],
  subtotal: '89400.00',
  totalImpuestos: '0.00',
  totalRecargos: '0.00',
  notaCredito: null,
  reemplazaA: null,
};
const observacion = 'Se cobró dos veces la consulta';
function entrar(extra: Record<string, Ruta> = {}, rol = 'ADMIN_CLINICA', destino = ruta) {
  const llamadas = instalarFetch({
    'GET /api/clinica': ok({ nombreComercial: 'Patitas' }),
    'GET /api/sedes': pagina([{ sedeId: 's-1', nombre: 'Centro', activa: true }]),
    [detalle]: ok(factura),
    ...extra,
  });
  renderizarApp(destino, sesionDePrueba({ roles: [rol] }));
  return llamadas;
}
const cambiar = (etiqueta: string, value: string) =>
  fireEvent.change(screen.getByLabelText(new RegExp('^' + etiqueta)), { target: { value } });
const pulsar = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const enviadas = (llamadas: ReturnType<typeof entrar>) =>
  llamadas.filter((p) => p.method === 'POST');
beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

it('Anula liberando los cargos: manda motivo, observación recortada, versión y sede, y muestra la nota crédito', async () => {
  const llamadas = entrar({
    [anular]: { status: 201, body: { notaCreditoId: 'n1', numero: 'NC-1' } },
  });
  await screen.findByRole('heading', { name: 'Anular la factura FE-1' });
  expect(screen.getByLabelText(/Liberar los cargos/)).toBeChecked();
  expect(screen.getByRole('button', { name: 'Anular factura' })).toBeDisabled();
  cambiar('Observación', 'corta');
  expect(screen.getByRole('button', { name: 'Anular factura' })).toBeDisabled();
  cambiar('Motivo', 'ERROR_EN_COBRO');
  cambiar('Observación', '  ' + observacion + ' ');
  pulsar('Anular factura');
  await screen.findByText('Factura anulada con la nota crédito NC-1.');
  expect(enviadas(llamadas)).toHaveLength(1);
  expect(enviadas(llamadas)[0]).toMatchObject({
    headers: { 'X-Sede-Id': 's-1' },
    body: { motivo: 'ERROR_EN_COBRO', observacion, liberarCargos: true, version: 1 },
  });
  expect(enviadas(llamadas)[0].body).not.toHaveProperty('refacturar');
  expect(screen.getByRole('link', { name: 'Volver a las facturas' })).toBeInTheDocument();
});

it('Un doble clic en Anular factura manda una sola petición', async () => {
  const llamadas = entrar({
    [anular]: { status: 201, body: { notaCreditoId: 'n1', numero: 'NC-1' } },
  });
  await screen.findByLabelText(/^Observación/);
  cambiar('Observación', observacion);
  const boton = screen.getByRole<HTMLButtonElement>('button', { name: 'Anular factura' });
  fireEvent.click(boton);
  expect(boton).toBeDisabled();
  fireEvent.click(boton);
  // El botón bloquea el segundo clic. Un envío directo comprueba también la guarda de enviar.
  fireEvent.submit(boton.form!);
  await screen.findByText('Factura anulada con la nota crédito NC-1.');
  expect(enviadas(llamadas)).toHaveLength(1);
});

it('Sin liberar los cargos manda liberarCargos en falso y no deja refacturar', async () => {
  const llamadas = entrar({
    [anular]: { status: 201, body: { notaCreditoId: 'n1', numero: 'NC-1' } },
  });
  await screen.findByLabelText(/^Observación/);
  fireEvent.click(screen.getByLabelText(/Liberar los cargos/));
  expect(screen.getByLabelText('Refacturar los mismos cargos')).toBeDisabled();
  cambiar('Observación', observacion);
  pulsar('Anular factura');
  await screen.findByText(/nota crédito NC-1/);
  expect(enviadas(llamadas)[0].body.liberarCargos).toBe(false);
});

it('Refactura a una empresa con NIT y muestra el número de la factura nueva', async () => {
  const llamadas = entrar({
    [anular]: {
      status: 201,
      body: {
        notaCreditoId: 'n1',
        numero: 'NC-1',
        facturaReemplazo: { facturaId: 'f2', numero: 'FE-2' },
      },
    },
  });
  await screen.findByLabelText(/^Observación/);
  cambiar('Observación', observacion);
  fireEvent.click(screen.getByLabelText('Refacturar los mismos cargos'));
  fireEvent.click(screen.getByLabelText('Otro'));
  cambiar('Número de documento', ' 900123456 ');
  cambiar('Nombre o razón social', 'Veterinaria Amiga SAS');
  cambiar('Correo', 'compras@amiga.example');
  pulsar('Anular factura');
  await screen.findByText('Se emitió la factura FE-2 con los mismos cargos.');
  expect(enviadas(llamadas)[0].body.refacturar).toEqual({
    adquiriente: {
      tipo: 'OTRO',
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456',
      nombre: 'Veterinaria Amiga SAS',
      email: 'compras@amiga.example',
    },
  });
});

it('Refacturar al tutor manda solo el tipo', async () => {
  const llamadas = entrar({
    [anular]: { status: 201, body: { notaCreditoId: 'n1', numero: 'NC-1' } },
  });
  await screen.findByLabelText(/^Observación/);
  cambiar('Observación', observacion);
  fireEvent.click(screen.getByLabelText('Refacturar los mismos cargos'));
  pulsar('Anular factura');
  await screen.findByText(/nota crédito NC-1/);
  expect(enviadas(llamadas)[0].body.refacturar).toEqual({ adquiriente: { tipo: 'TUTOR' } });
});

it('Venta de mostrador: cargos descartados, sin refacturar y con el aviso del inventario', async () => {
  const llamadas = entrar({
    [detalle]: ok({ ...factura, origen: 'VENTA_MOSTRADOR' }),
    [anular]: { status: 201, body: { notaCreditoId: 'n1', numero: 'NC-1' } },
  });
  await screen.findByText(/Los productos no vuelven solos al inventario/);
  expect(screen.getByLabelText(/Liberar los cargos/)).not.toBeChecked();
  expect(screen.getByLabelText(/Liberar los cargos/)).toBeDisabled();
  expect(screen.queryByLabelText('Refacturar los mismos cargos')).toBeNull();
  cambiar('Observación', observacion);
  pulsar('Anular factura');
  await screen.findByText(/nota crédito NC-1/);
  expect(enviadas(llamadas)[0].body).toMatchObject({ liberarCargos: false });
  expect(enviadas(llamadas)[0].body).not.toHaveProperty('refacturar');
});

it('Con pagos vigentes avisa y no deja anular; el aviso del servidor se muestra tal cual', async () => {
  entrar({
    [detalle]: ok({ ...factura, pagos: [{ pagoId: 'p1', tipo: 'PAGO', devuelto: false }] }),
  });
  expect(
    await screen.findByText(
      'La factura tiene pagos vigentes; regístrelos como devueltos antes de anularla.',
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Anular factura' })).toBeDisabled();
  expect(screen.getByRole('link', { name: 'Ir a los pagos' })).toHaveAttribute(
    'href',
    '/caja/facturas/f1/pago',
  );
});

it('Un pago ya devuelto no impide anular', async () => {
  entrar({
    [detalle]: ok({
      ...factura,
      pagos: [
        { pagoId: 'p1', tipo: 'PAGO', devuelto: true },
        { pagoId: 'p2', tipo: 'DEVOLUCION', devuelto: false },
      ],
    }),
  });
  await screen.findByLabelText(/^Observación/);
  cambiar('Observación', observacion);
  expect(screen.getByRole('button', { name: 'Anular factura' })).toBeEnabled();
});

it('Muestra el error del servidor y los de campo del adquiriente nuevo, y deja reintentar', async () => {
  let intento = 0;
  const llamadas = entrar({
    [anular]: () => {
      intento++;
      return intento === 1
        ? error(400, 'DATOS_INVALIDOS', 'Hay datos inválidos.', [
            { campo: 'refacturar.adquiriente.email', problema: 'Ingrese un correo válido.' },
          ])
        : { status: 201, body: { notaCreditoId: 'n1', numero: 'NC-1' } };
    },
  });
  await screen.findByLabelText(/^Observación/);
  cambiar('Observación', observacion);
  fireEvent.click(screen.getByLabelText('Refacturar los mismos cargos'));
  fireEvent.click(screen.getByLabelText('Otro'));
  cambiar('Número de documento', '900123456');
  cambiar('Nombre o razón social', 'Amiga SAS');
  cambiar('Correo', 'mal');
  pulsar('Anular factura');
  expect(await screen.findByText('Ingrese un correo válido.')).toBeInTheDocument();
  expect(screen.getByText('Hay datos inválidos.')).toBeInTheDocument();
  cambiar('Correo', 'compras@amiga.example');
  pulsar('Anular factura');
  await screen.findByText(/nota crédito NC-1/);
  expect(enviadas(llamadas)).toHaveLength(2);
});

it('Ante VERSION_EN_CONFLICTO vuelve a leer la factura y avisa', async () => {
  let lecturas = 0;
  entrar({
    [detalle]: () => ok({ ...factura, version: ++lecturas }),
    [anular]: error(409, 'VERSION_EN_CONFLICTO', 'La factura cambió; vuelva a cargarla.'),
  });
  await screen.findByLabelText(/^Observación/);
  cambiar('Observación', observacion);
  pulsar('Anular factura');
  expect(await screen.findByText('La factura cambió; vuelva a cargarla.')).toBeInTheDocument();
  await waitFor(() => expect(lecturas).toBe(2));
  expect(await screen.findByRole('button', { name: 'Anular factura' })).toBeInTheDocument();
});

it('Una factura ya anulada muestra su nota crédito y no ofrece el formulario', async () => {
  entrar({
    [detalle]: ok({
      ...factura,
      estado: 'ANULADA',
      saldo: '0.00',
      notaCredito: { notaCreditoId: 'n1', numero: 'NC-1', facturaReemplazoId: null },
    }),
  });
  expect(await screen.findByText('La factura está anulada.')).toBeInTheDocument();
  expect(screen.getByText('Nota crédito NC-1.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Anular factura' })).toBeNull();
});

async function listarAnulada() {
  const anulada = {
    ...factura,
    estado: 'ANULADA',
    saldo: '0.00',
    notaCredito: { notaCreditoId: 'n1', numero: 'NC-1', facturaReemplazoId: null },
  };
  entrar(
    {
      'GET /api/cuentas': pagina([]),
      'GET /api/facturas': pagina([
        {
          ...anulada,
          adquirienteNombre: anulada.adquiriente.nombre,
          adquirienteNumeroDocumento: anulada.adquiriente.numeroDocumento,
        },
      ]),
      [detalle]: ok(anulada),
    },
    'ADMIN_CLINICA',
    '/caja/cuentas',
  );
  fireEvent.click(await screen.findByRole('tab', { name: 'Facturas emitidas' }));
  return within(await screen.findByRole('row', { name: /FE-1/ }));
}

it('La lista muestra el indicador Anulada aunque el pago siga pendiente', async () => {
  const fila = await listarAnulada();
  expect(fila.getByText('Anulada', { selector: 'span' })).toBeInTheDocument();
  expect(fila.queryByText('Pendiente')).toBeNull();
});

it('La hoja muestra Estado: Anulada y la nota crédito sin el estado de pago', async () => {
  const fila = await listarAnulada();
  fireEvent.click(fila.getByRole('button', { name: 'Abrir la factura FE-1' }));
  const hoja = within(await screen.findByRole('article', { name: 'Factura FE-1' }));
  expect(hoja.getByText('Estado: Anulada')).toBeInTheDocument();
  expect(hoja.queryByText(/^Estado de pago:/)).toBeNull();
  expect(hoja.getByText(/Nota crédito NC-1/)).toBeInTheDocument();
});

it('Falla al cargar: muestra el error y reintenta', async () => {
  let intento = 0;
  entrar({
    [detalle]: () =>
      ++intento === 1 ? error(404, 'FACTURA_NO_ENCONTRADA', 'La factura no existe.') : ok(factura),
  });
  expect(await screen.findByText('La factura no existe.')).toBeInTheDocument();
  pulsar('Reintentar');
  await screen.findByRole('heading', { name: 'Anular la factura FE-1' });
});

it('Solo el administrador entra a la ruta', async () => {
  entrar({}, 'CAJERO');
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Anular factura' })).toBeNull());
  expect(screen.queryByLabelText(/^Observación/)).toBeNull();
});
