// Feature BASE
// Feature M2-005
import { renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { navegador } from '../../lib/sso';
import { leerSedeActiva, sedeInicial, sedesElegibles, useSedeActiva } from '../../auth/sedeActiva';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const sede = (sedeId: string, nombre: string, extra: object = {}) => ({
  sedeId,
  nombre,
  ciudad: 'Santa Marta',
  direccion: 'Calle 1',
  telefono: null,
  activa: true,
  ...extra,
});
const clinica = { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } };

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('Barra de sede (GET /api/sedes de M0)', () => {
  it('con una sola sede la muestra y pide solo las activas', async () => {
    const llamadas = instalarFetch({
      'GET /api/clinica': clinica,
      'GET /api/sedes': { status: 200, body: { items: [sede('s-1', 'Sede Centro')] } },
    });
    renderizarApp('/', sesionDePrueba({ roles: ['RECEPCIONISTA'], sedes: ['s-1'] }));

    expect(await screen.findByText('Sede Centro')).toBeInTheDocument();
    expect(screen.getByText('Sede activa')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    const peticion = llamadas.find((l) => l.path === '/api/sedes')!;
    expect(peticion.query.get('activa')).toBe('true');
    expect(peticion.headers.Authorization).toBe('Bearer token-de-prueba');
    expect(leerSedeActiva()).toBe('s-1');
  });

  it('con varias deja elegir, recuerda la elegida y solo ofrece las sedes del usuario', async () => {
    instalarFetch({
      'GET /api/clinica': clinica,
      'GET /api/sedes': {
        status: 200,
        body: {
          items: [sede('s-1', 'Sede Centro'), sede('s-2', 'Sede Norte'), sede('s-3', 'Sede Ajena')],
        },
      },
    });
    renderizarApp('/', sesionDePrueba({ roles: ['RECEPCIONISTA'], sedes: ['s-1', 's-2'] }));

    const selector = await screen.findByRole('combobox', { name: 'Sede activa' });
    expect(
      within(selector)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Sede Centro', 'Sede Norte']);
    expect(leerSedeActiva()).toBe('s-1');

    const { result: sedeReactiva } = renderHook(useSedeActiva);
    expect(sedeReactiva.current).toBe('s-1');

    await userEvent.selectOptions(selector, 's-2');
    expect(sedeReactiva.current).toBe('s-2');
    expect(sessionStorage.getItem('vet.m2.sedeActiva')).toBe('s-2');
    expect(leerSedeActiva()).toBe('s-2');
    expect(screen.getByRole('combobox', { name: 'Sede activa' })).toHaveValue('s-2');
  });

  it('una sede guardada que ya no es elegible se cambia por la primera', async () => {
    sessionStorage.setItem('vet.m2.sedeActiva', 's-vieja');
    instalarFetch({
      'GET /api/clinica': clinica,
      'GET /api/sedes': { status: 200, body: { items: [sede('s-1', 'Sede Centro')] } },
    });
    renderizarApp('/', sesionDePrueba({ roles: ['RECEPCIONISTA'], sedes: ['s-1'] }));
    expect(await screen.findByText('Sede Centro')).toBeInTheDocument();
    expect(leerSedeActiva()).toBe('s-1');
  });

  it('si GET /api/sedes falla, la barra sigue funcionando sin la sede', async () => {
    instalarFetch({
      'GET /api/clinica': clinica,
      'GET /api/sedes': error(403, 'PROHIBIDO', 'x'),
    });
    renderizarApp('/', sesionDePrueba({ roles: ['RECEPCIONISTA'] }));
    expect(await screen.findByText('Seleccione una sede para continuar.')).toBeInTheDocument();
    expect(screen.queryByText('Sede activa')).not.toBeInTheDocument();
  });

  it('cerrar sesión borra la sede activa', async () => {
    instalarFetch({
      'GET /api/clinica': clinica,
      'GET /api/sedes': { status: 200, body: { items: [sede('s-1', 'Sede Centro')] } },
      'POST /auth/cerrar-sesion': { status: 204 },
    });
    renderizarApp('/', sesionDePrueba({ roles: ['RECEPCIONISTA'], sedes: ['s-1'] }));
    await screen.findByText('Sede Centro');
    const ir = vi.spyOn(navegador, 'ir').mockImplementation(() => undefined);
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    await vi.waitFor(() => expect(ir).toHaveBeenCalled());
    expect(leerSedeActiva()).toBeNull();
  });
});

describe('sedeActiva: elección de la sede', () => {
  it('sedesElegibles deja solo las sedes del usuario; sedeInicial prefiere la guardada', () => {
    const activas = [{ sedeId: 'a' }, { sedeId: 'b' }, { sedeId: 'c' }];
    expect(sedesElegibles(activas, ['b', 'c', 'z'])).toEqual([{ sedeId: 'b' }, { sedeId: 'c' }]);
    expect(sedeInicial([{ sedeId: 'b' }, { sedeId: 'c' }], 'c')).toBe('c');
    expect(sedeInicial([{ sedeId: 'b' }, { sedeId: 'c' }], 'a')).toBe('b');
    expect(sedeInicial([], 'a')).toBeNull();
  });
});
