// Feature M3-003
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const ruta = '/configuracion/festivos';
const navidad = { id: 'f-1', fecha: '2027-12-25', nombre: 'Navidad', origen: 'CALCULADO' };
const manual = { id: 'f-2', fecha: '2026-05-12', nombre: 'Fiesta local', origen: 'MANUAL' };
const vacio = { status: 200, body: { items: [] } };
const rutas = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
  'GET /admin/festivos': vacio,
};
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-01T04:30:00Z'));
});
function llenar() {
  fireEvent.change(screen.getByLabelText(/^Fecha/), { target: { value: manual.fecha } });
  fireEvent.change(screen.getByLabelText(/^Nombre/), { target: { value: manual.nombre } });
  fireEvent.click(screen.getByRole('button', { name: 'Agregar festivo' }));
}
it('El año inicial es el de Bogotá, permite cambiarlo y muestra la carga de Colombia', async () => {
  let cargado = false;
  const llamadas = instalarFetch({
    ...rutas,
    'GET /admin/festivos': ({ query }) =>
      cargado && query.get('anio') === '2027' ? { status: 200, body: { items: [navidad] } } : vacio,
    'POST /admin/festivos/cargar-colombia': () => {
      cargado = true;
      return { status: 200, body: { creados: 17, existentes: 1 } };
    },
  });
  renderizarApp(ruta, sesionDePrueba());
  expect(screen.getByText('Cargando…')).toBeInTheDocument();
  expect(await screen.findByText('No hay festivos en 2026')).toBeInTheDocument();
  expect(llamadas.find((p) => p.path === '/admin/festivos')?.query.get('anio')).toBe('2026');
  fireEvent.change(screen.getByLabelText('Año'), { target: { value: '2027' } });
  expect(await screen.findByText('No hay festivos en 2027')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cargar festivos de Colombia' }));
  expect(await screen.findByText('Navidad')).toBeInTheDocument();
  expect(screen.getByText('25 dic 2027')).toBeInTheDocument();
  expect(screen.getByText('Calculado')).toBeInTheDocument();
  expect(screen.getByText('Festivos creados: 17. Existentes: 1.')).toBeInTheDocument();
  expect(llamadas.find((p) => p.method === 'POST')?.body).toEqual({ anio: 2027 });
});
it('Festivo propio y confirmación en la página antes de quitar', async () => {
  let existe = false;
  const llamadas = instalarFetch({
    ...rutas,
    'GET /admin/festivos': () => (existe ? { status: 200, body: { items: [manual] } } : vacio),
    'POST /admin/festivos': () => {
      existe = true;
      return { status: 201, body: manual };
    },
    'DELETE /admin/festivos/f-2': () => {
      existe = false;
      return { status: 204 };
    },
  });
  renderizarApp(ruta, sesionDePrueba());
  await screen.findByText('No hay festivos en 2026');
  llenar();
  expect(await screen.findByText('Fiesta local')).toBeInTheDocument();
  expect(screen.getByText('Manual')).toBeInTheDocument();
  expect(llamadas.find((p) => p.method === 'POST')?.body).toEqual({
    fecha: manual.fecha,
    nombre: manual.nombre,
  });
  const quitar = () => fireEvent.click(screen.getByRole('button', { name: /Quitar Fiesta local/ }));
  quitar();
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(llamadas.some((p) => p.method === 'DELETE')).toBe(false);
  quitar();
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar retiro' }));
  expect(await screen.findByText('No hay festivos en 2026')).toBeInTheDocument();
  expect(llamadas.filter((p) => p.method === 'DELETE')).toHaveLength(1);
});
it('DATOS_INVALIDOS señala ambos campos y conserva los datos', async () => {
  instalarFetch({
    ...rutas,
    'POST /admin/festivos': error(400, 'DATOS_INVALIDOS', 'Revise los campos.', [
      { campo: 'fecha', problema: 'Revise la fecha.' },
      { campo: 'nombre', problema: 'Revise el nombre.' },
    ]),
  });
  renderizarApp(ruta, sesionDePrueba());
  await screen.findByText('No hay festivos en 2026');
  llenar();
  expect(await screen.findByText('Revise los campos.')).toBeInTheDocument();
  expect(screen.getByLabelText(/^Fecha/)).toHaveAccessibleDescription('Revise la fecha.');
  expect(screen.getByLabelText(/^Nombre/)).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText(/^Nombre/)).toHaveValue(manual.nombre);
});
it('Fecha repetida conserva el aviso y recarga la lista', async () => {
  let duplicado = false;
  instalarFetch({
    ...rutas,
    'GET /admin/festivos': () => (duplicado ? { status: 200, body: { items: [manual] } } : vacio),
    'POST /admin/festivos': () => {
      duplicado = true;
      return error(409, 'FESTIVO_DUPLICADO', 'Ya existe un festivo en esa fecha.');
    },
  });
  renderizarApp(ruta, sesionDePrueba());
  await screen.findByText('No hay festivos en 2026');
  llenar();
  expect(await screen.findByText('Fiesta local')).toBeInTheDocument();
  expect(screen.getByText('Ya existe un festivo en esa fecha.')).toBeInTheDocument();
});
it('Si otra persona ya lo quitó, muestra el error y recarga', async () => {
  let existe = true;
  instalarFetch({
    ...rutas,
    'GET /admin/festivos': () => (existe ? { status: 200, body: { items: [manual] } } : vacio),
    'DELETE /admin/festivos/f-2': () => {
      existe = false;
      return error(404, 'FESTIVO_NO_ENCONTRADO', 'El festivo no existe.');
    },
  });
  renderizarApp(ruta, sesionDePrueba());
  fireEvent.click(await screen.findByRole('button', { name: /Quitar Fiesta local/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar retiro' }));
  expect(await screen.findByText('No hay festivos en 2026')).toBeInTheDocument();
  expect(screen.getByText('El festivo no existe.')).toBeInTheDocument();
});
it('Error de carga con reintento', async () => {
  let intento = 0;
  instalarFetch({
    ...rutas,
    'GET /admin/festivos': () =>
      ++intento === 1 ? error(424, 'NO_DISPONIBLE', 'Intente de nuevo.') : vacio,
  });
  renderizarApp(ruta, sesionDePrueba());
  expect(await screen.findByText('Intente de nuevo.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('No hay festivos en 2026')).toBeInTheDocument();
});
it('Un recepcionista no tiene enlace ni acceso directo', async () => {
  const llamadas = instalarFetch(rutas);
  renderizarApp(ruta, sesionDePrueba({ roles: ['RECEPCIONISTA'] }));
  expect(await screen.findByText('Sin pantallas en Facturación')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Calendario de festivos' })).not.toBeInTheDocument();
  expect(llamadas.some((p) => p.path === '/admin/festivos')).toBe(false);
});
