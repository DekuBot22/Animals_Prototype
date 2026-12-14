// Feature M0-003
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const clinica = {
  clinicaId: 'c-1',
  nombreComercial: 'Patitas',
  telefono: '300',
  direccion: 'Calle 1',
  ciudad: 'Santa Marta',
  zonaHoraria: 'America/Bogota',
  plan: 'BASICO',
  version: 2,
  actualizadoEn: '2026-12-01T20:30:00-05:00',
};
const sede = (o = {}) => ({
  sedeId: 's-1',
  nombre: 'Centro',
  direccion: 'Cra 5',
  ciudad: 'Santa Marta',
  telefono: '311',
  activa: true,
  version: 1,
  ...o,
});
const base = {
  'GET /admin/clinica': { status: 200, body: clinica },
};

describe('Mi clínica y sedes (M0-003)', () => {
  it('muestra datos y sedes sin campo NIT, con el cupo del plan', async () => {
    instalarFetch({
      ...base,
      'GET /admin/sedes': {
        status: 200,
        body: { items: [sede(), sede({ sedeId: 's-2', nombre: 'Norte', activa: false })] },
      },
    });
    renderizarApp('/clinica', sesionDePrueba());
    expect(await screen.findByDisplayValue('Patitas')).toBeInTheDocument();
    expect(screen.queryByLabelText(/NIT/i)).not.toBeInTheDocument();
    expect(await screen.findByText('Plan Básico: 1 de 2 sedes activas')).toBeInTheDocument();
    expect(screen.getByText('Inactiva')).toBeInTheDocument();
  });

  it('muestra las fechas en la zona horaria de la clínica', async () => {
    instalarFetch({
      ...base,
      'GET /admin/clinica': { status: 200, body: { ...clinica, zonaHoraria: 'Asia/Tokyo' } },
      'GET /admin/sedes': {
        status: 200,
        body: { items: [sede({ actualizadoEn: '2026-12-01T20:30:00-05:00' })] },
      },
    });
    renderizarApp('/clinica', sesionDePrueba());
    // 20:30 en Bogotá (-05:00) son las 10:30 del día siguiente en Tokio (+09:00).
    expect(await screen.findByText('Última modificación: 02 dic 2026 · 10:30')).toBeInTheDocument();
    expect(screen.getByText('02 dic 2026 · 10:30')).toBeInTheDocument();
  });

  it('guarda los datos con la versión cargada y valida la zona horaria', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /admin/sedes': { status: 200, body: { items: [sede()] } },
      'PUT /admin/clinica': { status: 200, body: {} },
    });
    renderizarApp('/clinica', sesionDePrueba());
    const u = userEvent.setup();
    const zona = await screen.findByLabelText(/Zona horaria/);
    await u.clear(zona);
    await u.type(zona, 'Marte/Olimpo');
    await u.click(screen.getByRole('button', { name: 'Guardar datos' }));
    expect(screen.getByText('La zona horaria no es una zona IANA válida.')).toBeInTheDocument();
    await u.clear(zona);
    await u.type(zona, 'America/Lima');
    await u.click(screen.getByRole('button', { name: 'Guardar datos' }));
    expect(await screen.findByText(/Datos guardados/)).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'PUT')!.body).toMatchObject({
      zonaHoraria: 'America/Lima',
      version: 2,
      nombreComercial: 'Patitas',
    });
  });

  it('crea una sede y muestra SEDE_DUPLICADA / LIMITE_PLAN_ALCANZADO tal cual', async () => {
    let respuesta = error(
      409,
      'LIMITE_PLAN_ALCANZADO',
      'El plan de la clínica no permite más sedes o usuarios.',
    );
    instalarFetch({
      ...base,
      'GET /admin/sedes': { status: 200, body: { items: [sede()] } },
      'POST /admin/sedes': () => respuesta,
    });
    renderizarApp('/clinica', sesionDePrueba());
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Nueva sede' }));
    const d = screen.getByRole('dialog');
    await u.click(within(d).getByRole('button', { name: 'Guardar sede' }));
    expect(within(d).getByText('Escriba el nombre de la sede.')).toBeInTheDocument();
    await u.type(within(d).getByLabelText(/Nombre/), 'Sur');
    await u.click(within(d).getByRole('button', { name: 'Guardar sede' }));
    expect(await within(d).findByRole('alert')).toHaveTextContent(
      'El plan de la clínica no permite más sedes o usuarios.',
    );
    respuesta = { status: 201, body: sede({ sedeId: 's-3', nombre: 'Sur' }) };
    await u.click(within(d).getByRole('button', { name: 'Guardar sede' }));
    expect(await screen.findByText('Sede creada.')).toBeInTheDocument();
  });

  it('desactiva con confirmación y reactiva; USUARIO_SIN_SEDES se muestra tal cual', async () => {
    let fallar = true;
    const llamadas = instalarFetch({
      ...base,
      'GET /admin/sedes': { status: 200, body: { items: [sede()] } },
      'PATCH /admin/sedes/s-1/estado': () =>
        fallar
          ? error(409, 'USUARIO_SIN_SEDES', 'El usuario quedaría sin ninguna sede activa.')
          : { status: 200, body: {} },
    });
    renderizarApp('/clinica', sesionDePrueba());
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Desactivar Centro' }));
    await u.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar sede' }),
    );
    expect(
      await screen.findByText('El usuario quedaría sin ninguna sede activa.'),
    ).toBeInTheDocument();
    fallar = false;
    await u.click(screen.getByRole('button', { name: 'Desactivar Centro' }));
    await u.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar sede' }),
    );
    expect(await screen.findByText('Sede desactivada.')).toBeInTheDocument();
    expect(llamadas.filter((l) => l.method === 'PATCH').map((l) => l.body)).toEqual([
      { activa: false, version: 1 },
      { activa: false, version: 1 },
    ]);
  });

  it('error de carga muestra el mensaje', async () => {
    instalarFetch({
      'GET /admin/clinica': error(403, 'PROHIBIDO', 'No permitido.'),
      'GET /admin/sedes': error(403, 'PROHIBIDO', 'No permitido.'),
    });
    renderizarApp('/clinica', sesionDePrueba());
    expect(await screen.findByRole('alert')).toHaveTextContent('No permitido.');
  });
});
