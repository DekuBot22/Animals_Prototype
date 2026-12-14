// Feature M4-011
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { avisarCambioDeAlertas } from '../../api/alertas';
import { guardarSedeActiva } from '../../auth/sedeActiva';
import {
  error,
  instalarFetch,
  renderizarApp,
  sesionDePrueba,
  type PeticionFalsa,
  type Ruta,
} from '../../test/helpers';

const sede = (sedeId: string, nombre: string) => ({
  sedeId,
  nombre,
  ciudad: 'Santa Marta',
  direccion: 'Calle 1',
  telefono: null,
  activa: true,
});
const base: Record<string, Ruta> = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': {
    status: 200,
    body: { items: [sede('s-1', 'Sede Centro'), sede('s-2', 'Sede Norte')] },
  },
  'GET /api/existencias': {
    status: 200,
    body: { items: [], pagina: 1, tamanoPagina: 20, total: 0 },
  },
};
const resumen = (
  STOCK_BAJO: number,
  EXISTENCIA_NEGATIVA: number,
  POR_VENCER: number,
  VENCIDO: number,
) => ({ status: 200, body: { STOCK_BAJO, EXISTENCIA_NEGATIVA, POR_VENCER, VENCIDO } });
const sesion = (roles = ['AUX_FARMACIA']) => sesionDePrueba({ roles, sedes: ['s-1', 's-2'] });
const enlace = async () =>
  within(await screen.findByRole('navigation', { name: 'Secciones' })).findByRole('link', {
    name: /Alertas/,
  });

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('vet.m4.sedeActiva', 's-1');
  vi.restoreAllMocks();
});

describe('Indicador de alertas del menú', () => {
  it('muestra junto a «Alertas» el total de alertas de la sede activa (suma de los cuatro tipos), con la sede en X-Sede-Id', async () => {
    const llamadas = instalarFetch({ ...base, 'GET /api/alertas/resumen': resumen(2, 1, 4, 3) });
    renderizarApp('/inventario', sesion());
    const a = await enlace();
    await waitFor(() => expect(within(a).getByLabelText('10 alertas')).toHaveTextContent('10'));
    expect(llamadas.find((l) => l.path === '/api/alertas/resumen')?.headers['X-Sede-Id']).toBe(
      's-1',
    );
  });

  it('sin alertas no muestra ningún número', async () => {
    const llamadas = instalarFetch({ ...base, 'GET /api/alertas/resumen': resumen(0, 0, 0, 0) });
    renderizarApp('/inventario', sesion());
    const a = await enlace();
    await waitFor(() => expect(llamadas.some((l) => l.path === '/api/alertas/resumen')).toBe(true));
    expect(within(a).queryByLabelText(/alertas$/)).not.toBeInTheDocument();
  });

  it('con más de 99 muestra «99+»', async () => {
    instalarFetch({ ...base, 'GET /api/alertas/resumen': resumen(100, 0, 0, 5) });
    renderizarApp('/inventario', sesion());
    expect(await within(await enlace()).findByText('99+')).toBeInTheDocument();
  });

  it('al cambiar de sede se pone al día sin recargar: pide el resumen con la sede nueva y no deja el número de la anterior', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/alertas/resumen': (p: PeticionFalsa) =>
        p.headers['X-Sede-Id'] === 's-2' ? resumen(0, 1, 0, 0) : resumen(3, 0, 0, 0),
    });
    renderizarApp('/inventario', sesion());
    const a = await enlace();
    expect(await within(a).findByLabelText('3 alertas')).toBeInTheDocument();
    const barra = screen.getByRole('navigation', { name: 'Secciones' });

    await userEvent.selectOptions(
      await screen.findByRole('combobox', { name: 'Sede activa' }),
      's-2',
    );

    expect(await within(await enlace()).findByLabelText('1 alertas')).toBeInTheDocument();
    expect(within(a).queryByLabelText('3 alertas')).not.toBeInTheDocument();
    expect(
      llamadas.filter((l) => l.path === '/api/alertas/resumen').map((l) => l.headers['X-Sede-Id']),
    ).toEqual(['s-1', 's-2']);
    expect(screen.getByRole('navigation', { name: 'Secciones' })).toBe(barra);
    expect(llamadas.filter((l) => l.path === '/api/sedes')).toHaveLength(1);
  });

  it('se actualiza cuando la pantalla avisa que las alertas cambiaron (por ejemplo, tras un ajuste)', async () => {
    let total = 2;
    instalarFetch({
      ...base,
      'GET /api/alertas/resumen': () => resumen(total, 0, 0, 0),
    });
    renderizarApp('/inventario', sesion());
    expect(await within(await enlace()).findByLabelText('2 alertas')).toBeInTheDocument();
    total = 1;
    avisarCambioDeAlertas();
    expect(await within(await enlace()).findByLabelText('1 alertas')).toBeInTheDocument();
    total = 0;
    guardarSedeActiva('s-2');
    await waitFor(() =>
      expect(
        within(screen.getByRole('navigation', { name: 'Secciones' })).queryByLabelText(/alertas$/),
      ).not.toBeInTheDocument(),
    );
  });

  it('si el resumen no responde, el menú sigue funcionando sin número', async () => {
    instalarFetch({
      ...base,
      'GET /api/alertas/resumen': error(500, 'ERROR_INTERNO', 'No se pudo completar la operación.'),
    });
    renderizarApp('/inventario', sesion());
    const a = await enlace();
    expect(a).toBeInTheDocument();
    expect(within(a).queryByLabelText(/alertas$/)).not.toBeInTheDocument();
  });

  it('el administrador también lo ve; quien no ve «Alertas» (cajero) no pide el resumen', async () => {
    const llamadas = instalarFetch({ ...base, 'GET /api/alertas/resumen': resumen(1, 0, 0, 0) });
    const { unmount } = renderizarApp('/inventario', sesion(['ADMIN_CLINICA']));
    expect(await within(await enlace()).findByLabelText('1 alertas')).toBeInTheDocument();
    unmount();
    llamadas.length = 0;
    renderizarApp('/inventario', sesionDePrueba({ roles: ['CAJERO'], sedes: ['s-1'] }));
    await screen.findByText('Sin permiso');
    expect(llamadas.some((l) => l.path === '/api/alertas/resumen')).toBe(false);
  });
});
