// Feature M0-002
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const superadmin = sesionDePrueba({
  roles: ['SUPERADMIN'],
  clinicaId: null,
  sedes: [],
  nombre: 'Operador',
});
const fila = {
  clinicaId: 'c-9',
  nombreComercial: 'Patitas',
  nit: '9001',
  plan: 'PRO',
  estado: 'ACTIVA',
  sedes: 4,
  usuariosActivos: 12,
};
const pagina = (items: unknown[]) => ({
  status: 200,
  body: { items, pagina: 1, tamanoPagina: 20, total: items.length },
});

describe('Clínicas suscritas (M0-002)', () => {
  it('lista las clínicas con su plan y estado', async () => {
    instalarFetch({ 'GET /admin/clinicas': pagina([fila]) });
    renderizarApp('/admin/clinicas', superadmin);
    expect(await screen.findByText('Patitas')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Activa')).toBeInTheDocument();
  });

  it('sin clínicas muestra el vacío; con error ofrece reintentar', async () => {
    instalarFetch({ 'GET /admin/clinicas': pagina([]) });
    renderizarApp('/admin/clinicas', superadmin);
    expect(await screen.findByText('No hay clínicas para mostrar')).toBeInTheDocument();
  });

  it('error de carga muestra el mensaje y Reintentar', async () => {
    instalarFetch({
      'GET /admin/clinicas': error(
        403,
        'PROHIBIDO',
        'El rol del usuario no permite esta operación.',
      ),
    });
    renderizarApp('/admin/clinicas', superadmin);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El rol del usuario no permite esta operación.',
    );
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('registra una clínica y muestra la contraseña temporal una sola vez', async () => {
    const llamadas = instalarFetch({
      'GET /admin/clinicas': pagina([]),
      'POST /admin/clinicas': {
        status: 201,
        body: {
          clinicaId: 'c-1',
          sedeId: 's-1',
          administrador: {
            usuarioId: 'u-1',
            email: 'admin@patitas.co',
            contrasenaTemporal: 'Tmp-1234567890ab',
          },
        },
      },
    });
    renderizarApp('/admin/clinicas', superadmin);
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Registrar clínica' }));
    const d = screen.getByRole('dialog');
    await u.click(within(d).getByRole('button', { name: 'Registrar' }));
    expect(within(d).getByText('Escriba la razón social.')).toBeInTheDocument();

    await u.type(within(d).getByLabelText(/Razón social/), 'Patitas SAS');
    await u.type(within(d).getByLabelText(/Nombre comercial/), 'Patitas');
    await u.type(within(d).getByLabelText(/^NIT/), '900.123.456-7');
    await u.type(within(d).getByLabelText(/Nombre de la sede/), 'Sede Centro');
    await u.type(within(d).getByLabelText(/Nombre del administrador/), 'Ana');
    await u.type(within(d).getByLabelText(/Correo del administrador/), 'admin@patitas.co');
    await u.click(within(d).getByRole('button', { name: 'Registrar' }));

    expect(await screen.findByText('Tmp-1234567890ab')).toBeInTheDocument();
    const envio = llamadas.find((l) => l.method === 'POST')!;
    expect(envio.body).toMatchObject({
      plan: 'BASICO',
      nit: '900.123.456-7',
      administrador: { email: 'admin@patitas.co' },
    });
    expect(envio.body.zonaHoraria).toBeUndefined();
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain(
      'Tmp-1234567890ab',
    );
    await u.click(screen.getByRole('button', { name: 'Ya la copié, ocultar' }));
    expect(screen.queryByText('Tmp-1234567890ab')).not.toBeInTheDocument();
  });

  it('muestra NIT_DUPLICADO tal cual', async () => {
    instalarFetch({
      'GET /admin/clinicas': pagina([]),
      'POST /admin/clinicas': error(409, 'NIT_DUPLICADO', 'Ya existe una clínica con ese NIT.'),
    });
    renderizarApp('/admin/clinicas', superadmin);
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Registrar clínica' }));
    const d = screen.getByRole('dialog');
    for (const [etq, val] of [
      [/Razón social/, 'X'],
      [/Nombre comercial/, 'X'],
      [/^NIT/, '1'],
      [/Nombre de la sede/, 'S'],
      [/Nombre del administrador/, 'A'],
      [/Correo del administrador/, 'a@b.co'],
    ] as const) {
      await u.type(within(d).getByLabelText(etq), val);
    }
    await u.click(within(d).getByRole('button', { name: 'Registrar' }));
    expect(await within(d).findByRole('alert')).toHaveTextContent(
      'Ya existe una clínica con ese NIT.',
    );
  });

  it('el detalle muestra las fechas en la zona horaria de la clínica, no en la del navegador', async () => {
    instalarFetch({
      'GET /admin/clinicas': pagina([fila]),
      'GET /admin/clinicas/c-9': {
        status: 200,
        body: {
          ...fila,
          razonSocial: 'Patitas SAS',
          zonaHoraria: 'America/Lima',
          version: 1,
          creadoEn: '2026-12-01T15:30:00-05:00',
          actualizadoEn: '2026-12-02T09:05:00-05:00',
        },
      },
    });
    renderizarApp('/admin/clinicas', superadmin);
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Gestionar Patitas' }));
    const d = await screen.findByRole('dialog');
    expect(await within(d).findByText('01 dic 2026 · 15:30')).toBeInTheDocument();
    expect(within(d).getByText('02 dic 2026 · 09:05')).toBeInTheDocument();
  });

  it('suspende con motivo usando la versión del detalle y recarga ante conflicto', async () => {
    let version = 3;
    const llamadas = instalarFetch({
      'GET /admin/clinicas': pagina([fila]),
      'GET /admin/clinicas/c-9': () => ({
        status: 200,
        body: { ...fila, razonSocial: 'Patitas SAS', zonaHoraria: 'America/Bogota', version },
      }),
      'PATCH /admin/clinicas/c-9/estado': (p) => {
        if (p.body.version !== version)
          return error(
            409,
            'VERSION_EN_CONFLICTO',
            'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
          );
        return { status: 200, body: {} };
      },
    });
    renderizarApp('/admin/clinicas', superadmin);
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Gestionar Patitas' }));
    const d = await screen.findByRole('dialog');
    await within(d).findByText('Patitas SAS');
    await u.click(within(d).getByRole('button', { name: 'Suspender clínica' }));
    expect(within(d).getByText('Escriba el motivo de la suspensión.')).toBeInTheDocument();

    version = 4; // otra persona modificó mientras tanto
    await u.type(within(d).getByLabelText('Motivo de la suspensión'), 'Falta de pago');
    await u.click(within(d).getByRole('button', { name: 'Suspender clínica' }));
    expect(
      await within(d).findByText(
        'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
      ),
    ).toBeInTheDocument();
    await u.click(within(d).getByRole('button', { name: 'Suspender clínica' }));
    expect(await within(d).findByText('Clínica suspendida.')).toBeInTheDocument();
    const patches = llamadas.filter((l) => l.method === 'PATCH');
    expect(patches.map((p) => p.body.version)).toEqual([3, 4]);
    expect(patches[1].body).toMatchObject({ estado: 'SUSPENDIDA', motivo: 'Falta de pago' });
  });

  it('LIMITE_PLAN_ALCANZADO al bajar de plan se muestra tal cual', async () => {
    instalarFetch({
      'GET /admin/clinicas': pagina([fila]),
      'GET /admin/clinicas/c-9': { status: 200, body: { ...fila, version: 1 } },
      'PATCH /admin/clinicas/c-9/plan': error(
        409,
        'LIMITE_PLAN_ALCANZADO',
        'El plan de la clínica no permite más sedes o usuarios.',
      ),
    });
    renderizarApp('/admin/clinicas', superadmin);
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Gestionar Patitas' }));
    const d = await screen.findByRole('dialog');
    await u.selectOptions(await within(d).findByLabelText('Plan de la clínica'), 'BASICO');
    await u.click(within(d).getByRole('button', { name: 'Cambiar plan' }));
    expect(
      await within(d).findByText('El plan de la clínica no permite más sedes o usuarios.'),
    ).toBeInTheDocument();
  });
});
