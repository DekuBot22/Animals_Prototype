// Feature M0-001
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { navegador, urlAutorizar } from '../../lib/sso';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const usuario = {
  usuarioId: 'u-1',
  nombre: 'Ana Admin',
  clinicaId: 'c-1',
  roles: ['ADMIN_CLINICA'],
  sedes: ['s-1'],
  debeCambiarContrasena: false,
};
const login = (debe = false) => ({
  status: 200,
  body: {
    tokenAcceso: 'tok',
    tipo: 'Bearer',
    expiraEn: 3600,
    usuario: { ...usuario, debeCambiarContrasena: debe },
  },
});
const yo = (debe = false) => ({
  status: 200,
  body: {
    ...usuario,
    email: 'ana@clinica.co',
    zonaHoraria: 'America/Bogota',
    debeCambiarContrasena: debe,
  },
});

async function escribirCredenciales(contrasena = 'secreta123') {
  const u = userEvent.setup();
  await u.type(screen.getByLabelText(/Correo/), 'ana@clinica.co');
  await u.type(screen.getByLabelText(/^Contraseña/), contrasena);
  await u.click(screen.getByRole('button', { name: 'Ingresar' }));
  return u;
}

describe('Inicio de sesión (M0-001)', () => {
  it('inicia sesión, guarda la sesión sin la contraseña y entra a la pantalla del rol', async () => {
    const llamadas = instalarFetch({
      'POST /auth/login': login(),
      'GET /auth/yo': yo(),
      'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'BASICO' } },
      'GET /admin/clinica': {
        status: 200,
        body: { nombreComercial: 'Patitas', zonaHoraria: 'America/Bogota', version: 1 },
      },
      'GET /admin/sedes': { status: 200, body: { items: [] } },
    });
    renderizarApp('/login');
    await escribirCredenciales();
    expect(await screen.findByRole('heading', { name: 'Mi clínica y sedes' })).toBeInTheDocument();
    expect(llamadas[0].body).toEqual({ email: 'ana@clinica.co', contrasena: 'secreta123' });
    expect(sessionStorage.getItem('vet.m0.sesion')).not.toContain('secreta123');
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain('secreta123');
  });

  it('muestra el mensaje del backend tal cual cuando las credenciales fallan', async () => {
    instalarFetch({
      'POST /auth/login': error(
        401,
        'CREDENCIALES_INVALIDAS',
        'Correo o contraseña incorrectos (no se dice cuál de los dos).',
      ),
    });
    renderizarApp('/login');
    await escribirCredenciales();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Correo o contraseña incorrectos (no se dice cuál de los dos).',
    );
  });

  it('valida los campos antes de enviar', async () => {
    const llamadas = instalarFetch({});
    renderizarApp('/login');
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(screen.getByText('Escriba su correo.')).toBeInTheDocument();
    expect(llamadas).toHaveLength(0);
  });

  it('con contraseña temporal obliga a cambiarla y luego sigue', async () => {
    let debe = true;
    const llamadas = instalarFetch({
      'POST /auth/login': login(true),
      'GET /auth/yo': () => yo(debe),
      'POST /auth/cambiar-contrasena': () => {
        debe = false;
        return { status: 204 };
      },
      'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'BASICO' } },
      'GET /admin/clinica': {
        status: 200,
        body: { nombreComercial: 'Patitas', zonaHoraria: 'America/Bogota', version: 1 },
      },
      'GET /admin/sedes': { status: 200, body: { items: [] } },
    });
    renderizarApp('/login');
    const u = await escribirCredenciales('temporal1234');
    expect(
      await screen.findByRole('heading', { name: 'Cambio de contraseña' }),
    ).toBeInTheDocument();

    await u.type(screen.getByLabelText(/^Contraseña actual/), 'temporal1234');
    await u.type(screen.getByLabelText(/^Contraseña nueva/), 'corta');
    await u.type(screen.getByLabelText(/^Confirmar/), 'otra');
    await u.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    expect(
      screen.getByText('La contraseña debe tener al menos 10 caracteres, una letra y un número.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('La confirmación no coincide con la contraseña nueva.'),
    ).toBeInTheDocument();

    await u.clear(screen.getByLabelText(/^Contraseña nueva/));
    await u.clear(screen.getByLabelText(/^Confirmar/));
    await u.type(screen.getByLabelText(/^Contraseña nueva/), 'ClaveNueva2026');
    await u.type(screen.getByLabelText(/^Confirmar/), 'ClaveNueva2026');
    await u.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

    expect(await screen.findByRole('heading', { name: 'Mi clínica y sedes' })).toBeInTheDocument();
    expect(llamadas.find((l) => l.path === '/auth/cambiar-contrasena')?.body).toEqual({
      contrasenaActual: 'temporal1234',
      contrasenaNueva: 'ClaveNueva2026',
    });
  });

  it('SSO: tras iniciar sesión con volverA pasa por /auth/autorizar', async () => {
    const ir = vi.spyOn(navegador, 'ir').mockImplementation(() => undefined);
    instalarFetch({ 'POST /auth/login': login(), 'GET /auth/yo': yo() });
    renderizarApp('/login?volverA=' + encodeURIComponent('http://localhost:5171/atenciones'));
    await escribirCredenciales();
    await waitFor(() =>
      expect(ir).toHaveBeenCalledWith(urlAutorizar('http://localhost:5171/atenciones')),
    );
    expect(await screen.findByText('Entrando a la aplicación…')).toBeInTheDocument();
  });

  it('SSO: si M0 devuelve al usuario al login, no entra en bucle y pide credenciales', async () => {
    const ir = vi.spyOn(navegador, 'ir').mockImplementation(() => undefined);
    instalarFetch({ 'POST /auth/cerrar-sesion': { status: 204 } });
    const destino = 'http://localhost:5171/atenciones';
    sessionStorage.setItem(
      'vet.m0.sso.intento',
      JSON.stringify({ volverA: destino, en: Date.now() }),
    );
    renderizarApp('/login?volverA=' + encodeURIComponent(destino), sesionDePrueba());
    expect(await screen.findByText('Vuelva a iniciar sesión')).toBeInTheDocument();
    expect(ir).not.toHaveBeenCalled();
  });

  it('ignora un volverA que no es una URL', async () => {
    renderizarApp('/login?volverA=javascript:alert(1)');
    expect(await screen.findByText('Dirección de retorno no válida')).toBeInTheDocument();
  });
});
