// Feature M1-010
// Sección «Servicios e insumos aplicados» de «Atención clínica» con `fetch` simulado: agregar y
// quitar servicios, buscar un insumo y agregarlo con lote, la vacuna que exige dosis (cuerpo exacto,
// cantidad como texto), el aviso de existencia insuficiente, los errores del servidor sin perder lo
// escrito, y la solo lectura para otro veterinario o una atención finalizada.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const SERVICIO = '5e0f0f0f-aaaa-4bbb-8ccc-0123456789ab';
const PRODUCTO = 'a1111111-1111-4111-8111-111111111111';
const LOTE = 'b2222222-2222-4222-8222-222222222222';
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
  version: 1,
  ...extra,
});
const linea = {
  lineaId: 'l-1',
  servicioId: SERVICIO,
  codigo: 'CON-001',
  nombre: 'Consulta general',
  cantidad: 1,
  precioBase: null,
};
const producto = (categoria: string) => ({
  productoId: PRODUCTO,
  nombre: categoria === 'VACUNA' ? 'Vacuna antirrábica' : 'Amoxicilina',
  presentacion: 'Frasco',
  categoria,
  unidad: 'dosis',
  manejaLote: true,
  existenciaSede: '24.00',
  lotes: [
    {
      loteId: LOTE,
      codigoLote: 'L-2027-009',
      fechaVencimiento: '2027-09-30',
      cantidadDisponible: '20.00',
    },
  ],
});

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Servicios e insumos aplicados: servicios', () => {
  it('agrega un servicio del catálogo con el cuerpo exacto y muestra la línea sin perder lo escrito', async () => {
    let lecturas = 0;
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': () => ({
        status: 200,
        body: atencion(lecturas++ === 0 ? {} : { servicios: [linea] }),
      }),
      'GET /api/servicios': {
        status: 200,
        body: {
          items: [
            {
              servicioId: SERVICIO,
              codigo: 'CON-001',
              nombre: 'Consulta general',
              precioBase: '60000.00',
            },
          ],
        },
      },
      'POST /api/atenciones/a-1/servicios': { status: 201, body: { lineaId: 'l-1' } },
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    const motivo = await screen.findByLabelText(/Motivo/);
    await usuario.clear(motivo);
    await usuario.type(motivo, 'Vómito y decaimiento');
    expect(screen.getByText('Sin servicios')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Agregar servicio' }));
    await usuario.selectOptions(await screen.findByLabelText(/^Servicio/), SERVICIO);
    await usuario.click(
      within(screen.getByRole('form', { name: 'Agregar servicio' })).getByRole('button', {
        name: 'Agregar',
      }),
    );
    expect(await screen.findByText('Servicio agregado.')).toBeInTheDocument();
    expect(await screen.findByText(/Consulta general × 1/)).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'POST')!.body).toEqual({
      servicioId: SERVICIO,
      cantidad: 1,
    });
    expect(screen.queryByText('Sin servicios')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Motivo/)).toHaveValue('Vómito y decaimiento');
  });

  it('quita una línea de servicio', async () => {
    let lecturas = 0;
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': () => ({
        status: 200,
        body: atencion(lecturas++ === 0 ? { servicios: [linea] } : {}),
      }),
      'DELETE /api/atenciones/a-1/servicios/l-1': { status: 204 },
    });
    renderizarApp('/atenciones/a-1', vet());
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Quitar servicio Consulta general' }));
    expect(await screen.findByText('Servicio quitado.')).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'DELETE' && l.path.endsWith('/servicios/l-1'))).toBe(
      true,
    );
    expect(await screen.findByText('Sin servicios')).toBeInTheDocument();
  });

  it('un error del servidor (atención ya finalizada) se muestra y se relee la atención', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion({ servicios: [linea] }) },
      'DELETE /api/atenciones/a-1/servicios/l-1': error(
        409,
        'ATENCION_NO_EDITABLE',
        'La atención ya no se puede editar.',
      ),
    });
    renderizarApp('/atenciones/a-1', vet());
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Quitar servicio Consulta general' }));
    expect(await screen.findByText('La atención ya no se puede editar.')).toBeInTheDocument();
  });
});

describe('Servicios e insumos aplicados: insumos y vacunas', () => {
  const buscarYElegir = async (categoria: string, extra: Record<string, unknown> = {}) => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion({ servicios: [linea] }) },
      'GET /api/farmacia/productos': { status: 200, body: { items: [producto(categoria)] } },
      ...(extra as Record<string, never>),
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole('button', { name: 'Agregar insumo' }));
    await usuario.type(screen.getByRole('textbox', { name: /Buscar insumo en Farmacia/ }), 'vac');
    await usuario.click(screen.getByRole('button', { name: 'Buscar' }));
    await usuario.click(await screen.findByRole('button', { name: /^Elegir/ }));
    return { llamadas, usuario };
  };

  it('busca en Farmacia con la sede de la atención y agrega un insumo con lote y cantidad como texto', async () => {
    const { llamadas, usuario } = await buscarYElegir('MEDICAMENTO', {
      'POST /api/atenciones/a-1/insumos': { status: 201, body: { lineaId: 'l-2' } },
    });
    const busqueda = llamadas.find((l) => l.path === '/api/farmacia/productos')!;
    expect(busqueda.query.get('q')).toBe('vac');
    expect(busqueda.headers['X-Sede-Id']).toBe('s-1');
    expect(screen.queryByLabelText(/^Dosis/)).not.toBeInTheDocument();
    const cantidad = screen.getByLabelText(/Cantidad del insumo/);
    await usuario.clear(cantidad);
    await usuario.type(cantidad, '1.50');
    await usuario.click(
      within(screen.getByRole('form', { name: 'Agregar insumo' })).getByRole('button', {
        name: 'Agregar insumo',
      }),
    );
    expect(await screen.findByText('Insumo agregado.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'POST')!.body).toEqual({
      productoId: PRODUCTO,
      loteId: LOTE,
      cantidad: '1.50',
    });
  });

  it('un producto sin manejo de lote no pide lote: se agrega con productoId y cantidad, sin loteId', async () => {
    const jeringa = { ...producto('INSUMO'), nombre: 'Jeringa 3 ml', manejaLote: false, lotes: [] };
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion({ servicios: [linea] }) },
      'GET /api/farmacia/productos': { status: 200, body: { items: [jeringa] } },
      'POST /api/atenciones/a-1/insumos': { status: 201, body: { lineaId: 'l-3' } },
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole('button', { name: 'Agregar insumo' }));
    await usuario.type(screen.getByRole('textbox', { name: /Buscar insumo en Farmacia/ }), 'jer');
    await usuario.click(screen.getByRole('button', { name: 'Buscar' }));
    await usuario.click(await screen.findByRole('button', { name: /^Elegir/ }));
    expect(screen.queryByLabelText(/^Lote/)).not.toBeInTheDocument();
    await usuario.click(
      within(screen.getByRole('form', { name: 'Agregar insumo' })).getByRole('button', {
        name: 'Agregar insumo',
      }),
    );
    expect(await screen.findByText('Insumo agregado.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'POST')!.body).toEqual({
      productoId: PRODUCTO,
      cantidad: '1',
    });
  });

  it('una vacuna exige la dosis y envía la próxima dosis elegida', async () => {
    const { llamadas, usuario } = await buscarYElegir('VACUNA', {
      'POST /api/atenciones/a-1/insumos': {
        status: 201,
        body: { lineaId: 'l-2', proximaDosisFecha: '2027-12-02' },
      },
    });
    const enviar = within(screen.getByRole('form', { name: 'Agregar insumo' })).getByRole(
      'button',
      { name: 'Agregar insumo' },
    );
    expect(enviar).toBeDisabled();
    await usuario.type(screen.getByLabelText(/^Dosis/), 'RABIA');
    expect(enviar).toBeEnabled();
    await usuario.type(screen.getByLabelText(/Próxima dosis/), '2027-12-02');
    await usuario.click(enviar);
    expect(await screen.findByText('Insumo agregado.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'POST')!.body).toEqual({
      productoId: PRODUCTO,
      loteId: LOTE,
      cantidad: '1',
      dosisCodigo: 'RABIA',
      proximaDosisFecha: '2027-12-02',
    });
  });

  it('avisa la existencia insuficiente que informa el servidor y muestra los errores de campo (dosis que no corresponde)', async () => {
    let intento = 0;
    const { usuario } = await buscarYElegir('VACUNA', {
      'POST /api/atenciones/a-1/insumos': () =>
        intento++ === 0
          ? error(
              422,
              'DOSIS_NO_CORRESPONDE',
              'La dosis no corresponde al esquema de la especie.',
              [{ campo: 'dosisCodigo', problema: 'No está en el esquema' }],
            )
          : { status: 201, body: { lineaId: 'l-2', advertencias: ['EXISTENCIA_INSUFICIENTE'] } },
    });
    const enviar = within(screen.getByRole('form', { name: 'Agregar insumo' })).getByRole(
      'button',
      { name: 'Agregar insumo' },
    );
    await usuario.type(screen.getByLabelText(/^Dosis/), 'OTRA');
    await usuario.click(enviar);
    expect(
      await screen.findByText('La dosis no corresponde al esquema de la especie.'),
    ).toBeInTheDocument();
    await usuario.clear(screen.getByLabelText(/^Dosis/));
    await usuario.type(screen.getByLabelText(/^Dosis/), 'RABIA');
    await usuario.click(enviar);
    expect(await screen.findByText(/no tiene existencia suficiente/)).toBeInTheDocument();
  });
});

describe('Servicios e insumos aplicados: solo lectura', () => {
  it('en una atención finalizada o de otro veterinario no hay botones para agregar ni quitar', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': {
        status: 200,
        body: atencion({
          estado: 'FINALIZADA',
          finalizadaEn: '2026-12-01T23:40:00-05:00',
          servicios: [linea],
        }),
      },
    });
    renderizarApp('/atenciones/a-1', vet());
    expect(await screen.findByText(/Consulta general × 1/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Agregar servicio' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Agregar insumo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Quitar/ })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText('Servicios e insumos aplicados')).toBeInTheDocument(),
    );
  });

  it('otro veterinario ve las líneas pero no puede cambiarlas', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': {
        status: 200,
        body: atencion({ veterinario: { usuarioId: 'u-9', nombre: 'Otro' }, servicios: [linea] }),
      },
    });
    renderizarApp('/atenciones/a-1', vet());
    expect(await screen.findByText(/Consulta general × 1/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Agregar servicio' })).not.toBeInTheDocument();
  });
});
