// Feature M3-001
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const RUTA = '/configuracion/facturacion';
const SIN_EMISOR = error(
  404,
  'CONFIGURACION_FISCAL_NO_ENCONTRADA',
  'La clínica aún no tiene datos del emisor configurados.',
);
const EMISOR = {
  razonSocial: 'Clínica Patitas',
  nit: '800197268',
  digitoVerificacion: '4',
  direccion: 'Calle 1',
  ciudad: 'Bogotá',
  telefono: '6015550100',
  email: 'facturacion@patitas.example',
  ambiente: 'PRUEBAS',
  responsableIva: true,
  facturacionElectronicaActiva: false,
  version: 1,
};
const TARIFAS = [
  { categoria: 'GENERAL', porcentaje: '19.00', vigenteDesde: '2026-12-31' },
  { categoria: 'REDUCIDA', porcentaje: '5.00', vigenteDesde: '2026-12-31' },
];
const RUTAS = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
  'GET /admin/configuracion-fiscal': { status: 200, body: EMISOR },
  'GET /admin/impuestos': { status: 200, body: { items: TARIFAS } },
  'GET /admin/numeraciones': { status: 200, body: { items: [] } },
};

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('Impuestos y facturación', () => {
  it('administra un emisor nuevo: el 404 abre el formulario vacío y la creación omite version', async () => {
    let creado = false;
    const llamadas = instalarFetch({
      ...RUTAS,
      'GET /admin/configuracion-fiscal': () =>
        creado ? { status: 200, body: EMISOR } : SIN_EMISOR,
      'PUT /admin/configuracion-fiscal': () => {
        creado = true;
        return { status: 200, body: EMISOR };
      },
    });
    renderizarApp(RUTA, sesionDePrueba());
    expect(await screen.findByText('Aún no hay datos del emisor')).toBeInTheDocument();
    const campos = {
      'Razón social': EMISOR.razonSocial,
      NIT: EMISOR.nit,
      'Dígito de verificación': EMISOR.digitoVerificacion,
      Dirección: EMISOR.direccion,
      Ciudad: EMISOR.ciudad,
      Teléfono: EMISOR.telefono,
      'Correo electrónico': EMISOR.email,
    };
    for (const [etiqueta, value] of Object.entries(campos)) {
      fireEvent.change(screen.getByLabelText(new RegExp(`^${etiqueta}`)), { target: { value } });
    }
    fireEvent.click(screen.getByLabelText('Responsable de IVA'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar emisor' }));
    expect(await screen.findByText('Datos del emisor guardados.')).toBeInTheDocument();
    const put = llamadas.find(({ method }) => method === 'PUT');
    expect(put?.body).toMatchObject({ nit: EMISOR.nit, responsableIva: true });
    expect(put?.body).not.toHaveProperty('version');
  });

  it('Conflicto de versión: muestra el mensaje y recarga el emisor antes de reintentar', async () => {
    let version = 1;
    const llamadas = instalarFetch({
      ...RUTAS,
      'GET /admin/configuracion-fiscal': () => ({
        status: 200,
        body: {
          ...EMISOR,
          version,
          razonSocial: version === 1 ? EMISOR.razonSocial : 'Emisor actualizado',
        },
      }),
      'PUT /admin/configuracion-fiscal': ({ body }) => {
        if (body.version === 1) {
          version = 2;
          return error(
            409,
            'VERSION_EN_CONFLICTO',
            'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
          );
        }
        return { status: 200, body };
      },
    });
    renderizarApp(RUTA, sesionDePrueba());
    const guardar = await screen.findByRole('button', { name: 'Guardar emisor' });
    fireEvent.change(screen.getByLabelText(/^Razón social/), {
      target: { value: 'Edición local' },
    });
    fireEvent.click(guardar);
    expect(
      await screen.findByText('Otra persona modificó el recurso; recárguelo y vuelva a intentar.'),
    ).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Emisor actualizado')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar emisor' }));
    await waitFor(() =>
      expect(
        llamadas.filter(({ method }) => method === 'PUT').map(({ body }) => body.version),
      ).toEqual([1, 2]),
    );
  });

  it('un 404 ajeno a la configuración muestra el error de carga del emisor', async () => {
    instalarFetch({
      ...RUTAS,
      'GET /admin/configuracion-fiscal': error(404, 'RUTA_NO_ENCONTRADA', 'Ruta no encontrada.'),
    });
    renderizarApp(RUTA, sesionDePrueba());
    expect(await screen.findByText('Ruta no encontrada.')).toBeInTheDocument();
    expect(screen.queryByText('Aún no hay datos del emisor')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar emisor' })).not.toBeInTheDocument();
  });

  it.each([
    ['PUT /admin/configuracion-fiscal', 'Guardar emisor', 'razonSocial', /^Razón social/],
    ['POST /admin/impuestos', 'Programar tarifa', 'porcentaje', /^Porcentaje/],
    [
      'POST /admin/numeraciones',
      'Registrar numeración',
      'numeroResolucion',
      /^Número de resolución/,
    ],
  ] as const)(
    'DATOS_INVALIDOS en %s marca el campo indicado',
    async (ruta, accion, campo, etiqueta) => {
      const problema = 'Corrija el valor de este campo.';
      instalarFetch({
        ...RUTAS,
        [ruta]: error(400, 'DATOS_INVALIDOS', 'Revise los campos marcados.', [{ campo, problema }]),
      });
      renderizarApp(RUTA, sesionDePrueba());
      const boton = await screen.findByRole('button', { name: accion });
      const formulario = boton.closest('form');
      if (!formulario) throw new Error('No se encontró el formulario.');
      fireEvent.submit(formulario);
      expect(await screen.findByText(problema)).toBeInTheDocument();
      const control = screen.getByLabelText(etiqueta);
      expect(control).toHaveAttribute('aria-invalid', 'true');
      expect(control).toHaveAccessibleDescription(problema);
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(1);
    },
  );

  it('Tarifas: conserva el día de calendario y envía porcentaje como texto decimal', async () => {
    const llamadas = instalarFetch({
      ...RUTAS,
      'POST /admin/impuestos': { status: 201 },
    });
    renderizarApp(RUTA, sesionDePrueba({ zonaHoraria: 'Pacific/Honolulu' }));
    const tabla = await screen.findByRole('table', { name: 'Tarifas de IVA' });
    expect(within(tabla).getAllByText('31 dic 2026')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText(/^Porcentaje/), { target: { value: '20,50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Programar tarifa' }));
    expect(await screen.findByText('Tarifa guardada.')).toBeInTheDocument();
    expect(
      llamadas.find(({ method, path }) => method === 'POST' && path === '/admin/impuestos')?.body
        .porcentaje,
    ).toBe('20.50');
  });

  it('Numeración de Nota crédito: envía prefijo y rango con los campos de Factura ausentes', async () => {
    const llamadas = instalarFetch({ ...RUTAS, 'POST /admin/numeraciones': { status: 201 } });
    renderizarApp(RUTA, sesionDePrueba());
    await screen.findByText('Sin numeraciones registradas');
    fireEvent.change(screen.getByLabelText(/^Tipo de documento/), {
      target: { value: 'NOTA_CREDITO' },
    });
    fireEvent.change(screen.getByLabelText(/^Prefijo/), { target: { value: 'NC' } });
    fireEvent.change(screen.getByLabelText(/^Rango desde/), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/^Rango hasta/), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar numeración' }));
    expect(await screen.findByText('Numeración registrada.')).toBeInTheDocument();
    expect(llamadas.find(({ method }) => method === 'POST')?.body).toEqual({
      tipoDocumento: 'NOTA_CREDITO',
      prefijo: 'NC',
      rangoDesde: 1,
      rangoHasta: 50,
    });
  });

  it('Recepcionista: no ve el menú ni abre la ruta administrativa', async () => {
    const llamadas = instalarFetch(RUTAS);
    renderizarApp(RUTA, sesionDePrueba({ roles: ['RECEPCIONISTA'] }));
    expect(await screen.findByText('Sin pantallas en Facturación')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Impuestos y facturación' })).not.toBeInTheDocument();
    expect(llamadas.some(({ path }) => path.startsWith('/admin/'))).toBe(false);
  });
});
