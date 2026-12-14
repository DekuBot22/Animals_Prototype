// Feature M1-002
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  error,
  instalarFetch,
  renderizarApp,
  sesionDePrueba,
  type PeticionFalsa,
} from '../../test/helpers';
import { validarServicio } from './FormularioDeServicio';
import { describirCambioPorTamano } from './HistorialDePrecios';

const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
};
const servicio = (servicioId: string, codigo: string, extra: Record<string, unknown> = {}) => ({
  servicioId,
  codigo,
  nombre: `Servicio ${codigo}`,
  categoria: 'CONSULTA',
  duracionMin: 30,
  agendable: true,
  requiereConsentimiento: false,
  precioBase: '60000.00',
  preciosPorTamano: {},
  categoriaImpuesto: 'GENERAL',
  activo: true,
  archivadoEn: null,
  version: 3,
  actualizadoEn: '2026-11-30T20:30:00-05:00',
  ...extra,
});
const consulta = servicio('s-1', 'CONS-GEN', { nombre: 'Consulta general' });
const bano = servicio('s-2', 'BANO', {
  nombre: 'Baño',
  categoria: 'PELUQUERIA',
  precioBase: '50000.00',
  preciosPorTamano: { PEQUENO: '40000.00', GRANDE: '70000.50' },
  categoriaImpuesto: 'EXENTO',
  version: 1,
});
const viejo = servicio('s-3', 'VIEJO', { activo: false, archivadoEn: '2026-11-01T10:00:00-05:00' });
const pagina = (items: unknown[], extra: object = {}) => ({
  status: 200,
  body: { items, pagina: 1, tamanoPagina: 20, total: items.length, ...extra },
});
const rutas = (extra: Record<string, any> = {}) => ({
  ...base,
  'GET /admin/servicios': pagina([consulta, bano]),
  ...extra,
});
const abrir = (sesion = sesionDePrueba()) => renderizarApp('/configuracion/servicios', sesion);
const dialogo = () => screen.getByRole('dialog');

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('Servicios y tarifas: lista y estados', () => {
  it('muestra el catálogo con precios en pesos, precios por tamaño, impuesto y estado', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    const tabla = await screen.findByRole('table', { name: 'Servicios' });
    expect(screen.getByRole('heading', { name: 'Servicios y tarifas' })).toBeInTheDocument();
    const fila = within(tabla).getByText('Consulta general').closest('tr')!;
    expect(within(fila).getByText('CONS-GEN')).toBeInTheDocument();
    expect(within(fila).getByText('30 min')).toBeInTheDocument();
    expect(within(fila).getByText('$ 60.000')).toBeInTheDocument();
    expect(within(fila).getByText('General')).toBeInTheDocument();
    expect(within(fila).getByText('Activo')).toBeInTheDocument();
    const filaBano = within(tabla).getByText('Baño').closest('tr')!;
    expect(within(filaBano).getByText('Pequeño: $ 40.000')).toBeInTheDocument();
    expect(within(filaBano).getByText('Grande: $ 70.000,50')).toBeInTheDocument();
    expect(within(filaBano).getByText('Exento')).toBeInTheDocument();
    const lista = llamadas.find((l) => l.path === '/admin/servicios')!;
    expect(lista.query.get('incluirArchivados')).toBeNull();
    expect(lista.query.get('tamanoPagina')).toBe('20');
  });

  it('muestra el estado de carga y luego el vacío', async () => {
    instalarFetch(rutas({ 'GET /admin/servicios': pagina([]) }));
    abrir();
    expect(screen.getByText('Cargando servicios…')).toBeInTheDocument();
    expect(await screen.findByText('Todavía no hay servicios')).toBeInTheDocument();
  });

  it('un error de carga se explica y se puede reintentar', async () => {
    let intento = 0;
    instalarFetch(
      rutas({
        'GET /admin/servicios': () =>
          ++intento === 1 ? error(500, 'ERROR_INTERNO', 'Falló el servidor.') : pagina([consulta]),
      }),
    );
    abrir();
    expect(await screen.findByText('Falló el servidor.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('table', { name: 'Servicios' })).toBeInTheDocument();
  });

  it('los filtros llegan al servidor y un resultado vacío con filtros se explica distinto', async () => {
    const llamadas = instalarFetch(
      rutas({
        'GET /admin/servicios': (p: PeticionFalsa) =>
          p.query.get('q') === 'zzz' ? pagina([]) : pagina([consulta, bano, viejo]),
      }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Servicios' });
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'PELUQUERIA');
    await waitFor(() => expect(llamadas.at(-1)!.query.get('categoria')).toBe('PELUQUERIA'));
    await userEvent.click(screen.getByLabelText('Mostrar archivados'));
    await waitFor(() => expect(llamadas.at(-1)!.query.get('incluirArchivados')).toBe('true'));
    await userEvent.type(screen.getByLabelText('Buscar por código o nombre'), 'zzz');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByText('Ningún servicio coincide')).toBeInTheDocument();
    expect(llamadas.at(-1)!.query.get('q')).toBe('zzz');
  });

  it('un servicio archivado se ve apagado y sin acciones', async () => {
    instalarFetch(rutas({ 'GET /admin/servicios': pagina([consulta, viejo]) }));
    abrir();
    const fila = (await screen.findByText('Servicio VIEJO')).closest('tr')!;
    expect(within(fila).getByText('Archivado')).toBeInTheDocument();
    expect(within(fila).queryByRole('button')).toBeNull();
  });

  it('pagina: pide la página siguiente', async () => {
    const llamadas = instalarFetch(
      rutas({
        'GET /admin/servicios': (p: PeticionFalsa) =>
          p.query.get('pagina') === '2'
            ? pagina([bano], { pagina: 2, total: 21 })
            : pagina([consulta], { total: 21 }),
      }),
    );
    abrir();
    await screen.findByText('Consulta general');
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await screen.findByText('Baño')).toBeInTheDocument();
    expect(llamadas.at(-1)!.query.get('pagina')).toBe('2');
  });
});

describe('US1 · Crear y editar servicios', () => {
  it('Crear servicio: envía los datos con el importe como texto, sin precios por tamaño vacíos, y recarga', async () => {
    const llamadas = instalarFetch(
      rutas({ 'POST /admin/servicios': { status: 201, body: servicio('s-9', 'CONS-GEN') } }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Servicios' });
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo servicio' }));
    const d = within(dialogo());
    await userEvent.type(d.getByLabelText(/Código/), 'cons-gen');
    await userEvent.type(d.getByLabelText(/^Nombre/), '  Consulta general ');
    await userEvent.clear(d.getByLabelText(/Duración/));
    await userEvent.type(d.getByLabelText(/Duración/), '30');
    await userEvent.type(d.getByLabelText(/Precio base/), '60000');
    await userEvent.type(d.getByLabelText('Precio grande'), '70000.5');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar servicio' }));
    expect(await screen.findByText('Servicio creado.')).toBeInTheDocument();
    const envio = llamadas.find((l) => l.method === 'POST' && l.path === '/admin/servicios')!;
    expect(envio.body).toEqual({
      codigo: 'CONS-GEN',
      nombre: 'Consulta general',
      categoria: 'CONSULTA',
      duracionMin: 30,
      agendable: true,
      requiereConsentimiento: false,
      precioBase: '60000',
      preciosPorTamano: { GRANDE: '70000.5' },
      categoriaImpuesto: 'GENERAL',
    });
    expect(typeof envio.body.precioBase).toBe('string');
    expect(
      llamadas.filter((l) => l.method === 'GET' && l.path === '/admin/servicios'),
    ).toHaveLength(2);
  });

  it('Un servicio de cirugía nace marcado como «requiere consentimiento»; se puede cambiar', async () => {
    const llamadas = instalarFetch(
      rutas({ 'POST /admin/servicios': { status: 201, body: servicio('s-9', 'CIR-01') } }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Servicios' });
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo servicio' }));
    const d = within(dialogo());
    const consentimiento = d.getByLabelText('Requiere consentimiento informado');
    expect(consentimiento).not.toBeChecked();
    await userEvent.selectOptions(d.getByLabelText(/^Categoría(?! de impuesto)/), 'CIRUGIA');
    expect(consentimiento).toBeChecked();
    await userEvent.click(consentimiento);
    expect(consentimiento).not.toBeChecked();
    // Ya lo tocó: cambiar la categoría no lo vuelve a marcar.
    await userEvent.selectOptions(d.getByLabelText(/^Categoría(?! de impuesto)/), 'PROCEDIMIENTO');
    await userEvent.selectOptions(d.getByLabelText(/^Categoría(?! de impuesto)/), 'CIRUGIA');
    expect(consentimiento).not.toBeChecked();
    await userEvent.type(d.getByLabelText(/Código/), 'CIR-01');
    await userEvent.type(d.getByLabelText(/^Nombre/), 'Esterilización');
    await userEvent.type(d.getByLabelText(/Precio base/), '0');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar servicio' }));
    await screen.findByText('Servicio creado.');
    const envio = llamadas.find((l) => l.method === 'POST')!;
    expect(envio.body).toMatchObject({
      categoria: 'CIRUGIA',
      requiereConsentimiento: false,
      precioBase: '0',
    });
  });

  it('Código repetido: muestra «Ya existe un servicio con ese código» y deja la ventana abierta', async () => {
    instalarFetch(
      rutas({
        'POST /admin/servicios': error(
          409,
          'CODIGO_SERVICIO_DUPLICADO',
          'Ya existe un servicio con ese código.',
        ),
      }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Servicios' });
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo servicio' }));
    const d = within(dialogo());
    await userEvent.type(d.getByLabelText(/Código/), 'CONS-GEN');
    await userEvent.type(d.getByLabelText(/^Nombre/), 'Otra');
    await userEvent.type(d.getByLabelText(/Precio base/), '1000');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar servicio' }));
    expect(await screen.findByText('Ya existe un servicio con ese código.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar servicio' })).toBeInTheDocument();
  });

  it('los datos inválidos se marcan en cada campo sin llamar al servidor', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    await screen.findByRole('table', { name: 'Servicios' });
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo servicio' }));
    const d = within(dialogo());
    await userEvent.type(d.getByLabelText(/Código/), 'a');
    await userEvent.clear(d.getByLabelText(/Duración/));
    await userEvent.type(d.getByLabelText(/Duración/), '7');
    await userEvent.type(d.getByLabelText(/Precio base/), '10.123');
    await userEvent.type(d.getByLabelText('Precio mediano'), '-5');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar servicio' }));
    expect(
      await screen.findByText(/de 2 a 20 letras mayúsculas, dígitos o guiones/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Escriba el nombre del servicio.')).toBeInTheDocument();
    expect(screen.getByText('De 5 a 480 minutos, en múltiplos de 5.')).toBeInTheDocument();
    expect(screen.getAllByText(/máximo 2 decimales/)).toHaveLength(2);
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });

  it('un precio rechazado por el servidor se muestra junto al campo', async () => {
    instalarFetch(
      rutas({
        'POST /admin/servicios': error(
          400,
          'PRECIO_INVALIDO',
          'El precio debe ser un decimal >= 0 con máximo 2 decimales.',
          [{ campo: 'precioBase', problema: 'Debe ser un decimal >= 0 con máximo 2 decimales' }],
        ),
      }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Servicios' });
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo servicio' }));
    const d = within(dialogo());
    await userEvent.type(d.getByLabelText(/Código/), 'CONS-GEN');
    await userEvent.type(d.getByLabelText(/^Nombre/), 'Consulta');
    await userEvent.type(d.getByLabelText(/Precio base/), '100');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar servicio' }));
    expect(
      await screen.findByText('Debe ser un decimal >= 0 con máximo 2 decimales'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('El precio debe ser un decimal >= 0 con máximo 2 decimales.'),
    ).toBeInTheDocument();
  });

  it('Editar: no deja cambiar el código, precarga los datos y envía todos los campos con la versión', async () => {
    const llamadas = instalarFetch(
      rutas({ 'PUT /admin/servicios/s-2': { status: 200, body: { ...bano, version: 2 } } }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Servicios' });
    await userEvent.click(screen.getByRole('button', { name: 'Editar Baño' }));
    const d = within(dialogo());
    expect(d.queryByLabelText(/Código/)).toBeNull();
    expect(d.getByLabelText(/Precio base/)).toHaveValue('50000.00');
    expect(d.getByLabelText('Precio pequeño')).toHaveValue('40000.00');
    expect(d.getByLabelText('Precio mediano')).toHaveValue('');
    await userEvent.clear(d.getByLabelText(/Precio base/));
    await userEvent.type(d.getByLabelText(/Precio base/), '55000');
    await userEvent.clear(d.getByLabelText('Precio pequeño'));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar servicio' }));
    expect(await screen.findByText('Servicio actualizado.')).toBeInTheDocument();
    const envio = llamadas.find((l) => l.method === 'PUT')!;
    expect(envio.body).toEqual({
      nombre: 'Baño',
      categoria: 'PELUQUERIA',
      duracionMin: 30,
      agendable: true,
      requiereConsentimiento: false,
      precioBase: '55000',
      preciosPorTamano: { GRANDE: '70000.50' },
      categoriaImpuesto: 'EXENTO',
      version: 1,
    });
    expect(envio.body).not.toHaveProperty('codigo');
  });

  it('Editar con una versión vieja: muestra el aviso del servidor, cierra la ventana y vuelve a leer', async () => {
    let lecturas = 0;
    const llamadas = instalarFetch(
      rutas({
        'GET /admin/servicios': () =>
          ++lecturas === 1
            ? pagina([consulta])
            : pagina([{ ...consulta, version: 4, precioBase: '70000.00' }]),
        'PUT /admin/servicios/s-1': error(
          409,
          'VERSION_EN_CONFLICTO',
          'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
        ),
      }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Servicios' });
    await userEvent.click(screen.getByRole('button', { name: 'Editar Consulta general' }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar servicio' }));
    expect(
      await screen.findByText('Otra persona modificó el recurso; recárguelo y vuelva a intentar.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('$ 70.000')).toBeInTheDocument();
    expect(
      llamadas.filter((l) => l.method === 'GET' && l.path === '/admin/servicios'),
    ).toHaveLength(2);
  });
});

describe('US2 · Historial y archivado', () => {
  const historial = {
    items: [
      {
        historialId: 'h-2',
        precioAnterior: '60000.00',
        precioNuevo: '65000.00',
        preciosPorTamanoAnterior: { GRANDE: '70000.00' },
        preciosPorTamanoNuevo: { GRANDE: '75000.00', PEQUENO: '40000.00' },
        cambiadoPor: 'u-1',
        cambiadoPorNombre: 'Ana Admin',
        cambiadoEn: '2026-11-30T20:30:00-05:00',
      },
      {
        historialId: 'h-1',
        precioAnterior: '55000.00',
        precioNuevo: '60000.00',
        preciosPorTamanoAnterior: {},
        preciosPorTamanoNuevo: {},
        cambiadoPor: 'u-2',
        cambiadoPorNombre: 'Luis Gómez',
        cambiadoEn: '2026-11-01T09:05:00-05:00',
      },
    ],
  };

  it('Cambio de precio: el historial muestra anterior, nuevo, quién y cuándo en la zona de la clínica', async () => {
    instalarFetch(
      rutas({ 'GET /admin/servicios/s-1/historial-precios': { status: 200, body: historial } }),
    );
    abrir(sesionDePrueba({ zonaHoraria: 'America/Bogota' }));
    await screen.findByRole('table', { name: 'Servicios' });
    await userEvent.click(
      screen.getByRole('button', { name: 'Historial de precios de Consulta general' }),
    );
    const tabla = await screen.findByRole('table', { name: 'Historial de precios' });
    const filas = within(tabla).getAllByRole('row').slice(1);
    expect(within(filas[0]).getByText('$ 60.000 → $ 65.000')).toBeInTheDocument();
    expect(within(filas[0]).getByText('Ana Admin')).toBeInTheDocument();
    expect(within(filas[0]).getByText(/30 nov 2026 · 20:30/)).toBeInTheDocument();
    expect(within(filas[0]).getByText('Grande: $ 70.000 → $ 75.000')).toBeInTheDocument();
    expect(within(filas[0]).getByText('Pequeño: precio base → $ 40.000')).toBeInTheDocument();
    expect(within(filas[1]).getByText('$ 55.000 → $ 60.000')).toBeInTheDocument();
    expect(within(filas[1]).getByText('Luis Gómez')).toBeInTheDocument();
    expect(within(filas[1]).getByText('Sin cambios')).toBeInTheDocument();
    expect(within(filas[1]).getByText(/01 nov 2026 · 09:05/)).toBeInTheDocument();
  });

  it('un servicio sin cambios de precio dice que no hay historial, y un error se puede reintentar', async () => {
    let intento = 0;
    instalarFetch(
      rutas({
        'GET /admin/servicios/s-1/historial-precios': () =>
          ++intento === 1
            ? error(500, 'ERROR_INTERNO', 'Falló el historial.')
            : { status: 200, body: { items: [] } },
      }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Servicios' });
    await userEvent.click(
      screen.getByRole('button', { name: 'Historial de precios de Consulta general' }),
    );
    expect(await screen.findByText('Falló el historial.')).toBeInTheDocument();
    await userEvent.click(within(dialogo()).getByRole('button', { name: 'Reintentar' }));
    expect(
      await screen.findByText('Este servicio todavía no tiene cambios de precio'),
    ).toBeInTheDocument();
  });

  it('Archivar: pide confirmación (es definitivo), envía la versión y recarga', async () => {
    let lecturas = 0;
    const llamadas = instalarFetch(
      rutas({
        'GET /admin/servicios': () =>
          ++lecturas === 1 ? pagina([consulta, bano]) : pagina([bano]),
        'PATCH /admin/servicios/s-1/archivar': {
          status: 200,
          body: { ...consulta, activo: false, version: 4 },
        },
      }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Servicios' });
    await userEvent.click(screen.getByRole('button', { name: 'Archivar Consulta general' }));
    expect(within(dialogo()).getByText(/es definitivo/)).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'PATCH')).toBe(false);
    await userEvent.click(within(dialogo()).getByRole('button', { name: 'Archivar servicio' }));
    expect(await screen.findByText('Servicio «Consulta general» archivado.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'PATCH')!.body).toEqual({ version: 3 });
    await waitFor(() => expect(screen.queryByText('Servicio CONS-GEN')).toBeNull());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('cancelar el archivado no llama al servidor', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    await screen.findByRole('table', { name: 'Servicios' });
    await userEvent.click(screen.getByRole('button', { name: 'Archivar Consulta general' }));
    await userEvent.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(llamadas.some((l) => l.method === 'PATCH')).toBe(false);
  });

  it('Archivar con una versión vieja: muestra el aviso del servidor y vuelve a leer', async () => {
    const llamadas = instalarFetch(
      rutas({
        'PATCH /admin/servicios/s-1/archivar': error(
          409,
          'VERSION_EN_CONFLICTO',
          'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
        ),
      }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Servicios' });
    await userEvent.click(screen.getByRole('button', { name: 'Archivar Consulta general' }));
    await userEvent.click(within(dialogo()).getByRole('button', { name: 'Archivar servicio' }));
    expect(
      await screen.findByText('Otra persona modificó el recurso; recárguelo y vuelva a intentar.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(
      llamadas.filter((l) => l.method === 'GET' && l.path === '/admin/servicios'),
    ).toHaveLength(2);
  });
});

describe('permisos y reglas del formulario', () => {
  it('solo el administrador ve la pantalla; los demás roles ven «Sin permiso» y ninguna llamada al catálogo', async () => {
    const llamadas = instalarFetch(rutas());
    abrir(sesionDePrueba({ roles: ['RECEPCIONISTA'] }));
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
    expect(llamadas.some((l) => l.path === '/admin/servicios')).toBe(false);
  });

  it('el menú del administrador trae «Servicios y tarifas»', async () => {
    instalarFetch(rutas());
    abrir();
    await screen.findByRole('table', { name: 'Servicios' });
    expect(screen.getByRole('link', { name: 'Servicios y tarifas' })).toHaveAttribute(
      'href',
      '/configuracion/servicios',
    );
  });

  it('validarServicio: duración, importes y código', () => {
    const ok = {
      codigo: 'CONS-GEN',
      nombre: 'x',
      categoria: 'CONSULTA' as const,
      duracionMin: '30',
      agendable: true,
      requiereConsentimiento: false,
      precioBase: '0',
      porTamano: {},
      categoriaImpuesto: 'GENERAL' as const,
    };
    expect(validarServicio(ok, true)).toEqual({});
    expect(validarServicio({ ...ok, codigo: '' }, false)).toEqual({});
    expect(Object.keys(validarServicio({ ...ok, codigo: 'mal' }, true))).toEqual(['codigo']);
    for (const duracionMin of ['4', '7', '485', '', 'a', '30.5']) {
      expect(Object.keys(validarServicio({ ...ok, duracionMin }, true))).toEqual(['duracionMin']);
    }
    for (const duracionMin of ['5', '480'])
      expect(validarServicio({ ...ok, duracionMin }, true)).toEqual({});
    expect(Object.keys(validarServicio({ ...ok, precioBase: '' }, true))).toEqual(['precioBase']);
    expect(
      Object.keys(validarServicio({ ...ok, porTamano: { GRANDE: '1,5', MEDIANO: '' } }, true)),
    ).toEqual(['preciosPorTamano.GRANDE']);
  });

  it('describirCambioPorTamano: solo los tamaños que cambiaron', () => {
    expect(describirCambioPorTamano({ GRANDE: '1.00' }, { GRANDE: '1.00' })).toEqual([]);
    expect(describirCambioPorTamano({ GRANDE: '70000.00' }, {})).toEqual([
      'Grande: $ 70.000 → precio base',
    ]);
  });
});
