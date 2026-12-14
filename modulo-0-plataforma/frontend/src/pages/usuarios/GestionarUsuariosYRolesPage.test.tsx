// Feature M0-004
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const sedes = {
  status: 200,
  body: {
    items: [
      { sedeId: 's-1', nombre: 'Centro', activa: true, version: 1 },
      { sedeId: 's-2', nombre: 'Norte', activa: false, version: 1 },
    ],
  },
};
const vet = {
  usuarioId: 'u-2',
  nombre: 'Luis Vet',
  email: 'luis@x.co',
  roles: ['VETERINARIO'],
  sedes: ['s-1'],
  tarjetaProfesional: 'TP-1',
  activo: true,
  version: 5,
  actualizadoEn: '2026-12-01T20:30:00+09:00',
};
const lista = (items: unknown[]) => ({
  status: 200,
  body: { items, pagina: 1, tamanoPagina: 20, total: items.length },
});
const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'P', plan: 'PRO' } },
  'GET /admin/sedes': sedes,
};

describe('Usuarios y roles (M0-004)', () => {
  it('lista usuarios con roles y nombres de sede; vacío y error', async () => {
    instalarFetch({ ...base, 'GET /admin/usuarios': lista([vet]) });
    renderizarApp('/usuarios', sesionDePrueba());
    expect(await screen.findByText('Luis Vet')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Veterinario')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Centro')).toBeInTheDocument();
  });

  it('sin usuarios muestra el vacío', async () => {
    instalarFetch({ ...base, 'GET /admin/usuarios': lista([]) });
    renderizarApp('/usuarios', sesionDePrueba());
    expect(await screen.findByText('No hay usuarios para mostrar')).toBeInTheDocument();
  });

  it('error de carga muestra el mensaje', async () => {
    instalarFetch({ ...base, 'GET /admin/usuarios': error(403, 'PROHIBIDO', 'No permitido.') });
    renderizarApp('/usuarios', sesionDePrueba());
    expect(await screen.findByRole('alert')).toHaveTextContent('No permitido.');
  });

  it('crea un veterinario: exige tarjeta, ofrece solo sedes activas y muestra la contraseña temporal una vez', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /admin/usuarios': lista([]),
      'POST /admin/usuarios': {
        status: 201,
        body: { usuarioId: 'u-9', contrasenaTemporal: 'Tmp-abcdefghij12' },
      },
    });
    renderizarApp('/usuarios', sesionDePrueba());
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Nuevo usuario' }));
    const d = screen.getByRole('dialog');
    expect(within(d).getByLabelText('Norte (inactiva)')).toBeDisabled();
    await u.type(within(d).getByLabelText(/Nombre/), 'Luis Vet');
    await u.type(within(d).getByLabelText(/Correo/), 'luis@x.co');
    await u.click(within(d).getByLabelText('Veterinario'));
    await u.click(within(d).getByLabelText('Centro'));
    await u.click(within(d).getByRole('button', { name: 'Guardar usuario' }));
    expect(within(d).getByText('Un veterinario necesita tarjeta profesional.')).toBeInTheDocument();
    await u.type(within(d).getByLabelText(/Tarjeta profesional/), 'TP-77');
    await u.click(within(d).getByRole('button', { name: 'Guardar usuario' }));
    expect(await screen.findByText('Tmp-abcdefghij12')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'POST')!.body).toEqual({
      nombre: 'Luis Vet',
      email: 'luis@x.co',
      roles: ['VETERINARIO'],
      sedes: ['s-1'],
      tarjetaProfesional: 'TP-77',
    });
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain(
      'Tmp-abcdefghij12',
    );
  });

  it('desactivar pide confirmación y ULTIMO_ADMINISTRADOR se muestra tal cual', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /admin/usuarios': lista([{ ...vet, roles: ['ADMIN_CLINICA'] }]),
      'PATCH /admin/usuarios/u-2/estado': error(
        409,
        'ULTIMO_ADMINISTRADOR',
        'La clínica debe conservar al menos un administrador activo.',
      ),
    });
    renderizarApp('/usuarios', sesionDePrueba());
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Desactivar Luis Vet' }));
    await u.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar usuario' }),
    );
    expect(
      await screen.findByText('La clínica debe conservar al menos un administrador activo.'),
    ).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'PATCH')!.body).toEqual({ activo: false, version: 5 });
  });

  it('restablecer contraseña muestra la temporal una sola vez', async () => {
    instalarFetch({
      ...base,
      'GET /admin/usuarios': lista([vet]),
      'POST /admin/usuarios/u-2/restablecer-contrasena': {
        status: 200,
        body: { contrasenaTemporal: 'Nueva-Temp-9876' },
      },
    });
    renderizarApp('/usuarios', sesionDePrueba());
    const u = userEvent.setup();
    await u.click(
      await screen.findByRole('button', { name: 'Restablecer contraseña de Luis Vet' }),
    );
    await u.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Restablecer contraseña' }),
    );
    expect(await screen.findByText('Nueva-Temp-9876')).toBeInTheDocument();
  });

  it('editar con conflicto de versión muestra el mensaje y recarga la lista', async () => {
    let cargas = 0;
    instalarFetch({
      ...base,
      'GET /admin/usuarios': () => {
        cargas += 1;
        return lista([vet]);
      },
      'PUT /admin/usuarios/u-2': error(
        409,
        'VERSION_EN_CONFLICTO',
        'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
      ),
    });
    renderizarApp('/usuarios', sesionDePrueba());
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Editar Luis Vet' }));
    await u.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar usuario' }),
    );
    expect(
      await screen.findByText('Otra persona modificó el recurso; recárguelo y vuelva a intentar.'),
    ).toBeInTheDocument();
    expect(cargas).toBe(2);
  });
});

describe('Usuarios y roles (M0-004) · revisión contra el backend', () => {
  it('muestra la última modificación en la zona horaria de la clínica (T015)', async () => {
    instalarFetch({ ...base, 'GET /admin/usuarios': lista([vet]) });
    renderizarApp('/usuarios', sesionDePrueba({ zonaHoraria: 'America/Bogota' }));
    // El backend la envía con el offset de la clínica; la pantalla la muestra en la zona de la sesión.
    expect(await screen.findByText('01 dic 2026 · 06:30')).toBeInTheDocument();
  });

  it('envía los filtros como el backend los espera (q, rol, activo en texto, página y tamaño) y omite los vacíos', async () => {
    const llamadas = instalarFetch({ ...base, 'GET /admin/usuarios': lista([vet]) });
    renderizarApp('/usuarios', sesionDePrueba());
    await screen.findByText('Luis Vet');
    const inicial = llamadas.find((l) => l.path === '/admin/usuarios')!;
    expect(Object.fromEntries(inicial.query)).toEqual({ pagina: '1', tamanoPagina: '20' });

    const u = userEvent.setup();
    await u.type(screen.getByLabelText('Buscar'), ' luis ');
    await u.selectOptions(screen.getByLabelText('Rol'), 'VETERINARIO');
    await u.selectOptions(screen.getByLabelText('Estado'), 'false');
    await u.click(screen.getByRole('button', { name: 'Buscar' }));
    await screen.findByText('Luis Vet');
    const filtrada = llamadas.filter((l) => l.path === '/admin/usuarios').at(-1)!;
    expect(Object.fromEntries(filtrada.query)).toEqual({
      q: 'luis',
      rol: 'VETERINARIO',
      activo: 'false',
      pagina: '1',
      tamanoPagina: '20',
    });
  });

  it('el correo repetido se marca en el campo con el mensaje del backend', async () => {
    instalarFetch({
      ...base,
      'GET /admin/usuarios': lista([]),
      'POST /admin/usuarios': error(409, 'EMAIL_DUPLICADO', 'Ya existe un usuario con ese correo.'),
    });
    renderizarApp('/usuarios', sesionDePrueba());
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Nuevo usuario' }));
    const d = screen.getByRole('dialog');
    await u.type(within(d).getByLabelText(/Nombre/), 'Luis');
    await u.type(within(d).getByLabelText(/Correo/), 'luis@x.co');
    await u.click(within(d).getByLabelText('Recepcionista'));
    await u.click(within(d).getByLabelText('Centro'));
    await u.click(within(d).getByRole('button', { name: 'Guardar usuario' }));
    expect(
      (await within(d).findAllByText('Ya existe un usuario con ese correo.')).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('al editar, una sede inactiva que el usuario ya tiene sigue marcada y se envía (el backend la acepta si hay otra activa)', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /admin/usuarios': lista([{ ...vet, sedes: ['s-1', 's-2'] }]),
      'PUT /admin/usuarios/u-2': { status: 200, body: { ...vet, version: 6 } },
    });
    renderizarApp('/usuarios', sesionDePrueba());
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Editar Luis Vet' }));
    await u.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar usuario' }),
    );
    await screen.findByText(/Usuario actualizado/);
    expect(llamadas.find((l) => l.method === 'PUT')!.body).toEqual({
      nombre: 'Luis Vet',
      roles: ['VETERINARIO'],
      sedes: ['s-1', 's-2'],
      tarjetaProfesional: 'TP-1',
      version: 5,
    });
  });
});
