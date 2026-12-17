// Feature M3-010
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const ruta = '/caja/cuentas';
const sede = {
  sedeId: 's-1',
  nombre: 'Centro',
  ciudad: 'Bogotá',
  direccion: 'Calle 1',
  telefono: null,
  activa: true,
};
const cajero = () => sesionDePrueba({ roles: ['CAJERO'], sedes: ['s-1'] });
const admin = () => sesionDePrueba({ roles: ['ADMIN_CLINICA'], sedes: ['s-1'] });

const cuentaResumen = {
  tutorId: 't-1',
  tutorNombre: 'Ana Gómez',
  tutorDocumento: 'CC 0010823',
  cargosPendientes: 3,
  totalEstimado: '89400.00',
  hospitalizacionEnCurso: true,
};
const cargo = (cargoId: string, descripcion: string, extra: object = {}) => ({
  cargoId,
  tipo: 'SERVICIO',
  descripcion,
  cantidad: '1.00',
  precioUnitario: '60000.00',
  recargoTipo: null,
  recargoValor: null,
  categoriaImpuesto: 'GENERAL',
  porcentajeImpuesto: '19.00',
  baseEstimada: '60000.00',
  impuestoEstimado: '11400.00',
  totalEstimado: '71400.00',
  fechaServicio: '2026-12-01T20:30:00Z',
  ...extra,
});
const detalleCuenta = {
  tutor: { tutorId: 't-1', nombre: 'Ana Gómez', tipoDocumento: 'CC', numeroDocumento: '0010823' },
  grupos: [
    {
      mascota: { mascotaId: 'm-1', nombre: 'Luna' },
      origen: 'ATENCION',
      origenId: 'a-1',
      hospitalizacionId: null,
      liquidada: true,
      cargos: [
        cargo('c-1', 'Consulta general'),
        cargo('c-2', 'Antipulgas', {
          tipo: 'PRODUCTO',
          precioUnitario: '18000.00',
          categoriaImpuesto: 'EXCLUIDO',
          porcentajeImpuesto: '0.00',
          baseEstimada: '18000.00',
          impuestoEstimado: '0.00',
          totalEstimado: '18000.00',
        }),
      ],
    },
    {
      mascota: { mascotaId: 'm-2', nombre: 'Max' },
      origen: 'HOSPITALIZACION',
      origenId: null,
      hospitalizacionId: 'h-1',
      liquidada: false,
      cargos: [cargo('c-3', 'Día de hospitalización')],
    },
  ],
  totales: {
    subtotal: '138000.00',
    totalRecargos: '0.00',
    totalImpuestos: '22800.00',
    total: '160800.00',
  },
};
const factura = {
  facturaId: 'f-1',
  numero: 'FE-1',
  sedeId: 's-1',
  emitidaEn: '2027-01-01T04:30:00Z',
  emisor: {
    razonSocial: 'Patitas SAS',
    nit: '800197268',
    digitoVerificacion: '4',
    direccion: 'Calle 1 # 2-30',
    ciudad: 'Bogotá',
    telefono: '6015550100',
    email: 'facturacion@patitas.example',
  },
  adquiriente: {
    tipo: 'TUTOR',
    tutorId: 't-1',
    nombre: 'Ana Gómez',
    tipoDocumento: 'CC',
    numeroDocumento: '0010823',
    email: 'ana@example.test',
    direccion: 'Calle 20 # 10-40',
    ciudad: 'Bogotá',
  },
  lineas: [
    {
      cargoId: 'c-1',
      descripcion: 'Consulta general',
      cantidad: '1.00',
      precioUnitario: '60000.00',
      recargoTipo: 'NOCTURNO',
      recargoPorcentaje: '30.00',
      recargoValor: '18000.00',
      baseGravable: '78000.00',
      categoriaImpuesto: 'GENERAL',
      porcentajeImpuesto: '19.00',
      valorImpuesto: '14820.00',
      totalLinea: '92820.00',
    },
    {
      cargoId: 'c-2',
      descripcion: 'Antipulgas',
      cantidad: '1.00',
      precioUnitario: '18000.00',
      recargoTipo: null,
      recargoPorcentaje: null,
      recargoValor: null,
      baseGravable: '18000.00',
      categoriaImpuesto: 'EXCLUIDO',
      porcentajeImpuesto: '0.00',
      valorImpuesto: '0.00',
      totalLinea: '18000.00',
    },
  ],
  subtotal: '78000.00',
  totalRecargos: '18000.00',
  totalImpuestos: '14820.00',
  total: '110820.00',
  estado: 'EMITIDA',
  estadoPago: 'PENDIENTE',
  saldo: '110820.00',
  cufe: null,
  estadoDian: 'NO_APLICA',
  pagos: [],
  version: 1,
};
const emitida = {
  facturaId: 'f-1',
  numero: 'FE-1',
  subtotal: '78000.00',
  totalRecargos: '0.00',
  totalImpuestos: '11400.00',
  total: '89400.00',
  saldo: '89400.00',
  estadoDian: 'NO_APLICA',
};
const resumenFactura = {
  facturaId: 'f-1',
  numero: 'FE-1',
  emitidaEn: '2027-01-01T04:30:00Z',
  adquirienteNombre: 'Ana Gómez',
  adquirienteNumeroDocumento: '0010823',
  total: '110820.00',
  saldo: '110820.00',
  estado: 'EMITIDA',
  estadoPago: 'PENDIENTE',
  estadoDian: 'NO_APLICA',
};
const pagina = (items: unknown[], total = items.length) => ({
  status: 200,
  body: { items, pagina: 1, tamanoPagina: 20, total },
});
const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [sede] } },
  'GET /api/cuentas': pagina([cuentaResumen]),
  'GET /api/cuentas/t-1': { status: 200, body: detalleCuenta },
  'GET /api/facturas': pagina([resumenFactura]),
  'GET /api/facturas/f-1': { status: 200, body: factura },
};

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

async function abrirCuenta() {
  fireEvent.click(await screen.findByRole('button', { name: 'Abrir la cuenta de Ana Gómez' }));
  await screen.findByText('Cuenta de Ana Gómez');
}

it('Lista las cuentas con total estimado, busca por texto y pide la sede activa', async () => {
  const llamadas = instalarFetch(base);
  renderizarApp(ruta, cajero());
  expect(await screen.findByText('Ana Gómez')).toBeInTheDocument();
  expect(screen.getByText('CC 0010823')).toBeInTheDocument();
  expect(screen.getByText('$ 89.400,00')).toBeInTheDocument();
  expect(screen.getByText('Hospitalización en curso')).toBeInTheDocument();
  expect(screen.getByText('Página 1 de 1 · 1 registro')).toBeInTheDocument();
  expect(llamadas.find((p) => p.path === '/api/cuentas')?.headers['X-Sede-Id']).toBe('s-1');

  fireEvent.change(screen.getByLabelText('Buscar tutor'), { target: { value: ' Gómez ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
  await waitFor(() =>
    expect(
      llamadas
        .filter((p) => p.path === '/api/cuentas')
        .at(-1)
        ?.query.get('q'),
    ).toBe('Gómez'),
  );
});

it('Sin cuentas muestra el estado vacío y con error permite reintentar', async () => {
  let falla = true;
  instalarFetch({
    ...base,
    'GET /api/cuentas': () =>
      falla
        ? error(409, 'CONFIGURACION_FISCAL_INCOMPLETA', 'Falta configurar la facturación.')
        : pagina([]),
  });
  renderizarApp(ruta, cajero());
  expect(await screen.findByText('Falta configurar la facturación.')).toBeInTheDocument();
  falla = false;
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('No hay cuentas por facturar')).toBeInTheDocument();
});

it('Cuenta abierta: grupos por mascota, casillas y la hospitalización sin casilla con su aviso', async () => {
  instalarFetch(base);
  renderizarApp(ruta, cajero());
  await abrirCuenta();
  expect(screen.getByText('Luna · Atención')).toBeInTheDocument();
  expect(screen.getByText('Max · Hospitalización')).toBeInTheDocument();
  expect(screen.getByLabelText('Seleccionar Consulta general')).not.toBeChecked();
  expect(screen.getByLabelText('Seleccionar Antipulgas')).toBeInTheDocument();
  expect(screen.queryByLabelText('Seleccionar Día de hospitalización')).not.toBeInTheDocument();
  expect(
    screen.getByText(
      'Hay cargos de una hospitalización sin alta; se facturan cuando llegue el alta.',
    ),
  ).toBeInTheDocument();
  expect(screen.getByText('$ 160.800,00')).toBeInTheDocument();
  const emitir = screen.getByRole('button', { name: 'Emitir factura' });
  expect(emitir).toBeDisabled();
  expect(screen.getByText('Elija al menos un cargo.')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Seleccionar Consulta general'));
  expect(emitir).toBeEnabled();
  expect(screen.getByText('1 cargo elegido')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Seleccionar Antipulgas'));
  expect(screen.getByText('2 cargos elegidos')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Seleccionar Consulta general'));
  expect(screen.getByText('1 cargo elegido')).toBeInTheDocument();
});

it('Emite para el tutor por defecto: manda los cargos elegidos con la sede y muestra la factura', async () => {
  const llamadas = instalarFetch({
    ...base,
    'POST /api/facturas': { status: 201, body: emitida },
  });
  renderizarApp(ruta, cajero());
  await abrirCuenta();
  fireEvent.click(screen.getByLabelText('Seleccionar Antipulgas'));
  fireEvent.click(screen.getByLabelText('Seleccionar Consulta general'));
  fireEvent.click(screen.getByRole('button', { name: 'Emitir factura' }));
  expect(await screen.findByText('Factura FE-1 emitida.')).toBeInTheDocument();
  const envio = llamadas.find((p) => p.method === 'POST');
  expect(envio?.body).toEqual({
    tutorId: 't-1',
    cargoIds: ['c-1', 'c-2'],
    adquiriente: { tipo: 'TUTOR' },
  });
  expect(envio?.headers['X-Sede-Id']).toBe('s-1');
  expect(await screen.findByLabelText('Factura FE-1')).toBeInTheDocument();
  expect(screen.getByText('Patitas SAS')).toBeInTheDocument();
});

it('Emite como consumidor final sin pedir más datos', async () => {
  const llamadas = instalarFetch({
    ...base,
    'POST /api/facturas': { status: 201, body: emitida },
  });
  renderizarApp(ruta, cajero());
  await abrirCuenta();
  fireEvent.click(screen.getByLabelText('Seleccionar Consulta general'));
  fireEvent.click(screen.getByLabelText('Consumidor final'));
  expect(screen.queryByLabelText(/^Número de documento/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Emitir factura' }));
  await screen.findByText('Factura FE-1 emitida.');
  expect(llamadas.find((p) => p.method === 'POST')?.body.adquiriente).toEqual({
    tipo: 'CONSUMIDOR_FINAL',
  });
});

it('Emite a otro adquiriente con sus datos y muestra el error de un campo inválido', async () => {
  let intento = 0;
  const llamadas = instalarFetch({
    ...base,
    'POST /api/facturas': () =>
      ++intento === 1
        ? error(400, 'DATOS_INVALIDOS', 'Hay datos inválidos.', [
            { campo: 'adquiriente.email', problema: 'Ingrese un correo válido.' },
          ])
        : { status: 201, body: emitida },
  });
  renderizarApp(ruta, cajero());
  await abrirCuenta();
  fireEvent.click(screen.getByLabelText('Seleccionar Consulta general'));
  fireEvent.click(screen.getByLabelText('Otro'));
  fireEvent.change(screen.getByLabelText(/^Tipo de documento/), { target: { value: 'NIT' } });
  fireEvent.change(screen.getByLabelText(/^Número de documento/), {
    target: { value: ' 900123 ' },
  });
  fireEvent.change(screen.getByLabelText(/^Nombre o razón social/), {
    target: { value: 'Empresa SAS' },
  });
  fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'mal' } });
  fireEvent.click(screen.getByRole('button', { name: 'Emitir factura' }));
  expect(await screen.findByText('Ingrese un correo válido.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'hola@empresa.test' } });
  fireEvent.click(screen.getByRole('button', { name: 'Emitir factura' }));
  await screen.findByText('Factura FE-1 emitida.');
  expect(llamadas.filter((p) => p.method === 'POST').at(-1)?.body.adquiriente).toEqual({
    tipo: 'OTRO',
    tipoDocumento: 'NIT',
    numeroDocumento: '900123',
    nombre: 'Empresa SAS',
    email: 'hola@empresa.test',
  });
});

it('CARGO_NO_PENDIENTE: muestra el mensaje, recarga la cuenta y limpia la selección', async () => {
  let lecturas = 0;
  instalarFetch({
    ...base,
    'GET /api/cuentas/t-1': () => {
      lecturas++;
      return {
        status: 200,
        body:
          lecturas === 1
            ? detalleCuenta
            : {
                ...detalleCuenta,
                grupos: [{ ...detalleCuenta.grupos[0], cargos: [cargo('c-2', 'Antipulgas')] }],
              },
      };
    },
    'POST /api/facturas': error(409, 'CARGO_NO_PENDIENTE', 'El cargo ya se facturó o se descartó.'),
  });
  renderizarApp(ruta, cajero());
  await abrirCuenta();
  fireEvent.click(screen.getByLabelText('Seleccionar Consulta general'));
  fireEvent.click(screen.getByRole('button', { name: 'Emitir factura' }));
  expect(await screen.findByText('El cargo ya se facturó o se descartó.')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByLabelText('Seleccionar Consulta general')).toBeNull());
  expect(lecturas).toBe(2);
  expect(await screen.findByLabelText('Seleccionar Antipulgas')).not.toBeChecked();
  expect(screen.getByText('Elija al menos un cargo.')).toBeInTheDocument();
});

it('Descartar solo lo ve el administrador', async () => {
  instalarFetch(base);
  const { unmount } = renderizarApp(ruta, cajero());
  await abrirCuenta();
  expect(screen.queryByRole('button', { name: /^Descartar/ })).not.toBeInTheDocument();
  unmount();
  sessionStorage.clear();
  renderizarApp(ruta, admin());
  await abrirCuenta();
  expect(screen.getByRole('button', { name: 'Descartar Consulta general' })).toBeInTheDocument();
});

it('Descartar pide el motivo (mínimo 10 caracteres), lo envía y recarga la cuenta', async () => {
  let lecturas = 0;
  const llamadas = instalarFetch({
    ...base,
    'GET /api/cuentas/t-1': () => {
      lecturas++;
      return { status: 200, body: detalleCuenta };
    },
    'POST /api/cargos/c-1/descarte': {
      status: 200,
      body: { cargoId: 'c-1', estado: 'DESCARTADO', motivoDescarte: 'Cortesía de la clínica' },
    },
  });
  renderizarApp(ruta, admin());
  await abrirCuenta();
  fireEvent.click(screen.getByRole('button', { name: 'Descartar Consulta general' }));
  const dialogo = await screen.findByRole('dialog');
  const confirmar = within(dialogo).getByRole('button', { name: 'Confirmar descarte' });
  const motivo = within(dialogo).getByLabelText(/^Motivo/);
  await userEvent.type(motivo, 'corto');
  expect(confirmar).toBeDisabled();
  await userEvent.clear(motivo);
  await userEvent.type(motivo, '  Cortesía de la clínica  ');
  expect(confirmar).toBeEnabled();
  fireEvent.click(confirmar);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(llamadas.find((p) => p.method === 'POST')?.body).toEqual({
    motivo: 'Cortesía de la clínica',
  });
  await waitFor(() => expect(lecturas).toBe(2));
});

it('Facturas emitidas: filtra, abre una y la vista de impresión muestra emisor, adquiriente, líneas y totales', async () => {
  const imprimir = vi.spyOn(window, 'print').mockImplementation(() => undefined);
  const llamadas = instalarFetch(base);
  renderizarApp(ruta, cajero());
  fireEvent.click(await screen.findByRole('tab', { name: 'Facturas emitidas' }));
  expect(await screen.findByText('FE-1')).toBeInTheDocument();
  const lista = within(screen.getByRole('table', { name: 'Facturas emitidas' }));
  expect(lista.getByRole('cell', { name: 'Emitida' })).toBeInTheDocument();
  expect(lista.getByRole('cell', { name: 'Pendiente' })).toBeInTheDocument();
  expect(screen.getByText('31 dic 2026 · 23:30')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Número o adquiriente'), { target: { value: 'fe-1' } });
  fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-12-01' } });
  fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-12-31' } });
  fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'EMITIDA' } });
  fireEvent.change(screen.getByLabelText('Estado de pago'), { target: { value: 'PENDIENTE' } });
  fireEvent.click(screen.getByRole('button', { name: 'Buscar facturas' }));
  await waitFor(() => {
    const consulta = llamadas.filter((p) => p.path === '/api/facturas').at(-1)?.query;
    expect(Object.fromEntries(consulta ?? [])).toEqual({
      q: 'fe-1',
      desde: '2026-12-01',
      hasta: '2026-12-31',
      estado: 'EMITIDA',
      estadoPago: 'PENDIENTE',
      pagina: '1',
    });
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Abrir la factura FE-1' }));
  const hoja = await screen.findByLabelText('Factura FE-1');
  expect(within(hoja).getByText('Patitas SAS')).toBeInTheDocument();
  expect(within(hoja).getByText('NIT 800197268-4')).toBeInTheDocument();
  expect(within(hoja).getByText('Ana Gómez')).toBeInTheDocument();
  expect(within(hoja).getByText('CC 0010823')).toBeInTheDocument();
  expect(within(hoja).getByText('$ 18.000,00 (nocturno)')).toBeInTheDocument();
  expect(within(hoja).getByText('$ 14.820,00 (19 %)')).toBeInTheDocument();
  expect(within(hoja).getByText('Pendiente de pago', { exact: false })).toBeInTheDocument();
  expect(within(hoja).getAllByText('$ 110.820,00')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }));
  expect(imprimir).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
  expect(await screen.findByRole('button', { name: 'Abrir la factura FE-1' })).toBeInTheDocument();
});

it('Un veterinario no ve la pantalla ni la ruta', async () => {
  instalarFetch(base);
  renderizarApp(ruta, sesionDePrueba({ roles: ['VETERINARIO'] }));
  expect(await screen.findByText('Sin pantallas en Facturación')).toBeInTheDocument();
  expect(screen.queryByText('Cuentas por facturar')).not.toBeInTheDocument();
});

it('El cajero y el administrador ven la entrada en el menú', async () => {
  instalarFetch(base);
  renderizarApp('/', cajero());
  expect(await screen.findByRole('link', { name: 'Cuentas por facturar' })).toHaveAttribute(
    'href',
    ruta,
  );
});

it('Cambiar de sede cierra la cuenta y recarga la lista con la nueva sede', async () => {
  const llamadas = instalarFetch({
    ...base,
    'GET /api/sedes': {
      status: 200,
      body: { items: [sede, { ...sede, sedeId: 's-2', nombre: 'Norte' }] },
    },
  });
  renderizarApp(ruta, sesionDePrueba({ roles: ['CAJERO'], sedes: ['s-1', 's-2'] }));
  await abrirCuenta();
  fireEvent.change(screen.getByRole('combobox', { name: /Sede activa/ }), {
    target: { value: 's-2' },
  });
  await screen.findByRole('button', { name: 'Abrir la cuenta de Ana Gómez' });
  expect(screen.queryByText('Cuenta de Ana Gómez')).toBeNull();
  expect(
    llamadas.filter((p) => p.path === '/api/cuentas').map((p) => p.headers['X-Sede-Id']),
  ).toEqual(['s-1', 's-2']);
});

it('Sin sede no consulta cuentas', async () => {
  const llamadas = instalarFetch({
    ...base,
    'GET /api/sedes': { status: 200, body: { items: [] } },
  });
  renderizarApp(ruta, cajero());
  await screen.findByText('Patitas');
  expect(screen.getByText('Seleccione una sede para consultar las cuentas.')).toBeInTheDocument();
  expect(llamadas.some((p) => p.path.startsWith('/api/cuentas'))).toBe(false);
});

it('Muestra el CUFE y el estado DIAN de una factura electrónica', async () => {
  instalarFetch({
    ...base,
    'GET /api/facturas/f-1': {
      status: 200,
      body: { ...factura, cufe: 'abc123', estadoDian: 'ACEPTADA' },
    },
  });
  renderizarApp(ruta, cajero());
  fireEvent.click(await screen.findByRole('tab', { name: 'Facturas emitidas' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Abrir la factura FE-1' }));
  expect(await screen.findByText('CUFE: abc123')).toBeInTheDocument();
  expect(screen.getByText('Estado DIAN: Aceptada')).toBeInTheDocument();
});

it('El descarte de un cargo que ya no está pendiente conserva el mensaje tras recargar', async () => {
  const llamadas = instalarFetch({
    ...base,
    'POST /api/cargos/c-1/descarte': error(
      409,
      'CARGO_NO_PENDIENTE',
      'El cargo ya se facturó o se descartó.',
    ),
  });
  renderizarApp(ruta, admin());
  await abrirCuenta();
  fireEvent.click(screen.getByRole('button', { name: 'Descartar Consulta general' }));
  const dialogo = within(await screen.findByRole('dialog'));
  fireEvent.change(dialogo.getByLabelText(/^Motivo/), {
    target: { value: 'Cortesía de la clínica' },
  });
  fireEvent.click(dialogo.getByRole('button', { name: 'Confirmar descarte' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await screen.findByText('Cuenta de Ana Gómez');
  expect(llamadas.filter((p) => p.path === '/api/cuentas/t-1')).toHaveLength(2);
  expect(screen.getByText('El cargo ya se facturó o se descartó.')).toBeInTheDocument();
});

// Feature M3-014
async function abrirFacturaComo(sesion: ReturnType<typeof admin>, detalle: object) {
  instalarFetch({ ...base, 'GET /api/facturas/f-1': { status: 200, body: detalle } });
  renderizarApp(ruta, sesion);
  fireEvent.click(await screen.findByRole('tab', { name: 'Facturas emitidas' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Abrir la factura FE-1' }));
  return screen.findByLabelText('Factura FE-1');
}

it('M3-014: solo el administrador ve «Anular», y solo con la factura emitida', async () => {
  await abrirFacturaComo(admin(), factura);
  expect(screen.getByRole('link', { name: 'Anular' })).toHaveAttribute(
    'href',
    '/caja/facturas/f-1/anular',
  );
});

it('M3-014: el cajero no ve «Anular»', async () => {
  await abrirFacturaComo(cajero(), factura);
  expect(screen.queryByRole('link', { name: 'Anular' })).toBeNull();
});

it('M3-014: una factura anulada muestra su nota crédito, sin botón, y la nueva a la que reemplaza', async () => {
  const hoja = await abrirFacturaComo(admin(), {
    ...factura,
    estado: 'ANULADA',
    saldo: '0.00',
    notaCredito: { notaCreditoId: 'n-1', numero: 'NC-1', facturaReemplazoId: 'f-2' },
    reemplazaA: { facturaId: 'f-0', numero: 'FE-0' },
  });
  expect(within(hoja).getByText(/Nota crédito NC-1/)).toBeInTheDocument();
  expect(within(hoja).getByText('Reemplaza la factura anulada FE-0')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Anular' })).toBeNull();
});
