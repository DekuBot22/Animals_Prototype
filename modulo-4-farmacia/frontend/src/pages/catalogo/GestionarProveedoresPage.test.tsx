// Feature M4-001
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProveedorApi } from '../../api/proveedores';
import {
  error,
  instalarFetch,
  renderizarApp,
  sesionDePrueba,
  type PeticionFalsa,
  type Ruta,
} from '../../test/helpers';
import { validarProveedor } from './FormularioDeProveedor';

const base: Record<string, Ruta> = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
};

const caribe: ProveedorApi = {
  proveedorId: 'p-1',
  nit: '900123456',
  digitoVerificacion: '8',
  razonSocial: 'Distribuidora del Caribe',
  contacto: 'Marta Gómez',
  email: 'pedidos@proveedor.example',
  telefono: '3001234567',
  direccion: null,
  ciudad: 'Santa Marta',
  diasEntrega: 3,
  activo: true,
  version: 2,
  actualizadoEn: '2026-12-04T10:30:00-05:00',
};
const andinos: ProveedorApi = {
  ...caribe,
  proveedorId: 'p-2',
  nit: '800197268',
  digitoVerificacion: '4',
  razonSocial: 'Laboratorios Andinos',
  email: null,
  activo: false,
  version: 1,
};

const pagina = (items: ProveedorApi[]) => ({
  status: 200,
  body: { items, pagina: 1, tamanoPagina: 20, total: items.length },
});

const abrir = () => renderizarApp('/configuracion/proveedores', sesionDePrueba());

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('pantalla «Proveedores»', () => {
  it('muestra el estado de carga y luego la tabla con NIT con guion, estado y la fecha en la zona de la clínica', async () => {
    instalarFetch({ ...base, 'GET /api/proveedores': pagina([caribe, andinos]) });
    abrir();
    expect(screen.getByText('Cargando proveedores…')).toBeInTheDocument();
    const tabla = await screen.findByRole('table', { name: 'Proveedores' });
    const filas = within(tabla).getAllByRole('row');
    expect(within(filas[1]).getByText('900123456-8')).toBeInTheDocument();
    expect(within(filas[1]).getByText('Activo')).toBeInTheDocument();
    expect(within(filas[1]).getByText('04 dic 2026 · 10:30')).toBeInTheDocument();
    expect(within(filas[2]).getByText('Inactivo')).toBeInTheDocument();
    expect(within(filas[2]).getByText('Sin correo')).toBeInTheDocument();
    expect(
      within(filas[2]).getByRole('button', { name: 'Reactivar Laboratorios Andinos' }),
    ).toBeInTheDocument();
  });

  it('sin proveedores muestra el estado vacío con la invitación a registrar el primero', async () => {
    instalarFetch({ ...base, 'GET /api/proveedores': pagina([]) });
    abrir();
    expect(await screen.findByText('Todavía no hay proveedores')).toBeInTheDocument();
  });

  it('si la carga falla muestra el mensaje legible del servidor y permite reintentar', async () => {
    let intentos = 0;
    instalarFetch({
      ...base,
      'GET /api/proveedores': () => {
        intentos += 1;
        return intentos === 1
          ? error(
              403,
              'PROHIBIDO',
              'El rol del usuario no permite esta operación o el recurso no le corresponde.',
            )
          : pagina([caribe]);
      },
    });
    abrir();
    expect(
      await screen.findByText(/El rol del usuario no permite esta operación/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByText('Distribuidora del Caribe')).toBeInTheDocument();
  });

  it('busca y filtra por estado enviando q y activo al backend, y sin resultados lo dice', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/proveedores': (p: PeticionFalsa) =>
        p.query.get('q') === 'nada' ? pagina([]) : pagina([caribe]),
    });
    abrir();
    await screen.findByText('Distribuidora del Caribe');
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'inactivos');
    await waitFor(() =>
      expect(
        llamadas
          .filter((l) => l.path === '/api/proveedores')
          .pop()!
          .query.get('activo'),
      ).toBe('false'),
    );
    await userEvent.type(screen.getByLabelText('Buscar por razón social, contacto o NIT'), 'nada');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByText('Ningún proveedor coincide')).toBeInTheDocument();
    const ultima = llamadas.filter((l) => l.path === '/api/proveedores').pop()!;
    expect(ultima.query.get('q')).toBe('nada');
  });

  it('Crear: valida en pantalla, envía el NIT sin puntos y los opcionales vacíos como nulos, y avisa', async () => {
    let lista = [caribe];
    const llamadas = instalarFetch({
      ...base,
      'GET /api/proveedores': () => pagina(lista),
      'POST /admin/proveedores': () => {
        lista = [...lista, andinos];
        return { status: 201, body: { proveedorId: 'p-2', version: 1 } };
      },
    });
    abrir();
    await screen.findByText('Distribuidora del Caribe');
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo proveedor' }));
    const dialogo = screen.getByRole('dialog');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar proveedor' }));
    expect(
      within(dialogo).getByText('Escriba de 5 a 15 dígitos, sin el dígito de verificación.'),
    ).toBeInTheDocument();
    expect(within(dialogo).getByText('Escriba la razón social.')).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);

    await userEvent.type(within(dialogo).getByLabelText(/^NIT/), '800.197.268');
    await userEvent.type(within(dialogo).getByLabelText(/Dígito de verificación/), '4');
    await userEvent.type(within(dialogo).getByLabelText(/Razón social/), ' Laboratorios Andinos ');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar proveedor' }));

    expect(await screen.findByText('Proveedor creado.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'POST')!.body).toEqual({
      nit: '800197268',
      digitoVerificacion: '4',
      razonSocial: 'Laboratorios Andinos',
      contacto: null,
      email: null,
      telefono: null,
      direccion: null,
      ciudad: null,
      diasEntrega: null,
    });
    expect(await screen.findByText('Laboratorios Andinos')).toBeInTheDocument();
  });

  it('NIT inválido y NIT repetido: muestran el mensaje del servidor y marcan el campo, sin cerrar la ventana', async () => {
    let respuesta = error(
      400,
      'NIT_INVALIDO',
      'El NIT o su dígito de verificación no son válidos.',
    );
    instalarFetch({
      ...base,
      'GET /api/proveedores': pagina([]),
      'POST /admin/proveedores': () => respuesta,
    });
    abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo proveedor' }));
    const dialogo = screen.getByRole('dialog');
    await userEvent.type(within(dialogo).getByLabelText(/^NIT/), '900123456');
    await userEvent.type(within(dialogo).getByLabelText(/Dígito de verificación/), '1');
    await userEvent.type(within(dialogo).getByLabelText(/Razón social/), 'X');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar proveedor' }));
    expect(
      await within(dialogo).findByText('El NIT o su dígito de verificación no son válidos.'),
    ).toBeInTheDocument();
    expect(within(dialogo).getByText('El dígito no corresponde a este NIT.')).toBeInTheDocument();

    respuesta = error(409, 'PROVEEDOR_DUPLICADO', 'Ya existe un proveedor con ese NIT.');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar proveedor' }));
    expect(
      await within(dialogo).findByText('Ya existe un proveedor con ese NIT.'),
    ).toBeInTheDocument();
    expect(within(dialogo).getByText('Ya existe un proveedor con este NIT.')).toBeInTheDocument();
  });

  it('Editar: parte de los datos actuales y envía activo y la versión leída', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/proveedores': pagina([caribe]),
      'PUT /admin/proveedores/p-1': { status: 200, body: { ...caribe, version: 3 } },
    });
    abrir();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Editar Distribuidora del Caribe' }),
    );
    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByLabelText(/^NIT/)).toHaveValue('900123456');
    const ciudad = within(dialogo).getByLabelText('Ciudad');
    await userEvent.clear(ciudad);
    await userEvent.type(ciudad, 'Barranquilla');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar proveedor' }));
    expect(await screen.findByText('Proveedor actualizado.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'PUT')!.body).toMatchObject({
      ciudad: 'Barranquilla',
      activo: true,
      version: 2,
      nit: '900123456',
    });
  });

  it('Inactivar: pide confirmación, envía activo falso y avisa; cancelar no envía nada', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/proveedores': pagina([caribe]),
      'PUT /admin/proveedores/p-1': { status: 200, body: { ...caribe, activo: false, version: 3 } },
    });
    abrir();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Inactivar Distribuidora del Caribe' }),
    );
    const dialogo = screen.getByRole('dialog');
    expect(
      within(dialogo).getByText(/no se ofrece para entradas ni órdenes de compra nuevas/),
    ).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(llamadas.some((l) => l.method === 'PUT')).toBe(false);

    await userEvent.click(
      screen.getByRole('button', { name: 'Inactivar Distribuidora del Caribe' }),
    );
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Inactivar proveedor' }),
    );
    expect(
      await screen.findByText('Proveedor «Distribuidora del Caribe» inactivado.'),
    ).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'PUT')!.body).toMatchObject({
      activo: false,
      version: 2,
    });
  });

  it('Reactivar: envía activo verdadero', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/proveedores': pagina([andinos]),
      'PUT /admin/proveedores/p-2': { status: 200, body: { ...andinos, activo: true, version: 2 } },
    });
    abrir();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Reactivar Laboratorios Andinos' }),
    );
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Reactivar proveedor' }),
    );
    expect(
      await screen.findByText('Proveedor «Laboratorios Andinos» reactivado.'),
    ).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'PUT')!.body).toMatchObject({
      activo: true,
      version: 1,
    });
  });

  it('VERSION_EN_CONFLICTO: cierra la ventana, muestra el aviso del servidor y vuelve a leer la lista', async () => {
    let lecturas = 0;
    instalarFetch({
      ...base,
      'GET /api/proveedores': () => {
        lecturas += 1;
        return pagina([lecturas === 1 ? caribe : { ...caribe, version: 3, ciudad: 'Cali' }]);
      },
      'PUT /admin/proveedores/p-1': error(
        409,
        'VERSION_EN_CONFLICTO',
        'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
      ),
    });
    abrir();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Inactivar Distribuidora del Caribe' }),
    );
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Inactivar proveedor' }),
    );
    expect(
      await screen.findByText('Otra persona modificó el recurso; recárguelo y vuelva a intentar.'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Cali')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(lecturas).toBe(2);
  });

  it('un error al cambiar el estado se muestra con su mensaje legible', async () => {
    instalarFetch({
      ...base,
      'GET /api/proveedores': pagina([caribe]),
      'PUT /admin/proveedores/p-1': error(
        400,
        'NIT_INVALIDO',
        'El NIT o su dígito de verificación no son válidos.',
      ),
    });
    abrir();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Inactivar Distribuidora del Caribe' }),
    );
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Inactivar proveedor' }),
    );
    expect(await screen.findByText('No se pudo completar la acción')).toBeInTheDocument();
    expect(
      screen.getByText('El NIT o su dígito de verificación no son válidos.'),
    ).toBeInTheDocument();
  });
});

describe('validarProveedor', () => {
  const ok = {
    nit: '900.123.456',
    digitoVerificacion: '8',
    razonSocial: 'X',
    contacto: '',
    email: '',
    telefono: '',
    direccion: '',
    ciudad: '',
    diasEntrega: '',
  };
  it('acepta lo mínimo y rechaza correo, teléfono y días mal escritos', () => {
    expect(validarProveedor(ok)).toEqual({});
    expect(
      Object.keys(
        validarProveedor({
          ...ok,
          email: 'a@',
          telefono: '12',
          diasEntrega: '400',
          digitoVerificacion: '',
        }),
      ).sort(),
    ).toEqual(['diasEntrega', 'digitoVerificacion', 'email', 'telefono']);
  });
});
