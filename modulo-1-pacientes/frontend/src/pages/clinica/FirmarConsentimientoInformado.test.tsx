// Feature M1-012
// Sección «Consentimiento» de «Atención clínica» y hoja para imprimir, con `fetch` simulado y un lienzo
// simulado (jsdom no dibuja): visible solo cuando aplica, registrar con el cuerpo exacto (tutor y persona
// autorizada con su relación), la firma obligatoria, los errores del servidor, la lista de firmados con
// su enlace, la solo lectura y la hoja de impresión con su ruta protegida.
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';
import { PLANTILLA_DE_CONSENTIMIENTO } from './plantillasDeConsentimiento';

const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
};
const vet = () => sesionDePrueba({ roles: ['VETERINARIO'], nombre: 'Dra. Laura Gómez' });
const cirugia = {
  lineaId: 'l-1',
  servicioId: 's-1',
  codigo: 'SRV-1',
  nombre: 'Esterilización',
  cantidad: 1,
  precioBase: null,
  requiereConsentimiento: true,
};
const consulta = { ...cirugia, lineaId: 'l-2', nombre: 'Consulta', requiereConsentimiento: false };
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
  motivo: 'Esterilización',
  anamnesis: null,
  diagnosticoPresuntivo: null,
  diagnosticoDefinitivo: null,
  planTratamiento: null,
  observaciones: null,
  examenFisico: null,
  servicios: [cirugia],
  insumos: [],
  receta: null,
  consentimientos: [],
  version: 3,
  ...extra,
});
const firmado = {
  consentimientoId: 'c-1',
  tipo: 'CIRUGIA',
  servicioLineaId: null,
  firmante: {
    tipo: 'AUTORIZADO',
    nombre: 'Luis Pérez',
    tipoDocumento: 'CC',
    numeroDocumento: '79123456',
    relacionConTutor: 'Hermano del tutor',
  },
  firmadoEn: '2026-12-01T22:55:00-05:00',
};

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  // jsdom no implementa el lienzo: un contexto que no dibuja y un PNG fijo.
  const contexto = {
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    clearRect: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(contexto as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA');
});

const firmarEnElLienzo = () => {
  const lienzo = screen.getByLabelText('Lienzo de la firma');
  fireEvent.pointerDown(lienzo, { clientX: 10, clientY: 10, pointerId: 1 });
  fireEvent.pointerMove(lienzo, { clientX: 60, clientY: 40, pointerId: 1 });
  fireEvent.pointerUp(lienzo, { pointerId: 1 });
};
async function llenarFirmante(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(screen.getByLabelText(/^Nombre del firmante/), 'Ana Pérez');
  await usuario.type(screen.getByLabelText(/^Número de documento del firmante/), '1082345678');
}

describe('Consentimiento: cuándo se ve', () => {
  it('no se ve si ningún servicio lo requiere y no hay firmados', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion({ servicios: [consulta] }) },
    });
    renderizarApp('/atenciones/a-1', vet());
    expect(await screen.findByText('Receta')).toBeInTheDocument();
    expect(screen.queryByText('Consentimiento informado')).not.toBeInTheDocument();
  });

  it('con un servicio que lo requiere avisa que sin consentimiento no se finaliza', async () => {
    instalarFetch({ ...base, 'GET /api/atenciones/a-1': { status: 200, body: atencion() } });
    renderizarApp('/atenciones/a-1', vet());
    expect(await screen.findByText('Consentimiento informado')).toBeInTheDocument();
    expect(screen.getByText('Falta el consentimiento')).toBeInTheDocument();
  });
});

describe('Consentimiento: registrar', () => {
  it('firma el tutor: manda el cuerpo exacto con el texto fijo del tipo y la firma en base64', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion() },
      'POST /api/atenciones/a-1/consentimientos': {
        status: 201,
        body: { consentimientoId: 'c-9', firmadoEn: '2026-12-01T22:55:00-05:00' },
      },
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    await screen.findByText('Consentimiento informado');
    await llenarFirmante(usuario);
    firmarEnElLienzo();
    await usuario.click(screen.getByRole('button', { name: 'Registrar consentimiento' }));
    expect(await screen.findByText('Consentimiento registrado.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'POST')!.body).toEqual({
      tipo: 'CIRUGIA',
      texto: PLANTILLA_DE_CONSENTIMIENTO.CIRUGIA,
      firmante: {
        tipo: 'TUTOR',
        nombre: 'Ana Pérez',
        tipoDocumento: 'CC',
        numeroDocumento: '1082345678',
      },
      firmaPng: 'AAAA',
    });
  });

  it('firma una persona autorizada: pide su relación con el tutor (libre) y la manda; con el tutor no se muestra', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion() },
      'POST /api/atenciones/a-1/consentimientos': {
        status: 201,
        body: { consentimientoId: 'c-9', firmadoEn: '2026-12-01T22:55:00-05:00' },
      },
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    await screen.findByText('Consentimiento informado');
    expect(screen.queryByLabelText(/Relación con el tutor/)).not.toBeInTheDocument();
    await usuario.selectOptions(screen.getByLabelText(/^Quién firma/), 'AUTORIZADO');
    await usuario.type(screen.getByLabelText(/Relación con el tutor/), 'Hermano del tutor');
    await llenarFirmante(usuario);
    await usuario.selectOptions(screen.getByLabelText(/^Tipo de consentimiento/), 'ANESTESIA');
    await usuario.selectOptions(screen.getByLabelText(/^Servicio que lo exige/), 'l-1');
    // El veterinario completa el texto fijo antes de la firma.
    await usuario.type(screen.getByLabelText(/^Texto del consentimiento/), ' Ayuno de 12 horas.');
    firmarEnElLienzo();
    await usuario.click(screen.getByRole('button', { name: 'Registrar consentimiento' }));
    await screen.findByText('Consentimiento registrado.');
    expect(llamadas.find((l) => l.method === 'POST')!.body).toEqual({
      tipo: 'ANESTESIA',
      servicioLineaId: 'l-1',
      texto: `${PLANTILLA_DE_CONSENTIMIENTO.ANESTESIA} Ayuno de 12 horas.`,
      firmante: {
        tipo: 'AUTORIZADO',
        nombre: 'Ana Pérez',
        tipoDocumento: 'CC',
        numeroDocumento: '1082345678',
        relacionConTutor: 'Hermano del tutor',
      },
      firmaPng: 'AAAA',
    });
  });

  it('sin firma en el lienzo no se envía nada', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion() },
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    await screen.findByText('Consentimiento informado');
    await llenarFirmante(usuario);
    await usuario.click(screen.getByRole('button', { name: 'Registrar consentimiento' }));
    expect(await screen.findByText('Pida al tutor que firme en el recuadro.')).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });

  it('una firma que pesa más de 200 KB no sale de la pantalla', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      `data:image/png;base64,${'A'.repeat(300 * 1024)}`,
    );
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion() },
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    await screen.findByText('Consentimiento informado');
    await llenarFirmante(usuario);
    firmarEnElLienzo();
    await usuario.click(screen.getByRole('button', { name: 'Registrar consentimiento' }));
    expect(
      await screen.findByText('La firma debe ser un PNG de hasta 200 KB.'),
    ).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });

  it('muestra el error del servidor (firma inválida) tal cual', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion() },
      'POST /api/atenciones/a-1/consentimientos': error(
        400,
        'FIRMA_INVALIDA',
        'La firma debe ser un PNG de hasta 200 KB.',
      ),
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    await screen.findByText('Consentimiento informado');
    await llenarFirmante(usuario);
    firmarEnElLienzo();
    await usuario.click(screen.getByRole('button', { name: 'Registrar consentimiento' }));
    expect(
      await screen.findByText('La firma debe ser un PNG de hasta 200 KB.'),
    ).toBeInTheDocument();
  });

  it('cambiar el tipo carga el texto fijo de ese tipo', async () => {
    instalarFetch({ ...base, 'GET /api/atenciones/a-1': { status: 200, body: atencion() } });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    await screen.findByText('Consentimiento informado');
    await usuario.selectOptions(screen.getByLabelText(/^Tipo de consentimiento/), 'EUTANASIA');
    expect(screen.getByLabelText(/^Texto del consentimiento/)).toHaveValue(
      PLANTILLA_DE_CONSENTIMIENTO.EUTANASIA,
    );
  });
});

describe('Consentimiento: firmados', () => {
  it('lista los firmados con quién firmó, su relación y el enlace a la hoja; ya no avisa que falta', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion({ consentimientos: [firmado] }) },
    });
    renderizarApp('/atenciones/a-1', vet());
    const lista = await screen.findByRole('list', { name: 'Consentimientos firmados' });
    expect(
      within(lista).getByText(/Luis Pérez \(autorizado: Hermano del tutor\)/),
    ).toBeInTheDocument();
    expect(within(lista).getByRole('link', { name: 'Ver para imprimir' })).toHaveAttribute(
      'href',
      '/consentimientos/c-1/imprimir',
    );
    expect(screen.queryByText('Falta el consentimiento')).not.toBeInTheDocument();
  });

  it('en una atención finalizada solo se leen: sin formulario ni botones para cambiarlos', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': {
        status: 200,
        body: atencion({ estado: 'FINALIZADA', consentimientos: [firmado] }),
      },
    });
    renderizarApp('/atenciones/a-1', vet());
    await screen.findByRole('list', { name: 'Consentimientos firmados' });
    expect(
      screen.queryByRole('form', { name: 'Registrar consentimiento' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Quitar|Editar|Borrar consentimiento/ }),
    ).not.toBeInTheDocument();
  });
});

describe('Hoja del consentimiento para imprimir', () => {
  const hoja = {
    ...firmado,
    atencionId: 'a-1',
    texto: 'Autorizo la cirugía.',
    firmaPng: 'AAAA',
    mascota: { mascotaId: 'm-1', nombre: 'Luna', numeroHistoria: 'HC-000001' },
    tutor: {
      tutorId: 't-1',
      nombre: 'Ana Pérez',
      tipoDocumento: 'CC',
      numeroDocumento: '1082345678',
    },
    veterinario: { usuarioId: 'u-1', nombre: 'Dra. Laura Gómez' },
  };

  it('muestra la mascota, el tutor, el texto aceptado, el firmante con su relación, la firma y la hora', async () => {
    instalarFetch({ ...base, 'GET /api/consentimientos/c-1': { status: 200, body: hoja } });
    renderizarApp('/consentimientos/c-1/imprimir', vet());
    expect(
      await screen.findByRole('heading', { name: 'Consentimiento informado: Cirugía' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Luna \(historia HC-000001\)/)).toBeInTheDocument();
    expect(screen.getByText(/Ana Pérez · CC 1082345678/)).toBeInTheDocument();
    expect(screen.getByText('Autorizo la cirugía.')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Luis Pérez · CC 79123456 · persona autorizada por el tutor \(Hermano del tutor\)/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByAltText('Firma de Luis Pérez')).toHaveAttribute(
      'src',
      'data:image/png;base64,AAAA',
    );
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
  });

  it('un rol sin acceso a atenciones no ve la hoja y no se pide al servidor', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/consentimientos/c-1': { status: 200, body: hoja },
    });
    renderizarApp('/consentimientos/c-1/imprimir', sesionDePrueba({ roles: ['RECEPCIONISTA'] }));
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
    expect(llamadas.some((l) => l.path === '/api/consentimientos/c-1')).toBe(false);
  });

  it('un consentimiento inexistente muestra el error del servidor', async () => {
    instalarFetch({
      ...base,
      'GET /api/consentimientos/c-1': error(
        404,
        'CONSENTIMIENTO_NO_ENCONTRADO',
        'El consentimiento no existe.',
      ),
    });
    renderizarApp('/consentimientos/c-1/imprimir', vet());
    expect(await screen.findByText('El consentimiento no existe.')).toBeInTheDocument();
  });
});
