// Feature M0-004
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const sedes = { status: 200, body: { items: [{ sedeId: 's-1', nombre: 'Centro', activa: true, version: 1 }, { sedeId: 's-2', nombre: 'Norte', activa: false, version: 1 }] } };
const vet = { usuarioId: 'u-2', nombre: 'Luis Vet', email: 'luis@x.co', roles: ['VETERINARIO'], sedes: ['s-1'], tarjetaProfesional: 'TP-1', activo: true, version: 5 };
const lista = (items: unknown[]) => ({ status: 200, body: { items, pagina: 1, tamanoPagina: 20, total: items.length } });
const base = { 'GET /api/clinica': { status: 200, body: { nombreComercial: 'P', plan: 'PRO' } }, 'GET /admin/sedes': sedes };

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
    const llamadas = instalarFetch({ ...base, 'GET /admin/usuarios': lista([]), 'POST /admin/usuarios': { status: 201, body: { usuarioId: 'u-9', contrasenaTemporal: 'Tmp-abcdefghij12' } } });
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
    expect(llamadas.find((l) => l.method === 'POST')!.body).toEqual({ nombre: 'Luis Vet', email: 'luis@x.co', roles: ['VETERINARIO'], sedes: ['s-1'], tarjetaProfesional: 'TP-77' });
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain('Tmp-abcdefghij12');
  });

  it('desactivar pide confirmación y ULTIMO_ADMINISTRADOR se muestra tal cual', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /admin/usuarios': lista([{ ...vet, roles: ['ADMIN_CLINICA'] }]),
      'PATCH /admin/usuarios/u-2/estado': error(409, 'ULTIMO_ADMINISTRADOR', 'La clínica debe conservar al menos un administrador activo.'),
    });
    renderizarApp('/usuarios', sesionDePrueba());
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Desactivar Luis Vet' }));
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar usuario' }));
    expect(await screen.findByText('La clínica debe conservar al menos un administrador activo.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'PATCH')!.body).toEqual({ activo: false, version: 5 });
  });

  it('restablecer contraseña muestra la temporal una sola vez', async () => {
    instalarFetch({ ...base, 'GET /admin/usuarios': lista([vet]), 'POST /admin/usuarios/u-2/restablecer-contrasena': { status: 200, body: { contrasenaTemporal: 'Nueva-Temp-9876' } } });
    renderizarApp('/usuarios', sesionDePrueba());
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Restablecer contraseña de Luis Vet' }));
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Restablecer contraseña' }));
    expect(await screen.findByText('Nueva-Temp-9876')).toBeInTheDocument();
  });

  it('editar con conflicto de versión muestra el mensaje y recarga la lista', async () => {
    let cargas = 0;
    instalarFetch({
      ...base,
      'GET /admin/usuarios': () => { cargas += 1; return lista([vet]); },
      'PUT /admin/usuarios/u-2': error(409, 'VERSION_EN_CONFLICTO', 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.'),
    });
    renderizarApp('/usuarios', sesionDePrueba());
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Editar Luis Vet' }));
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar usuario' }));
    expect(await screen.findByText('Otra persona modificó el recurso; recárguelo y vuelva a intentar.')).toBeInTheDocument();
    expect(cargas).toBe(2);
  });
});
