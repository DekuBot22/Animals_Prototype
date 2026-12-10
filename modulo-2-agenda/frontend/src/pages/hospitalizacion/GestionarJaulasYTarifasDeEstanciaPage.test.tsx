// Feature M2-002
// Feature M2-005
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import type { JaulaAdministrativa } from '../../api/jaulas';
import { RUTA_JAULAS } from '../../lib/roles';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';

const jaula: JaulaAdministrativa = {
  jaulaId: 'j-1',
  codigo: 'G-01',
  area: 'GENERAL',
  tamanoMaximo: 'GRANDE',
  tarifaNoche: '80000.00',
  categoriaImpuesto: 'GENERAL',
  estado: 'ACTIVA',
  version: 1,
  ocupada: false,
};
const sedes = [
  { sedeId: 's-1', nombre: 'Centro', activa: true },
  { sedeId: 's-2', nombre: 'Norte', activa: true },
];
const rutas: Record<string, Ruta> = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas' } },
  'GET /api/sedes': { status: 200, body: { items: sedes } },
  'GET /admin/jaulas': { status: 200, body: { items: [jaula] } },
};

function abrir(variantes: Record<string, Ruta> = {}, roles = ['ADMIN_CLINICA']) {
  const llamadas = instalarFetch({ ...rutas, ...variantes });
  renderizarApp(RUTA_JAULAS, sesionDePrueba({ roles, sedes: ['s-1', 's-2'] }));
  return llamadas;
}

it('Muestra el menú del administrador y cambia la consulta con la sede activa', async () => {
  const llamadas = abrir({
    'GET /admin/jaulas': ({ query }) => ({
      status: 200,
      body: { items: query.get('sedeId') === 's-1' ? [jaula] : [] },
    }),
  });
  expect(await screen.findByText('G-01')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Jaulas y tarifas' })).toHaveAttribute(
    'href',
    RUTA_JAULAS,
  );
  await userEvent.selectOptions(screen.getByLabelText('Sede activa'), 's-2');
  expect(await screen.findByText('Todavía no hay jaulas en esta sede')).toBeInTheDocument();
  expect(
    llamadas.filter(({ path }) => path === '/admin/jaulas').map(({ query }) => query.get('sedeId')),
  ).toEqual(['s-1', 's-2']);
});

it('El veterinario no tiene acceso a la página de configuración', async () => {
  const llamadas = abrir({}, ['VETERINARIO']);
  expect(await screen.findByRole('heading', { name: 'Registrar urgencia' })).toBeInTheDocument();
  expect(llamadas.some(({ path }) => path === '/admin/jaulas')).toBe(false);
});

it('Crear jaula: envía la sede y tarifa textual, y recarga', async () => {
  const llamadas = abrir({
    'POST /admin/jaulas': { status: 201, body: { jaulaId: 'j-2', version: 1 } },
  });
  await screen.findByText('G-01');
  await userEvent.click(screen.getByRole('button', { name: 'Nueva jaula' }));
  const modal = within(screen.getByRole('dialog'));
  await userEvent.type(modal.getByLabelText(/Código/), 'g-02');
  await userEvent.type(modal.getByLabelText(/Tarifa por noche/), '0,50');
  await userEvent.click(modal.getByRole('button', { name: 'Guardar jaula' }));
  expect(await screen.findByText('Jaula creada.')).toBeInTheDocument();
  expect(llamadas.find(({ method }) => method === 'POST')?.body).toEqual({
    sedeId: 's-1',
    codigo: 'G-02',
    area: 'GENERAL',
    tamanoMaximo: 'GRANDE',
    tarifaNoche: '0.50',
    categoriaImpuesto: 'GENERAL',
  });
  expect(
    llamadas.filter(({ path, method }) => path === '/admin/jaulas' && method === 'GET'),
  ).toHaveLength(2);
});

it('El modal valida código y tarifa antes de enviar el alta', async () => {
  const llamadas = abrir();
  await userEvent.click(await screen.findByRole('button', { name: 'Nueva jaula' }));
  const modal = within(screen.getByRole('dialog'));
  const codigo = modal.getByLabelText(/Código/);
  const tarifa = modal.getByLabelText(/Tarifa por noche/);
  await userEvent.type(codigo, 'G?');
  await userEvent.type(tarifa, '1.001');
  await userEvent.click(modal.getByRole('button', { name: 'Guardar jaula' }));
  expect(codigo).toHaveAccessibleDescription('Use de 2 a 10 letras mayúsculas, dígitos o guiones.');
  expect(tarifa).toHaveAccessibleDescription(
    'Escriba un importe desde cero y con máximo dos decimales.',
  );
  expect(llamadas.some(({ method }) => method === 'POST')).toBe(false);
});

it.each([
  [409, 'JAULA_DUPLICADA', 'Ya existe una jaula con ese código en la sede.'],
  [400, 'TARIFA_INVALIDA', 'La tarifa debe ser un decimal >= 0 con máximo 2 decimales.'],
])('El modal muestra el error %i %s al guardar', async (status, codigoError, mensaje) => {
  abrir({ 'PUT /admin/jaulas/j-1': error(status, codigoError, mensaje) });
  await userEvent.click(await screen.findByRole('button', { name: 'Editar G-01' }));
  const modal = within(screen.getByRole('dialog'));
  await userEvent.click(modal.getByRole('button', { name: 'Guardar jaula' }));
  expect(await modal.findByRole('alert')).toHaveTextContent(mensaje);
  if (codigoError === 'TARIFA_INVALIDA') {
    expect(modal.getByLabelText(/Tarifa por noche/)).toHaveAccessibleDescription(mensaje);
  }
});

it('Una jaula ocupada permite editar tarifa, categoría y código, y protege área y tamaño', async () => {
  const llamadas = abrir({
    'GET /admin/jaulas': { status: 200, body: { items: [{ ...jaula, ocupada: true }] } },
    'PUT /admin/jaulas/j-1': { status: 200, body: { version: 2 } },
  });
  expect(await screen.findByText('Ocupada')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Poner fuera de servicio' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Archivar' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Editar G-01' }));
  const modal = within(screen.getByRole('dialog'));
  expect(modal.getByLabelText(/Área/)).toBeDisabled();
  expect(modal.getByLabelText(/Tamaño máximo/)).toBeDisabled();
  await userEvent.clear(modal.getByLabelText(/Tarifa por noche/));
  await userEvent.type(modal.getByLabelText(/Tarifa por noche/), '90000.25');
  await userEvent.selectOptions(modal.getByLabelText(/Categoría de impuesto/), 'EXENTO');
  await userEvent.click(modal.getByRole('button', { name: 'Guardar jaula' }));
  expect(await screen.findByText('Jaula actualizada.')).toBeInTheDocument();
  expect(llamadas.find(({ method }) => method === 'PUT')?.body).toEqual({
    codigo: 'G-01',
    area: 'GENERAL',
    tamanoMaximo: 'GRANDE',
    categoriaImpuesto: 'EXENTO',
    tarifaNoche: '90000.25',
    version: 1,
  });
});

it('Un conflicto de versión muestra ErrorApi.mensaje, cierra y recarga', async () => {
  let lecturas = 0;
  const mensaje = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';
  abrir({
    'GET /admin/jaulas': () => ({
      status: 200,
      body: { items: [{ ...jaula, tarifaNoche: ++lecturas === 1 ? '80000.00' : '91000.23' }] },
    }),
    'PUT /admin/jaulas/j-1': error(409, 'VERSION_EN_CONFLICTO', mensaje),
  });
  await userEvent.click(await screen.findByRole('button', { name: 'Editar G-01' }));
  await userEvent.click(screen.getByRole('button', { name: 'Guardar jaula' }));
  expect(await screen.findByText(mensaje)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(await screen.findByText('$ 91.000,23')).toBeInTheDocument();
  expect(lecturas).toBe(2);
});

it.each([
  ['PUT', '/admin/jaulas/j-1', 'Editar G-01', 'Guardar jaula'],
  ['PATCH', '/admin/jaulas/j-1/estado', 'Poner fuera de servicio', 'Poner fuera de servicio'],
])(
  'JAULA_NO_ENCONTRADA en %s muestra el aviso, cierra el modal y recarga',
  async (metodo, ruta, accion, confirmar) => {
    let lecturas = 0;
    const mensaje = 'La jaula no existe en la sede o está archivada.';
    abrir({
      'GET /admin/jaulas': () => ({
        status: 200,
        body: { items: ++lecturas === 1 ? [jaula] : [] },
      }),
      [`${metodo} ${ruta}`]: error(404, 'JAULA_NO_ENCONTRADA', mensaje),
    });
    await userEvent.click(await screen.findByRole('button', { name: accion }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: confirmar }),
    );
    expect(await screen.findByText(mensaje)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('Todavía no hay jaulas en esta sede')).toBeInTheDocument();
    expect(lecturas).toBe(2);
  },
);

it('Historial: muestra tarifa, categoría y fecha en la zona de la clínica', async () => {
  abrir({
    'GET /admin/jaulas/j-1/historial-tarifas': {
      status: 200,
      body: {
        items: [
          {
            historialId: 'h-1',
            tarifaAnterior: '80000.00',
            tarifaNueva: '90000.01',
            categoriaAnterior: 'GENERAL',
            categoriaNueva: 'EXENTO',
            cambiadoPor: 'u-1',
            cambiadoEn: '2026-12-09T02:30:00Z',
          },
        ],
      },
    },
  });
  await userEvent.click(
    await screen.findByRole('button', { name: 'Historial de tarifas de G-01' }),
  );
  const tabla = within(await screen.findByRole('table', { name: 'Historial de tarifas' }));
  expect(tabla.getByText('08 dic 2026 · 21:30')).toBeInTheDocument();
  expect(tabla.getByText('$ 80.000,00 → $ 90.000,01')).toBeInTheDocument();
  expect(tabla.getByText('General → Exento')).toBeInTheDocument();
});

it('Archivar pide confirmación y deja el historial como única acción de la archivada', async () => {
  let archivada = false;
  const llamadas = abrir({
    'GET /admin/jaulas': ({ query }) => ({
      status: 200,
      body: {
        items: archivada
          ? query.get('incluirArchivadas') === 'true'
            ? [{ ...jaula, estado: 'ARCHIVADA', version: 2 }]
            : []
          : [jaula],
      },
    }),
    'PATCH /admin/jaulas/j-1/estado': () => {
      archivada = true;
      return { status: 200, body: { version: 2 } };
    },
    'GET /admin/jaulas/j-1/historial-tarifas': { status: 200, body: { items: [] } },
  });
  await userEvent.click(await screen.findByRole('button', { name: 'Archivar' }));
  const modal = within(screen.getByRole('dialog'));
  expect(modal.getByText('El archivado es definitivo.')).toBeInTheDocument();
  expect(llamadas.some(({ method }) => method === 'PATCH')).toBe(false);
  await userEvent.click(modal.getByRole('button', { name: 'Archivar' }));
  expect(await screen.findByText('Todavía no hay jaulas en esta sede')).toBeInTheDocument();
  expect(llamadas.find(({ method }) => method === 'PATCH')?.body).toEqual({
    estado: 'ARCHIVADA',
    version: 1,
  });
  await userEvent.click(screen.getByLabelText('Mostrar archivadas'));
  const fila = within((await screen.findByText('Archivada')).closest('tr')!);
  const botonHistorial = fila.getByRole('button', { name: 'Historial de tarifas de G-01' });
  expect(fila.getAllByRole('button')).toEqual([botonHistorial]);
  await userEvent.click(botonHistorial);
  const historial = within(screen.getByRole('dialog', { name: 'Historial de tarifas de G-01' }));
  expect(
    await historial.findByText('Esta jaula todavía no tiene cambios de tarifa o impuesto'),
  ).toBeInTheDocument();
  expect(llamadas.some(({ path }) => path === '/admin/jaulas/j-1/historial-tarifas')).toBe(true);
});

it('Reactivar confirma el cambio con la versión y muestra la jaula activa al recargar', async () => {
  let reactivada = false;
  const llamadas = abrir({
    'GET /admin/jaulas': () => ({
      status: 200,
      body: {
        items: [
          reactivada
            ? { ...jaula, version: 3 }
            : {
                ...jaula,
                estado: 'FUERA_DE_SERVICIO',
                version: 2,
              },
        ],
      },
    }),
    'PATCH /admin/jaulas/j-1/estado': () => {
      reactivada = true;
      return { status: 200, body: { version: 3 } };
    },
  });
  await userEvent.click(await screen.findByRole('button', { name: 'Reactivar' }));
  const modal = within(screen.getByRole('dialog', { name: 'Reactivar G-01' }));
  await userEvent.click(modal.getByRole('button', { name: 'Reactivar' }));
  const fila = within((await screen.findByText('G-01')).closest('tr')!);
  expect(fila.getByText('Activa')).toBeInTheDocument();
  expect(llamadas.find(({ method }) => method === 'PATCH')?.body).toEqual({
    estado: 'ACTIVA',
    version: 2,
  });
});

it('JAULA_OCUPADA muestra el mensaje de la API en la confirmación de estado', async () => {
  abrir({
    'PATCH /admin/jaulas/j-1/estado': error(409, 'JAULA_OCUPADA', 'La jaula tiene un paciente.'),
  });
  await userEvent.click(await screen.findByRole('button', { name: 'Poner fuera de servicio' }));
  const modal = within(screen.getByRole('dialog', { name: 'Poner fuera de servicio G-01' }));
  await userEvent.click(modal.getByRole('button', { name: 'Poner fuera de servicio' }));
  expect(await modal.findByRole('alert')).toHaveTextContent('La jaula tiene un paciente.');
});

it('La pantalla muestra el mensaje de carga fallida y vuelve a consultar', async () => {
  let intentos = 0;
  abrir({
    'GET /admin/jaulas': () =>
      ++intentos === 1
        ? error(422, 'ERROR_INESPERADO', 'No fue posible cargar las jaulas.')
        : { status: 200, body: { items: [] } },
  });
  expect(await screen.findByText('No fue posible cargar las jaulas.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  await waitFor(() => expect(intentos).toBe(2));
  expect(await screen.findByText('Todavía no hay jaulas en esta sede')).toBeInTheDocument();
});
