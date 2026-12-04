// Feature M1-015
// Pantalla «Carnet de vacunación», con `fetch` simulado: las vacunas aplicadas (fecha en la zona de la
// clínica, lote, veterinario, próxima dosis), las dosis pendientes con su estado, el carnet al día, la
// mascota sin fecha de nacimiento, el membrete con los datos de la clínica, la impresión, los estados
// vacío, de carga y de error, la ruta protegida y que no hay nada que editar.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const base = {
  'GET /api/clinica': {
    status: 200,
    body: {
      nombreComercial: 'Patitas',
      razonSocial: 'Patitas SAS',
      nit: '900123456-1',
      plan: 'PRO',
    },
  },
  'GET /api/sedes': { status: 200, body: { items: [] } },
};
const recepcion = () => sesionDePrueba({ roles: ['RECEPCIONISTA'], nombre: 'Rosa Recepción' });
const carnet = (extra: Record<string, unknown> = {}) => ({
  mascota: {
    mascotaId: 'm-1',
    nombre: 'Luna',
    numeroHistoria: 'HC-000124',
    especie: 'Canino',
    raza: 'Criollo',
    sexo: 'HEMBRA',
    fechaNacimiento: '2026-09-01',
    fechaNacimientoEstimada: false,
    estado: 'ACTIVA',
  },
  tutor: { tutorId: 't-1', nombre: 'Ana Pérez', telefono: '3001234567' },
  aplicadas: [
    {
      aplicacionId: 'v-1',
      // 22:30 del 3 de nov en Bogotá: debe verse como 03 nov, no como 04 nov.
      fecha: '2026-11-03T22:30:00-05:00',
      vacuna: 'Múltiple',
      dosisCodigo: 'D2',
      dosisNombre: 'Segunda dosis',
      codigoLote: 'L-2027-009',
      veterinario: 'Dra. Laura Gómez',
      proximaDosisFecha: '2026-11-24',
    },
  ],
  pendientes: [
    {
      dosisCodigo: 'D3',
      dosisNombre: 'Tercera dosis',
      fechaSugerida: '2026-11-24',
      estado: 'VENCIDA',
    },
  ],
  alDia: false,
  ...extra,
});

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Carnet de vacunación', () => {
  it('muestra la mascota, el tutor, las vacunas aplicadas con fecha de la clínica, lote y próxima dosis, y la dosis vencida', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/carnet': { status: 200, body: carnet() },
    });
    renderizarApp('/mascotas/m-1/carnet', recepcion());
    expect(
      await screen.findByRole('heading', { name: 'Carnet de vacunación de Luna' }),
    ).toBeInTheDocument();
    const datos = screen.getByLabelText('Datos de la mascota y del tutor');
    expect(within(datos).getByText(/Luna · historia HC-000124/)).toBeInTheDocument();
    expect(within(datos).getByText('Canino · Criollo')).toBeInTheDocument();
    expect(within(datos).getByText('01 sep 2026')).toBeInTheDocument();
    expect(within(datos).getByText('Ana Pérez · 3001234567')).toBeInTheDocument();

    const aplicadas = screen.getByRole('table', { name: 'Vacunas aplicadas' });
    const fila = within(aplicadas).getAllByRole('row')[1];
    expect(
      within(fila)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual([
      '03 nov 2026',
      'Múltiple',
      'Segunda dosis',
      'L-2027-009',
      'Dra. Laura Gómez',
      '24 nov 2026',
    ]);

    const pendientes = screen.getByRole('table', { name: 'Dosis pendientes' });
    expect(
      within(within(pendientes).getAllByRole('row')[1])
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['Tercera dosis', '24 nov 2026', 'Vencida']);
    expect(screen.getByText('Tiene dosis próximas o vencidas')).toBeInTheDocument();
    expect(llamadas.filter((l) => l.path.endsWith('/carnet'))).toHaveLength(1);
  });

  it('imprime con los datos de la clínica, la mascota y el tutor', async () => {
    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    instalarFetch({ ...base, 'GET /api/mascotas/m-1/carnet': { status: 200, body: carnet() } });
    renderizarApp('/mascotas/m-1/carnet', recepcion());
    expect(await screen.findByText('Patitas SAS · NIT 900123456-1')).toBeInTheDocument();
    expect(screen.getAllByText('Patitas').length).toBeGreaterThan(0);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Imprimir' }));
    expect(imprimir).toHaveBeenCalledTimes(1);
  });

  it('si los datos de la clínica no cargan, el carnet se muestra igual', async () => {
    instalarFetch({
      'GET /api/sedes': { status: 200, body: { items: [] } },
      'GET /api/clinica': error(500, 'ERROR', 'No disponible.'),
      'GET /api/mascotas/m-1/carnet': { status: 200, body: carnet() },
    });
    renderizarApp('/mascotas/m-1/carnet', recepcion());
    expect(await screen.findByRole('table', { name: 'Vacunas aplicadas' })).toBeInTheDocument();
    expect(screen.getByText('Clínica veterinaria')).toBeInTheDocument();
  });

  it('Próxima y Al día: cada estado con su etiqueta; el carnet al día lo dice', async () => {
    instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/carnet': {
        status: 200,
        body: carnet({
          pendientes: [
            {
              dosisCodigo: 'D3',
              dosisNombre: 'Tercera dosis',
              fechaSugerida: '2026-12-20',
              estado: 'PROXIMA',
            },
            {
              dosisCodigo: 'D4',
              dosisNombre: 'Cuarta dosis',
              fechaSugerida: '2027-03-01',
              estado: 'AL_DIA',
            },
          ],
        }),
      },
    });
    renderizarApp('/mascotas/m-1/carnet', recepcion());
    const tabla = await screen.findByRole('table', { name: 'Dosis pendientes' });
    const filas = within(tabla).getAllByRole('row').slice(1);
    expect(filas.map((f) => within(f).getAllByRole('cell')[2].textContent)).toEqual([
      'Próxima',
      'Al día',
    ]);
  });

  it('carnet al día: solo dosis «Al día» muestra «Carnet al día»', async () => {
    instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/carnet': {
        status: 200,
        body: carnet({
          alDia: true,
          pendientes: [
            {
              dosisCodigo: 'D4',
              dosisNombre: 'Cuarta dosis',
              fechaSugerida: '2027-03-01',
              estado: 'AL_DIA',
            },
          ],
        }),
      },
    });
    renderizarApp('/mascotas/m-1/carnet', recepcion());
    expect(await screen.findByText('Carnet al día')).toBeInTheDocument();
  });

  it('sin fecha de nacimiento: la primera dosis sale «Sin fecha», «Próxima», con el aviso para el veterinario', async () => {
    instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/carnet': {
        status: 200,
        body: carnet({
          mascota: { ...carnet().mascota, fechaNacimiento: null },
          aplicadas: [],
          pendientes: [
            {
              dosisCodigo: 'D1',
              dosisNombre: 'Primera dosis',
              fechaSugerida: null,
              estado: 'PROXIMA',
            },
          ],
        }),
      },
    });
    renderizarApp('/mascotas/m-1/carnet', recepcion());
    const tabla = await screen.findByRole('table', { name: 'Dosis pendientes' });
    expect(
      within(within(tabla).getAllByRole('row')[1])
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['Primera dosis', 'Sin fecha', 'Próxima']);
    expect(screen.getByText('Falta la fecha de nacimiento')).toBeInTheDocument();
    expect(screen.getByText('Sin fecha de nacimiento')).toBeInTheDocument();
  });

  it('sin vacunas y sin esquema: dos estados vacíos', async () => {
    instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/carnet': {
        status: 200,
        body: carnet({ aplicadas: [], pendientes: [], alDia: true }),
      },
    });
    renderizarApp('/mascotas/m-1/carnet', recepcion());
    expect(await screen.findByText('Aún no hay vacunas aplicadas')).toBeInTheDocument();
    expect(screen.getByText('No hay dosis pendientes')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('muestra «Cargando» y, si falla, el mensaje legible con «Reintentar» (sin códigos)', async () => {
    let intento = 0;
    instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/carnet': () =>
        ++intento === 1
          ? error(404, 'MASCOTA_NO_ENCONTRADA', 'La mascota no existe en la clínica.')
          : { status: 200, body: carnet() },
    });
    renderizarApp('/mascotas/m-1/carnet', recepcion());
    expect(screen.getByRole('status')).toHaveTextContent('Cargando el carnet…');
    expect(await screen.findByText('La mascota no existe en la clínica.')).toBeInTheDocument();
    expect(screen.queryByText(/MASCOTA_NO_ENCONTRADA/)).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('table', { name: 'Vacunas aplicadas' })).toBeInTheDocument();
  });

  it('recepción, veterinario y administrador entran; otro rol ve «Sin permiso» y no se consulta nada', async () => {
    for (const roles of [['RECEPCIONISTA'], ['VETERINARIO'], ['ADMIN_CLINICA']]) {
      vi.restoreAllMocks();
      sessionStorage.clear();
      instalarFetch({ ...base, 'GET /api/mascotas/m-1/carnet': { status: 200, body: carnet() } });
      const { unmount } = renderizarApp('/mascotas/m-1/carnet', sesionDePrueba({ roles }));
      expect(await screen.findByRole('table', { name: 'Vacunas aplicadas' })).toBeInTheDocument();
      unmount();
    }
    vi.restoreAllMocks();
    sessionStorage.clear();
    const llamadas = instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/carnet': { status: 200, body: carnet() },
    });
    renderizarApp('/mascotas/m-1/carnet', sesionDePrueba({ roles: ['CAJERO'] }));
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
    expect(llamadas.some((l) => l.path.endsWith('/carnet'))).toBe(false);
  });

  it('es de solo lectura: solo hay un botón (Imprimir) y ninguna petición distinta de GET', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/carnet': { status: 200, body: carnet() },
    });
    renderizarApp('/mascotas/m-1/carnet', recepcion());
    await screen.findByRole('table', { name: 'Vacunas aplicadas' });
    await waitFor(() => expect(llamadas.length).toBeGreaterThan(0));
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toContain('Imprimir');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(llamadas.every((l) => l.method === 'GET')).toBe(true);
  });
});
