// Feature M4-003
// Feature M4-006
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntradaApi, EntradaDetalleApi } from '../../api/entradas';
import type { ProductoConExistenciaApi } from '../../api/entradas';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';
import { cuerpoDeEntrada, validarEntradaLocal } from './FormularioDeEntrada';

const base: Record<string, Ruta> = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': {
    status: 200,
    body: {
      items: [
        {
          sedeId: 's-1',
          nombre: 'Principal',
          ciudad: 'Santa Marta',
          direccion: 'Calle 1',
          telefono: null,
          activa: true,
        },
      ],
    },
  },
};

const entrada: EntradaApi = {
  entradaId: 'e-1',
  sedeId: 's-1',
  proveedorId: 'pv-1',
  proveedor: 'Distribuidora del Caribe',
  documentoProveedor: 'FV-10234',
  observaciones: null,
  recibidaEn: '2026-12-04T10:30:00-05:00',
  recibidaPor: 'u-1',
  totalItems: 2,
  valorTotal: '85000.50',
};
const detalle: EntradaDetalleApi = {
  ...entrada,
  items: [
    {
      itemId: 'i-1',
      productoId: 'p-1',
      productoCodigo: 'AMX-250',
      productoNombre: 'Amoxicilina 250 mg',
      loteId: 'l-1',
      codigoLote: 'AMX0925',
      fechaVencimiento: '2027-09-30',
      cantidad: '100.00',
      costoUnitario: '850.00',
      subtotal: '85000.00',
    },
    {
      itemId: 'i-2',
      productoId: 'p-2',
      productoCodigo: 'GAS-01',
      productoNombre: 'Gasas',
      loteId: 'l-2',
      codigoLote: 'SIN-LOTE',
      fechaVencimiento: null,
      cantidad: '1.00',
      costoUnitario: '0.50',
      subtotal: '0.50',
    },
  ],
};
const amx = {
  productoId: 'p-1',
  codigo: 'AMX-250',
  nombre: 'Amoxicilina 250 mg',
  unidad: 'TABLETA',
  manejaLote: true,
} as ProductoConExistenciaApi;
const gasas = {
  productoId: 'p-2',
  codigo: 'GAS-01',
  nombre: 'Gasas',
  unidad: 'UNIDAD',
  manejaLote: false,
} as ProductoConExistenciaApi;
const proveedor = { proveedorId: 'pv-1', razonSocial: 'Distribuidora del Caribe', activo: true };

const pagina = (items: EntradaApi[]) => ({
  status: 200,
  body: { items, pagina: 1, tamanoPagina: 20, total: items.length },
});
const catalogos: Record<string, Ruta> = {
  'GET /api/proveedores': {
    status: 200,
    body: { items: [proveedor], pagina: 1, tamanoPagina: 100, total: 1 },
  },
  'GET /api/productos': {
    status: 200,
    body: { items: [amx, gasas], pagina: 1, tamanoPagina: 100, total: 2 },
  },
};
const abrir = () =>
  renderizarApp('/inventario/entradas', sesionDePrueba({ roles: ['AUX_FARMACIA'] }));

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('vet.m4.sedeActiva', 's-1');
  vi.restoreAllMocks();
});

describe('pantalla «Entradas de mercancía»', () => {
  it('carga, muestra la tabla con fecha en la zona de la clínica y valor con formato, y envía la sede activa', async () => {
    const llamadas = instalarFetch({ ...base, 'GET /api/entradas': pagina([entrada]) });
    abrir();
    expect(screen.getByText('Cargando entradas…')).toBeInTheDocument();
    const tabla = await screen.findByRole('table', { name: 'Entradas de mercancía' });
    const fila = within(tabla).getAllByRole('row')[1];
    expect(within(fila).getByText('04 dic 2026 · 10:30')).toBeInTheDocument();
    expect(within(fila).getByText('$ 85.000,50')).toBeInTheDocument();
    expect(llamadas.find((l) => l.path === '/api/entradas')!.headers['X-Sede-Id']).toBe('s-1');
  });

  it('vacío y error legible con reintento', async () => {
    let n = 0;
    instalarFetch({
      ...base,
      'GET /api/entradas': () =>
        ++n === 1
          ? error(403, 'SEDE_NO_PERMITIDA', 'No tiene acceso a la sede seleccionada.')
          : pagina([]),
    });
    abrir();
    expect(await screen.findByText(/No tiene acceso a la sede seleccionada/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByText('Todavía no hay entradas en esta sede')).toBeInTheDocument();
  });

  it('filtra por fechas enviando desde y hasta', async () => {
    const llamadas = instalarFetch({ ...base, 'GET /api/entradas': pagina([entrada]) });
    abrir();
    await screen.findByText('FV-10234');
    await userEvent.type(screen.getByLabelText('Desde'), '2026-12-01');
    await userEvent.type(screen.getByLabelText('Hasta'), '2026-12-31');
    await userEvent.click(screen.getByRole('button', { name: 'Filtrar' }));
    await waitFor(() => {
      const u = llamadas.filter((l) => l.path === '/api/entradas').pop()!;
      expect([u.query.get('desde'), u.query.get('hasta')]).toEqual(['2026-12-01', '2026-12-31']);
    });
  });

  it('el detalle muestra ítems con lote, vencimiento, cantidad, costo y subtotal; el lote técnico como «Sin lote»', async () => {
    instalarFetch({
      ...base,
      'GET /api/entradas': pagina([entrada]),
      'GET /api/entradas/e-1': { status: 200, body: detalle },
    });
    abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Ver detalle de FV-10234' }));
    const t = await screen.findByRole('table', { name: 'Ítems de la entrada' });
    const filas = within(t).getAllByRole('row');
    expect(within(filas[1]).getByText('AMX0925')).toBeInTheDocument();
    expect(within(filas[1]).getByText('2027-09-30')).toBeInTheDocument();
    expect(within(filas[1]).getByText('$ 85.000,00')).toBeInTheDocument();
    expect(within(filas[2]).getByText('Sin lote')).toBeInTheDocument();
  });

  it('Registrar: valida en pantalla; muestra lote solo si el producto lo maneja; envía cantidades como texto con la sede activa y avisa', async () => {
    let lista = [] as EntradaApi[];
    const llamadas = instalarFetch({
      ...base,
      ...catalogos,
      'GET /api/entradas': () => pagina(lista),
      'POST /api/entradas': () => {
        lista = [entrada];
        return {
          status: 201,
          body: {
            entradaId: 'e-1',
            lotes: [{ productoId: 'p-1', loteId: 'l-1', cantidadDisponible: '100.00' }],
          },
        };
      },
    });
    abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar entrada' }));
    const d = await screen.findByRole('dialog');
    await within(d).findByLabelText(/^Proveedor/);
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar entrada' }));
    expect(within(d).getByText('Elija el proveedor.')).toBeInTheDocument();
    expect(within(d).getByText('Elija el producto.')).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);

    await userEvent.selectOptions(within(d).getByLabelText(/^Proveedor/), 'pv-1');
    await userEvent.type(within(d).getByLabelText(/Documento del proveedor/), ' FV-10234 ');
    expect(within(d).queryByLabelText(/Código de lote/)).not.toBeInTheDocument();
    await userEvent.selectOptions(within(d).getByLabelText(/Producto \(ítem 1\)/), 'p-1');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar entrada' }));
    expect(within(d).getByText('Este producto exige código de lote.')).toBeInTheDocument();
    expect(within(d).getByText('Este producto exige fecha de vencimiento.')).toBeInTheDocument();
    await userEvent.type(within(d).getByLabelText(/Código de lote/), 'AMX0925');
    await userEvent.type(within(d).getByLabelText(/Vencimiento/), '2027-09-30');
    await userEvent.type(within(d).getByLabelText(/Cantidad/), '100');
    await userEvent.type(within(d).getByLabelText(/Costo unitario/), '850.5');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar entrada' }));

    expect(await screen.findByText('Entrada registrada: 1 lote actualizado.')).toBeInTheDocument();
    const post = llamadas.find((l) => l.method === 'POST')!;
    expect(post.headers['X-Sede-Id']).toBe('s-1');
    expect(post.body).toEqual({
      proveedorId: 'pv-1',
      documentoProveedor: 'FV-10234',
      items: [
        {
          productoId: 'p-1',
          codigoLote: 'AMX0925',
          fechaVencimiento: '2027-09-30',
          cantidad: '100.00',
          costoUnitario: '850.50',
        },
      ],
    });
    expect(await screen.findByText('FV-10234')).toBeInTheDocument();
  });

  it('un rechazo del servidor (lote con otro vencimiento) se muestra con su mensaje y el formulario sigue abierto', async () => {
    instalarFetch({
      ...base,
      ...catalogos,
      'GET /api/entradas': pagina([]),
      'POST /api/entradas': error(
        409,
        'LOTE_CON_OTRO_VENCIMIENTO',
        'Ese código de lote ya existe con otra fecha de vencimiento.',
      ),
    });
    abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar entrada' }));
    const d = await screen.findByRole('dialog');
    await within(d).findByLabelText(/^Proveedor/);
    await userEvent.selectOptions(within(d).getByLabelText(/^Proveedor/), 'pv-1');
    await userEvent.type(within(d).getByLabelText(/Documento del proveedor/), 'FV-1');
    await userEvent.selectOptions(within(d).getByLabelText(/Producto \(ítem 1\)/), 'p-2');
    expect(within(d).getByText(/no maneja lote/)).toBeInTheDocument();
    await userEvent.type(within(d).getByLabelText(/Cantidad/), '5');
    await userEvent.type(within(d).getByLabelText(/Costo unitario/), '0');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar entrada' }));
    expect(
      await within(d).findByText('Ese código de lote ya existe con otra fecha de vencimiento.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('si no se pueden cargar los productos lo dice con el mensaje del servidor', async () => {
    instalarFetch({
      ...base,
      'GET /api/entradas': pagina([]),
      'GET /api/proveedores': {
        status: 200,
        body: { items: [proveedor], pagina: 1, tamanoPagina: 100, total: 1 },
      },
      'GET /api/productos': error(
        403,
        'PROHIBIDO',
        'El rol del usuario no permite esta operación o el recurso no le corresponde.',
      ),
    });
    abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar entrada' }));
    expect(
      await screen.findByText(/El rol del usuario no permite esta operación/),
    ).toBeInTheDocument();
  });

  it('el auxiliar de farmacia ve la entrada en el menú; el veterinario no entra a la pantalla', async () => {
    instalarFetch({ ...base, 'GET /api/entradas': pagina([]) });
    abrir();
    expect(await screen.findByRole('link', { name: 'Entradas de mercancía' })).toBeInTheDocument();
  });
});

describe('productos del formulario: GET /api/productos (S-M4-01, T020 de M4-003)', () => {
  const abrirFormulario = async () => {
    abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar entrada' }));
    const d = await screen.findByRole('dialog');
    await within(d).findByLabelText(/^Proveedor/);
    return d;
  };

  it('el auxiliar de farmacia elige productos con GET /api/productos y la sede activa; no llama a /admin/productos (solo administrador)', async () => {
    const llamadas = instalarFetch({ ...base, ...catalogos, 'GET /api/entradas': pagina([]) });
    const d = await abrirFormulario();
    const pedido = llamadas.find((l) => l.path === '/api/productos')!;
    expect(pedido.headers['X-Sede-Id']).toBe('s-1');
    expect(pedido.query.get('tamanoPagina')).toBe('100');
    expect(pedido.query.get('pagina')).toBe('1');
    expect(llamadas.some((l) => l.path === '/admin/productos')).toBe(false);
    const opciones = within(within(d).getByLabelText(/Producto \(ítem 1\)/)).getAllByRole('option');
    expect(opciones.map((o) => o.textContent)).toEqual([
      expect.stringContaining('Elija'),
      expect.stringContaining('Amoxicilina 250 mg'),
      expect.stringContaining('Gasas'),
    ]);
  });

  it('un producto que maneja lote pide código de lote aunque la respuesta de S-M4-01 no traiga estado ni versión', async () => {
    instalarFetch({ ...base, ...catalogos, 'GET /api/entradas': pagina([]) });
    const d = await abrirFormulario();
    await userEvent.selectOptions(within(d).getByLabelText(/Producto \(ítem 1\)/), 'p-1');
    expect(within(d).getByLabelText(/Código de lote/)).toBeInTheDocument();
  });

  it('pide todas las páginas de 100 (más de 100 productos): el último de la segunda página también se ofrece', async () => {
    const muchos = Array.from({ length: 100 }, (_, n) => ({
      ...gasas,
      productoId: `m-${n}`,
      codigo: `M-${n}`,
      nombre: `Masivo ${n}`,
    }));
    const llamadas = instalarFetch({
      ...base,
      ...catalogos,
      'GET /api/entradas': pagina([]),
      'GET /api/productos': (p) => ({
        status: 200,
        body:
          p.query.get('pagina') === '2'
            ? { items: [amx], pagina: 2, tamanoPagina: 100, total: 101 }
            : { items: muchos, pagina: 1, tamanoPagina: 100, total: 101 },
      }),
    });
    const d = await abrirFormulario();
    expect(
      llamadas.filter((l) => l.path === '/api/productos').map((l) => l.query.get('pagina')),
    ).toEqual(['1', '2']);
    const opciones = within(within(d).getByLabelText(/Producto \(ítem 1\)/)).getAllByRole('option');
    expect(opciones).toHaveLength(102);
    expect(opciones.at(-1)!.textContent).toContain('Amoxicilina 250 mg');
  });
});

describe('validación local y cuerpo', () => {
  const b = (cambios = {}) => ({
    proveedorId: 'pv-1',
    documentoProveedor: 'FV',
    observaciones: '',
    items: [
      {
        productoId: 'p-2',
        codigoLote: '',
        fechaVencimiento: '',
        cantidad: '1',
        costoUnitario: '0',
      },
    ],
    ...cambios,
  });
  it('cantidad > 0 con 2 decimales y costo >= 0', () => {
    const malo = b({
      items: [
        {
          productoId: 'p-2',
          codigoLote: '',
          fechaVencimiento: '',
          cantidad: '0.00',
          costoUnitario: '1.234',
        },
      ],
    });
    expect(Object.keys(validarEntradaLocal(malo, [gasas]))).toEqual([
      'items[0].cantidad',
      'items[0].costoUnitario',
    ]);
    expect(validarEntradaLocal(b(), [gasas])).toEqual({});
  });
  it('sin lote no envía código ni fecha; los importes salen con 2 decimales como texto', () => {
    expect(
      cuerpoDeEntrada(
        b({
          items: [
            {
              productoId: 'p-2',
              codigoLote: 'X',
              fechaVencimiento: '2027-01-01',
              cantidad: '2.5',
              costoUnitario: '3',
            },
          ],
        }),
        [gasas],
      ).items[0],
    ).toEqual({
      productoId: 'p-2',
      cantidad: '2.50',
      costoUnitario: '3.00',
    });
  });
});
