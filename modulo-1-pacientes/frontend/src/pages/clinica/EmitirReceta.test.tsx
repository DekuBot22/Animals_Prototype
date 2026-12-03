// Feature M1-011
// Sección «Receta» de «Atención clínica» y hoja para imprimir, con `fetch` simulado: armar y guardar
// la receta con el cuerpo exacto (cantidad como texto, versión de la atención), un medicamento de
// Farmacia y uno externo, quitarla, los errores del servidor, la receta emitida (código, vencimiento
// y enlace a la hoja), la solo lectura y la hoja de impresión con su ruta protegida.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const PRODUCTO = 'a1111111-1111-4111-8111-111111111111';
const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
};
const vet = () => sesionDePrueba({ roles: ['VETERINARIO'], nombre: 'Dra. Laura Gómez' });
const atencion = (extra: Record<string, unknown> = {}) => ({
  atencionId: 'a-1',
  tipo: 'CONSULTA',
  estado: 'BORRADOR',
  sedeId: 's-1',
  citaId: null,
  hospitalizacionId: null,
  mascota: { mascotaId: 'm-1', nombre: 'Luna' },
  veterinario: { usuarioId: 'u-1', nombre: 'Dra. Laura Gómez' },
  iniciadaEn: '2026-12-01T22:55:00-05:00',
  finalizadaEn: null,
  motivo: 'Vómito',
  anamnesis: null,
  diagnosticoPresuntivo: null,
  diagnosticoDefinitivo: null,
  planTratamiento: null,
  observaciones: null,
  examenFisico: null,
  servicios: [],
  insumos: [],
  receta: null,
  version: 3,
  ...extra,
});
const receta = (extra: Record<string, unknown> = {}) => ({
  recetaId: 'r-1',
  estado: 'BORRADOR',
  codigo: null,
  venceEnDias: 30,
  venceEn: null,
  emitidaEn: null,
  observaciones: null,
  items: [
    {
      itemId: 'i-1',
      productoId: null,
      descripcion: 'Amoxicilina 250 mg',
      cantidad: '14',
      unidad: 'TABLETA',
      indicaciones: 'cada 12 horas',
    },
  ],
  version: 1,
  ...extra,
});
const emitida = receta({
  estado: 'EMITIDA',
  codigo: 'RX-000045',
  venceEn: '2026-12-31',
  emitidaEn: '2026-12-01T22:55:00-05:00',
});

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

async function agregarMedicamento(
  usuario: ReturnType<typeof userEvent.setup>,
  datos: { nombre: string; cantidad: string; unidad: string; indicaciones: string },
) {
  const form = screen.getByRole('form', { name: 'Agregar medicamento' });
  await usuario.type(within(form).getByLabelText(/^Medicamento/), datos.nombre);
  const cantidad = within(form).getByLabelText(/Cantidad del medicamento/);
  await usuario.clear(cantidad);
  await usuario.type(cantidad, datos.cantidad);
  await usuario.type(within(form).getByLabelText(/^Unidad/), datos.unidad);
  await usuario.type(within(form).getByLabelText(/^Indicaciones/), datos.indicaciones);
  await usuario.click(within(form).getByRole('button', { name: 'Agregar medicamento' }));
}

describe('Receta: armar', () => {
  it('guarda un medicamento externo con el cuerpo exacto y la versión de la atención', async () => {
    let lecturas = 0;
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': () => ({
        status: 200,
        body: atencion(lecturas++ === 0 ? {} : { receta: receta() }),
      }),
      'PUT /api/atenciones/a-1/receta': {
        status: 200,
        body: { recetaId: 'r-1', estado: 'BORRADOR', version: 1 },
      },
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    expect(await screen.findByText('Sin receta')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar receta' })).toBeDisabled();
    await agregarMedicamento(usuario, {
      nombre: 'Amoxicilina 250 mg',
      cantidad: '14',
      unidad: 'TABLETA',
      indicaciones: 'cada 12 horas',
    });
    expect(screen.getByText(/Amoxicilina 250 mg × 14 TABLETA/)).toBeInTheDocument();
    expect(screen.getByText(/\(externo\)/)).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Guardar receta' }));
    expect(
      await screen.findByText('Receta guardada. Se emite al finalizar la atención.'),
    ).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'PUT')!.body).toEqual({
      venceEnDias: 30,
      items: [
        {
          descripcion: 'Amoxicilina 250 mg',
          cantidad: '14',
          unidad: 'TABLETA',
          indicaciones: 'cada 12 horas',
        },
      ],
      version: 3,
    });
    expect(await screen.findByRole('button', { name: 'Quitar receta' })).toBeInTheDocument();
  });

  it('elige un producto de Farmacia: manda su productoId y la sede de la atención', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion() },
      'GET /api/farmacia/productos': {
        status: 200,
        body: {
          items: [
            {
              productoId: PRODUCTO,
              nombre: 'Amoxicilina',
              presentacion: '250 mg',
              categoria: 'MEDICAMENTO',
              unidad: 'TABLETA',
              existenciaSede: '40.00',
              lotes: [],
            },
          ],
        },
      },
      'PUT /api/atenciones/a-1/receta': {
        status: 200,
        body: { recetaId: 'r-1', estado: 'BORRADOR', version: 1 },
      },
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    await screen.findByText('Sin receta');
    await usuario.type(screen.getByLabelText(/Buscar medicamento en Farmacia/), 'amox');
    await usuario.click(screen.getByRole('button', { name: 'Buscar medicamento' }));
    await usuario.click(await screen.findByRole('button', { name: 'Usar Amoxicilina' }));
    const form = screen.getByRole('form', { name: 'Agregar medicamento' });
    expect(within(form).getByLabelText(/^Medicamento/)).toHaveValue('Amoxicilina 250 mg');
    expect(within(form).getByLabelText(/^Unidad/)).toHaveValue('TABLETA');
    await usuario.type(within(form).getByLabelText(/^Indicaciones/), 'cada 8 horas');
    await usuario.click(within(form).getByRole('button', { name: 'Agregar medicamento' }));
    await usuario.click(screen.getByRole('button', { name: 'Guardar receta' }));
    await screen.findByText('Receta guardada. Se emite al finalizar la atención.');
    const busqueda = llamadas.find((l) => l.path === '/api/farmacia/productos')!;
    expect(busqueda.headers['X-Sede-Id']).toBe('s-1');
    expect(llamadas.find((l) => l.method === 'PUT')!.body.items[0]).toMatchObject({
      productoId: PRODUCTO,
      cantidad: '1',
    });
  });

  it('muestra el error del servidor junto a lo escrito y no pierde los medicamentos', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion() },
      'PUT /api/atenciones/a-1/receta': error(
        400,
        'VENCIMIENTO_RECETA_INVALIDO',
        'La receta vence entre 1 y 90 días después de emitirse.',
      ),
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    await screen.findByText('Sin receta');
    await agregarMedicamento(usuario, {
      nombre: 'Meloxicam',
      cantidad: '5',
      unidad: 'ML',
      indicaciones: 'una vez al día',
    });
    const dias = screen.getByLabelText(/Vigencia de la receta/);
    await usuario.clear(dias);
    await usuario.type(dias, '120');
    await usuario.click(screen.getByRole('button', { name: 'Guardar receta' }));
    expect(
      await screen.findByText('La receta vence entre 1 y 90 días después de emitirse.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Meloxicam × 5 ML/)).toBeInTheDocument();
  });

  it('quita medicamentos de la lista y quita la receta guardada', async () => {
    let lecturas = 0;
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': () => ({
        status: 200,
        body: atencion(lecturas++ === 0 ? { receta: receta() } : {}),
      }),
      'DELETE /api/atenciones/a-1/receta': { status: 204 },
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    expect(await screen.findByText(/Amoxicilina 250 mg × 14 TABLETA/)).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Quitar receta' }));
    expect(await screen.findByText('Receta quitada.')).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'DELETE' && l.path.endsWith('/receta'))).toBe(true);
    expect(await screen.findByText('Sin receta')).toBeInTheDocument();
  });
});

describe('Receta: emitida y solo lectura', () => {
  it('una atención finalizada muestra el código, el vencimiento y el enlace a la hoja, sin edición', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': {
        status: 200,
        body: atencion({ estado: 'FINALIZADA', receta: emitida }),
      },
    });
    renderizarApp('/atenciones/a-1', vet());
    expect(await screen.findByText('RX-000045')).toBeInTheDocument();
    expect(screen.getByText(/vence el 31\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver hoja para imprimir' })).toHaveAttribute(
      'href',
      '/recetas/r-1/imprimir',
    );
    expect(screen.queryByRole('button', { name: 'Guardar receta' })).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Agregar medicamento' })).not.toBeInTheDocument();
  });

  it('el borrador de otro veterinario se ve sin poder editarlo', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': {
        status: 200,
        body: atencion({
          veterinario: { usuarioId: 'otro', nombre: 'Dr. Otro' },
          receta: receta(),
        }),
      },
    });
    renderizarApp('/atenciones/a-1', vet());
    expect(await screen.findByText(/Amoxicilina 250 mg × 14 TABLETA/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar receta' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quitar receta' })).not.toBeInTheDocument();
  });
});

describe('Hoja de la receta para imprimir', () => {
  const hoja = {
    ...emitida,
    atencionId: 'a-1',
    mascota: { mascotaId: 'm-1', nombre: 'Luna', numeroHistoria: 'HC-000001' },
    tutor: {
      tutorId: 't-1',
      nombre: 'Ana Pérez',
      tipoDocumento: 'CC',
      numeroDocumento: '1082345678',
    },
    veterinario: { usuarioId: 'u-1', nombre: 'Dra. Laura Gómez', tarjetaProfesional: 'MV-12345' },
  };

  it('muestra el código, el vencimiento, la mascota, el tutor, los medicamentos y la tarjeta profesional', async () => {
    instalarFetch({ ...base, 'GET /api/recetas/r-1': { status: 200, body: hoja } });
    renderizarApp('/recetas/r-1/imprimir', vet());
    expect(await screen.findByRole('heading', { name: 'Receta RX-000045' })).toBeInTheDocument();
    expect(screen.getByText(/vence el 31\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByText(/Luna \(historia HC-000001\)/)).toBeInTheDocument();
    expect(screen.getByText(/Ana Pérez · CC 1082345678/)).toBeInTheDocument();
    expect(screen.getByText(/Amoxicilina 250 mg × 14 TABLETA/)).toBeInTheDocument();
    expect(screen.getByText(/T\.P\. MV-12345/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
  });

  it('un rol sin acceso a atenciones no ve la hoja y no se pide al servidor', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/recetas/r-1': { status: 200, body: hoja },
    });
    renderizarApp('/recetas/r-1/imprimir', sesionDePrueba({ roles: ['RECEPCIONISTA'] }));
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
    expect(llamadas.some((l) => l.path === '/api/recetas/r-1')).toBe(false);
  });

  it('una receta inexistente muestra el error del servidor', async () => {
    instalarFetch({
      ...base,
      'GET /api/recetas/r-1': error(404, 'RECETA_NO_ENCONTRADA', 'La receta no existe.'),
    });
    renderizarApp('/recetas/r-1/imprimir', vet());
    expect(await screen.findByText('La receta no existe.')).toBeInTheDocument();
  });
});
