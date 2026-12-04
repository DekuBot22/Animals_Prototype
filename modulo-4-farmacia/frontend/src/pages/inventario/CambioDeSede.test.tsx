// Feature M4-004
// Al cambiar la sede activa en la barra, las pantallas «Existencias y kardex» y «Entradas de
// mercancía» se vuelven a cargar solas, con la sede nueva en `X-Sede-Id`, sin recargar la página y sin
// remontar el layout (la barra lateral no se vuelve a crear ni vuelve a pedir la clínica y las sedes).
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { guardarSedeActiva, leerSedeActiva, suscribirSedeActiva } from '../../auth/sedeActiva';
import {
  instalarFetch,
  renderizarApp,
  sesionDePrueba,
  type PeticionFalsa,
} from '../../test/helpers';

const sede = (sedeId: string, nombre: string) => ({
  sedeId,
  nombre,
  ciudad: 'Santa Marta',
  direccion: 'Calle 1',
  telefono: null,
  activa: true,
});
const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': {
    status: 200,
    body: { items: [sede('s-1', 'Sede Centro'), sede('s-2', 'Sede Norte')] },
  },
};
const sesion = () =>
  sesionDePrueba({ roles: ['AUX_FARMACIA'], sedes: ['s-1', 's-2'], usuarioId: 'u-1' });

const existencia = (nombre: string) => ({
  productoId: 'p-1',
  codigo: 'P-1',
  nombre,
  unidad: 'UNIDAD',
  stockMinimo: '0.00',
  existencia: '10.00',
  bajoMinimo: false,
  lotes: [],
});
const entrada = (documento: string) => ({
  entradaId: `e-${documento}`,
  sedeId: 's',
  proveedorId: 'pv-1',
  proveedor: 'Distribuidora',
  documentoProveedor: documento,
  observaciones: null,
  recibidaEn: '2026-12-04T10:30:00-05:00',
  recibidaPor: 'u-1',
  totalItems: 1,
  valorTotal: '1000.00',
});
const pagina = (items: unknown[]) => ({
  status: 200,
  body: { items, pagina: 1, tamanoPagina: 20, total: items.length },
});
const porSede = (p: PeticionFalsa, s1: unknown[], s2: unknown[]) =>
  pagina(p.headers['X-Sede-Id'] === 's-2' ? s2 : s1);

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('vet.m4.sedeActiva', 's-1');
  vi.restoreAllMocks();
});

describe('cambio de sede activa sin recargar', () => {
  it('«Existencias y kardex» pide de nuevo con la sede elegida y muestra solo lo de esa sede', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/existencias': (p) =>
        porSede(p, [existencia('Producto de Centro')], [existencia('Producto de Norte')]),
    });
    renderizarApp('/inventario', sesion());
    expect(await screen.findByText(/Producto de Centro/)).toBeInTheDocument();
    const selector = await screen.findByRole('combobox', { name: 'Sede activa' });
    const barra = screen.getByRole('navigation', { name: 'Secciones' });

    await userEvent.selectOptions(selector, 's-2');

    expect(await screen.findByText(/Producto de Norte/)).toBeInTheDocument();
    expect(screen.queryByText(/Producto de Centro/)).not.toBeInTheDocument();
    const sedes = llamadas
      .filter((l) => l.path === '/api/existencias')
      .map((l) => l.headers['X-Sede-Id']);
    expect(sedes).toEqual(['s-1', 's-2']);
    // El layout no se remontó: el mismo nodo de la barra y una sola consulta de clínica y de sedes.
    expect(screen.getByRole('navigation', { name: 'Secciones' })).toBe(barra);
    expect(llamadas.filter((l) => l.path === '/api/clinica')).toHaveLength(1);
    expect(llamadas.filter((l) => l.path === '/api/sedes')).toHaveLength(1);
  });

  it('«Existencias y kardex»: el kardex abierto de la sede anterior se cierra al cambiar de sede', async () => {
    instalarFetch({
      ...base,
      'GET /api/existencias': (p) =>
        porSede(p, [existencia('Producto de Centro')], [existencia('Producto de Norte')]),
      'GET /api/kardex': {
        status: 200,
        body: { items: [], pagina: 1, tamanoPagina: 20, total: 0 },
      },
    });
    renderizarApp('/inventario', sesion());
    await userEvent.click(
      await screen.findByRole('button', { name: 'Ver kardex de Producto de Centro' }),
    );
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    guardarSedeActiva('s-2');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText(/Producto de Norte/)).toBeInTheDocument();
  });

  it('«Entradas de mercancía» pide de nuevo con la sede elegida, vuelve a la primera página y cierra el detalle', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/entradas': (p) => porSede(p, [entrada('FV-CENTRO')], [entrada('FV-NORTE')]),
      'GET /api/entradas/e-FV-CENTRO': {
        status: 200,
        body: { ...entrada('FV-CENTRO'), items: [] },
      },
    });
    renderizarApp('/inventario/entradas', sesion());
    await userEvent.click(await screen.findByRole('button', { name: 'Ver detalle de FV-CENTRO' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    const barra = screen.getByRole('navigation', { name: 'Secciones' });

    await userEvent.selectOptions(
      await screen.findByRole('combobox', { name: 'Sede activa' }),
      's-2',
    );

    expect(await screen.findByText('FV-NORTE')).toBeInTheDocument();
    expect(screen.queryByText('FV-CENTRO')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      llamadas.filter((l) => l.path === '/api/entradas').map((l) => l.headers['X-Sede-Id']),
    ).toEqual(['s-1', 's-2']);
    expect(screen.getByRole('navigation', { name: 'Secciones' })).toBe(barra);
    expect(llamadas.filter((l) => l.path === '/api/clinica')).toHaveLength(1);
  });

  it('una respuesta tardía de la sede anterior no pisa la de la sede nueva', async () => {
    let soltarCentro: () => void = () => undefined;
    const centroLista = new Promise<void>((r) => (soltarCentro = r));
    const llamadas = instalarFetch({
      ...base,
      'GET /api/existencias': (p) =>
        porSede(p, [existencia('Producto de Centro')], [existencia('Producto de Norte')]),
    });
    // La primera respuesta (sede 1) se retiene hasta después del cambio de sede.
    const original = globalThis.fetch as unknown as (...a: unknown[]) => Promise<Response>;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const respuesta = await original(input, init);
      const sede = (init?.headers as Record<string, string> | undefined)?.['X-Sede-Id'];
      if (String(input).includes('/api/existencias') && sede === 's-1') await centroLista;
      return respuesta;
    });
    renderizarApp('/inventario', sesion());
    await userEvent.selectOptions(
      await screen.findByRole('combobox', { name: 'Sede activa' }),
      's-2',
    );
    expect(await screen.findByText(/Producto de Norte/)).toBeInTheDocument();
    soltarCentro();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/Producto de Centro/)).not.toBeInTheDocument();
    expect(screen.getByText(/Producto de Norte/)).toBeInTheDocument();
    expect(llamadas.length).toBeGreaterThan(0);
  });
});

describe('sedeActiva: suscripción al cambio', () => {
  it('avisa solo cuando la sede cambia de verdad y deja de avisar al darse de baja', () => {
    const oyente = vi.fn();
    const baja = suscribirSedeActiva(oyente);
    guardarSedeActiva('s-2');
    guardarSedeActiva('s-2');
    expect(oyente).toHaveBeenCalledTimes(1);
    guardarSedeActiva(null);
    expect(oyente).toHaveBeenCalledTimes(2);
    expect(leerSedeActiva()).toBeNull();
    baja();
    guardarSedeActiva('s-1');
    expect(oyente).toHaveBeenCalledTimes(2);
  });
});
