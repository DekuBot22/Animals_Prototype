// Feature M2-015
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DetalleHospitalizacion, LiquidacionPrevia } from '../../api/hospitalizacion';
import { guardarSedeActiva } from '../../auth/sedeActiva';
import { RUTA_TABLERO_HOSPITALIZACION } from '../../lib/roles';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';

const rutaTablero = RUTA_TABLERO_HOSPITALIZACION;
const rutaAlta = rutaTablero + '/h-1/alta';
const hospitales = '/api/hospitalizaciones';
const detalleGet = 'GET ' + hospitales + '/h-1';
const previaGet = detalleGet + '/liquidacion-previa';
const altaPost = 'POST ' + hospitales + '/h-1/alta';
const detalle: DetalleHospitalizacion = {
  hospitalizacionId: 'h-1',
  sedeId: 's-1',
  mascota: { mascotaId: 'm-1', nombre: 'Luna', especieNombre: 'Canino' },
  tutorNombre: 'Ana Pérez',
  tutor: { tutorId: 't-1', nombre: 'Ana Pérez', tipoDocumento: 'CC', numeroDocumento: '123' },
  estado: 'ACTIVA',
  ingresoEn: '2026-12-02T05:20:00Z',
  noches: 2,
  motivo: 'Observación',
  diagnosticoIngreso: null,
  atencionOrigenId: null,
  altaEn: null,
  motivoAlta: null,
  indicacionesAlta: null,
  version: 7,
  infeccioso: false,
  requiereAlta: false,
  motivoRequiereAlta: null,
  alertas: [],
  veterinario: { veterinarioId: 'u-1', nombre: 'Dra. Ana' },
  tramos: [],
};
const previa: LiquidacionPrevia = {
  noches: [
    { fecha: '2026-12-02', jaulaCodigo: 'G-03', area: 'GENERAL', tarifaNoche: '80000.00' },
    { fecha: '2026-12-03', jaulaCodigo: 'UCI-01', area: 'UCI', tarifaNoche: '150000.00' },
  ],
  totalBase: '230000.00',
};
const alta = { altaEn: '2026-12-04T16:00:00Z', noches: previa.noches };
const cerrada = error(409, 'HOSPITALIZACION_CERRADA', 'La hospitalización ya tiene alta.');

beforeEach(() => {
  sessionStorage.clear();
  guardarSedeActiva('s-1');
});

afterEach(() => vi.restoreAllMocks());

function abrir(rol = 'VETERINARIO', rutas: Record<string, Ruta> = {}, ruta = rutaAlta) {
  const llamadas = instalarFetch({
    'GET /api/clinica': { status: 200, body: { nombre: 'Clínica' } },
    'GET /api/sedes': {
      status: 200,
      body: { items: [{ sedeId: 's-1', nombre: 'Sede principal' }] },
    },
    'GET /api/hospitalizacion/tablero': {
      status: 200,
      body: {
        areas: [
          {
            area: 'GENERAL',
            jaulas: [
              {
                jaulaId: 'g-1',
                codigo: 'G-03',
                estado: 'ACTIVA',
                ocupante: { ...detalle, urlEvolucion: 'https://pacientes.example.com/atenciones' },
              },
            ],
          },
        ],
      },
    },
    'GET /api/hospitalizaciones': {
      status: 200,
      body: { items: [], total: 0, pagina: 1, tamanoPagina: 20 },
    },
    [detalleGet]: { status: 200, body: detalle },
    [previaGet]: { status: 200, body: previa },
    [altaPost]: { status: 200, body: alta },
    ...rutas,
  });
  renderizarApp(ruta, sesionDePrueba({ roles: [rol] }));
  return llamadas;
}

async function confirmarAlta(indicaciones = '') {
  const motivo = await screen.findByLabelText(/Motivo de alta/);
  fireEvent.change(motivo, { target: { value: 'MEJORIA' } });
  fireEvent.change(screen.getByLabelText('Indicaciones'), { target: { value: indicaciones } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar alta' }));
}

it('Muestra las noches, la jaula, la tarifa, el total base y el aviso de impuestos', async () => {
  const llamadas = abrir();
  const tabla = within(await screen.findByRole('table', { name: 'Liquidación previa' }));
  expect(tabla.getByRole('row', { name: /02 dic 2026.*G-03.*80000\.00 COP/ })).toBeVisible();
  expect(tabla.getByRole('row', { name: /03 dic 2026.*UCI-01.*150000\.00 COP/ })).toBeVisible();
  expect(screen.getByText('230000.00 COP')).toBeVisible();
  expect(screen.getByText('Sin impuestos; los calcula caja')).toBeVisible();
  expect(screen.getByText('02 dic 2026 · 00:20')).toBeVisible();
  expect(
    llamadas.find(({ path }) => path.endsWith('/liquidacion-previa'))?.headers['X-Sede-Id'],
  ).toBeUndefined();
});

it.each([
  ['VETERINARIO', true],
  ['ADMIN_CLINICA', false],
] as const)('El formulario de alta para %s tiene visibilidad %s', async (rol, visible) => {
  abrir(rol);
  await screen.findByRole('table', { name: 'Liquidación previa' });
  const boton = screen.queryByRole('button', { name: 'Confirmar alta' });
  if (visible) {
    expect(boton).toBeDisabled();
    expect(screen.getByLabelText(/Motivo de alta/)).toBeVisible();
    expect(screen.getByLabelText('Indicaciones')).toBeVisible();
  } else {
    expect(boton).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Indicaciones')).not.toBeInTheDocument();
  }
});

it('Envía la versión del detalle y muestra las noches cobradas y el regreso al tablero', async () => {
  const llamadas = abrir('VETERINARIO', {
    [altaPost]: { status: 200, body: { ...alta, noches: [previa.noches[0]] } },
  });
  await confirmarAlta('  Control en siete días.  ');
  const tabla = within(await screen.findByRole('table', { name: 'Noches cobradas' }));
  expect(tabla.getAllByRole('row')).toHaveLength(2);
  expect(tabla.getByRole('row', { name: /02 dic 2026.*G-03.*80000\.00 COP/ })).toBeVisible();
  expect(screen.getByText('Alta registrada.')).toBeVisible();
  expect(screen.getByText('04 dic 2026 · 11:00')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Volver al tablero' })).toHaveAttribute(
    'href',
    rutaTablero,
  );
  expect(llamadas.find(({ method }) => method === 'POST')).toMatchObject({
    path: hospitales + '/h-1/alta',
    headers: { 'X-Sede-Id': 's-1' },
    body: { motivoAlta: 'MEJORIA', indicaciones: 'Control en siete días.', version: 7 },
  });
});

it('VERSION_EN_CONFLICTO muestra el mensaje de la API y recarga detalle y previa', async () => {
  const mensaje = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';
  const leerDetalle = vi
    .fn()
    .mockReturnValueOnce({ status: 200, body: detalle })
    .mockReturnValue({ status: 200, body: { ...detalle, version: 8 } });
  const leerPrevia = vi
    .fn()
    .mockReturnValueOnce({ status: 200, body: previa })
    .mockReturnValue({ status: 200, body: { ...previa, totalBase: '250000.00' } });
  const registrar = vi
    .fn()
    .mockReturnValueOnce(error(409, 'VERSION_EN_CONFLICTO', mensaje))
    .mockReturnValue({ status: 200, body: alta });
  const llamadas = abrir('VETERINARIO', {
    [detalleGet]: leerDetalle,
    [previaGet]: leerPrevia,
    [altaPost]: registrar,
  });
  await confirmarAlta();
  expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
  expect(await screen.findByText('250000.00 COP')).toBeVisible();
  expect(leerDetalle).toHaveBeenCalledTimes(2);
  expect(leerPrevia).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar alta' }));
  expect(await screen.findByText('Alta registrada.')).toBeVisible();
  expect(
    llamadas.filter(({ method }) => method === 'POST').map(({ body }) => body.version),
  ).toEqual([7, 8]);
});

it('Presenta el estado vacío cuando la estancia ya tiene alta', async () => {
  abrir('VETERINARIO', {
    [detalleGet]: { status: 200, body: { ...detalle, estado: 'CERRADA', altaEn: alta.altaEn } },
    [previaGet]: cerrada,
  });
  expect(await screen.findByText('La hospitalización ya tiene alta.')).toBeVisible();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Confirmar alta' })).not.toBeInTheDocument();
});

it('RECEPCIONISTA que abre directamente la ruta del alta no ve la pantalla ni consulta la estancia', async () => {
  const llamadas = abrir('RECEPCIONISTA');
  await screen.findByRole('navigation', { name: 'Secciones' });
  expect(screen.queryByRole('table', { name: 'Liquidación previa' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Confirmar alta' })).not.toBeInTheDocument();
  expect(llamadas.some(({ path }) => path.includes('/api/hospitalizaciones/h-1'))).toBe(false);
});

it.each([
  ['VETERINARIO', true],
  ['ADMIN_CLINICA', true],
  ['RECEPCIONISTA', false],
] as const)('Enlace Alta del tablero para %s con visibilidad %s', async (rol, visible) => {
  abrir(rol, {}, rutaTablero);
  await screen.findByText('Luna · Canino');
  const enlace = screen.queryByRole('link', { name: /^Alta$/ });
  if (visible) {
    expect(enlace).toHaveAttribute('href', rutaAlta);
    fireEvent.click(enlace!);
    expect(await screen.findByRole('table', { name: 'Liquidación previa' })).toBeVisible();
  } else {
    expect(enlace).not.toBeInTheDocument();
  }
});
