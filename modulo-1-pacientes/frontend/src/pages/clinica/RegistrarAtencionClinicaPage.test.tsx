// Feature M1-009
// Feature M2-013
// Pantalla «Atención clínica» con `fetch` simulado (no contra el backend vivo ni con M0 real):
// permisos, «Mis borradores» (cargando, vacío, con datos), la apertura con sus reglas (la evolución
// pide la hospitalización), guardar el borrador con el cuerpo exacto, finalizar (guarda y finaliza),
// el aviso de «sin servicios», el conflicto de versión (recarga), solo lectura para otro veterinario
// o una atención finalizada, y las fechas en la zona de la clínica.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';
import { validarApertura } from './etiquetasDeAtenciones';

const MASCOTA = '9a8b7c6d-5e4f-4a3b-8c1d-0e9f8a7b6c5d';
const HOSP = 'd4e5f6a7-b8c9-4dae-9f20-3b4c5d6e7f80';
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
  mascota: { mascotaId: MASCOTA, nombre: 'Luna' },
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

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Atención clínica: permisos y menú', () => {
  it('el veterinario abre la pantalla «Atención clínica»', async () => {
    instalarFetch({ ...base, 'GET /api/atenciones': { status: 200, body: { items: [] } } });
    renderizarApp('/atenciones', vet());
    expect(await screen.findByRole('heading', { name: 'Atención clínica' })).toBeInTheDocument();
    expect(screen.getAllByText('Atención clínica').length).toBeGreaterThan(0);
  });

  it('un rol sin permiso ve «Sin permiso»', async () => {
    instalarFetch({ ...base });
    renderizarApp('/atenciones', sesionDePrueba({ roles: ['RECEPCIONISTA'] }));
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
  });
});

describe('Atención clínica: mis borradores y apertura', () => {
  it('sin borradores muestra el estado vacío; con borradores, la lista con la hora de la clínica', async () => {
    instalarFetch({ ...base, 'GET /api/atenciones': { status: 200, body: { items: [] } } });
    const { unmount } = renderizarApp('/atenciones', vet());
    expect(await screen.findByText('No tiene borradores')).toBeInTheDocument();
    unmount();
    vi.restoreAllMocks();
    instalarFetch({
      ...base,
      'GET /api/atenciones': {
        status: 200,
        body: {
          items: [
            {
              atencionId: 'a-1',
              tipo: 'URGENCIA',
              mascota: { mascotaId: MASCOTA, nombre: 'Luna' },
              motivo: 'Vómito',
              iniciadaEn: '2026-12-02T03:55:00Z',
              version: 1,
            },
          ],
        },
      },
    });
    renderizarApp('/atenciones', vet());
    expect(await screen.findByText(/Luna · Urgencia/)).toBeInTheDocument();
    expect(screen.getByText(/01 dic 2026 · 22:55/)).toBeInTheDocument();
  });

  it('si la lista no carga muestra el error y permite reintentar', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones': error(500, 'ERROR_INTERNO', 'Falla de prueba.'),
    });
    renderizarApp('/atenciones', vet());
    expect(await screen.findByText('Falla de prueba.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reintentar/i })).toBeInTheDocument();
  });

  it('abre una atención desde la cita: manda mascota, tipo, cita y motivo con la sede activa y va al detalle', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones': { status: 200, body: { items: [] } },
      'POST /api/atenciones': {
        status: 201,
        body: {
          atencionId: 'a-1',
          estado: 'BORRADOR',
          iniciadaEn: '2026-12-01T22:55:00-05:00',
          version: 1,
        },
      },
      'GET /api/atenciones/a-1': { status: 200, body: atencion() },
    });
    const cita = 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e7f';
    renderizarApp(`/atenciones?mascotaId=${MASCOTA}&citaId=${cita}`, vet());
    const usuario = userEvent.setup();
    await usuario.type(await screen.findByLabelText(/Motivo de consulta/), 'Vómito');
    await usuario.click(screen.getByRole('button', { name: 'Abrir atención' }));
    expect(await screen.findByRole('heading', { name: /Atención de Luna/ })).toBeInTheDocument();
    const envio = llamadas.find((l) => l.method === 'POST')!;
    expect(envio.body).toEqual({
      mascotaId: MASCOTA,
      tipo: 'CONSULTA',
      citaId: cita,
      motivo: 'Vómito',
    });
  });

  it('el enlace de evolución del tablero selecciona EVOLUCION y llena la hospitalización', async () => {
    instalarFetch({ ...base, 'GET /api/atenciones': { status: 200, body: { items: [] } } });
    renderizarApp(`/atenciones?mascotaId=${MASCOTA}&hospitalizacionId=${HOSP}`, vet());
    expect(await screen.findByLabelText(/Tipo de atención/)).toHaveValue('EVOLUCION');
    expect(screen.getByLabelText(/Hospitalización/)).toHaveValue(HOSP);
  });

  it('el enlace con solo la mascota selecciona CONSULTA', async () => {
    instalarFetch({ ...base, 'GET /api/atenciones': { status: 200, body: { items: [] } } });
    renderizarApp(`/atenciones?mascotaId=${MASCOTA}`, vet());
    expect(await screen.findByLabelText(/Tipo de atención/)).toHaveValue('CONSULTA');
    expect(screen.queryByLabelText(/Hospitalización/)).toBeNull();
  });

  it('una evolución pide la hospitalización y no se envía sin ella', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones': { status: 200, body: { items: [] } },
    });
    renderizarApp(`/atenciones?mascotaId=${MASCOTA}`, vet());
    const usuario = userEvent.setup();
    await usuario.selectOptions(await screen.findByLabelText(/Tipo de atención/), 'EVOLUCION');
    await usuario.click(screen.getByRole('button', { name: 'Abrir atención' }));
    expect(
      await screen.findByText('Una evolución debe indicar la hospitalización.'),
    ).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });

  it('muestra el aviso del servidor junto al formulario (mascota fallecida)', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones': { status: 200, body: { items: [] } },
      'POST /api/atenciones': error(
        409,
        'MASCOTA_FALLECIDA',
        'La mascota está registrada como fallecida.',
      ),
    });
    renderizarApp(`/atenciones?mascotaId=${MASCOTA}`, vet());
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Abrir atención' }));
    expect(
      await screen.findByText('La mascota está registrada como fallecida.'),
    ).toBeInTheDocument();
  });

  it('las reglas de apertura: mascota válida, cita válida, hospitalización solo en evolución', () => {
    const ok = {
      mascotaId: MASCOTA,
      tipo: 'CONSULTA',
      citaId: '',
      hospitalizacionId: '',
      motivo: '',
    };
    expect(validarApertura(ok)).toEqual({});
    expect(validarApertura({ ...ok, mascotaId: 'x' })).toHaveProperty('mascotaId');
    expect(validarApertura({ ...ok, citaId: 'x' })).toHaveProperty('citaId');
    expect(validarApertura({ ...ok, tipo: 'EVOLUCION' })).toHaveProperty('hospitalizacionId');
    expect(validarApertura({ ...ok, tipo: 'EVOLUCION', hospitalizacionId: HOSP })).toEqual({});
    expect(validarApertura({ ...ok, hospitalizacionId: HOSP })).toHaveProperty('hospitalizacionId');
    expect(validarApertura({ ...ok, motivo: 'x'.repeat(5001) })).toHaveProperty('motivo');
  });
});

describe('Atención clínica: editar, finalizar y descartar', () => {
  it('guarda el borrador con el examen físico y el cuerpo exacto (texto para decimales, número para enteros)', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion() },
      'PUT /api/atenciones/a-1': {
        status: 200,
        body: { atencionId: 'a-1', estado: 'BORRADOR', version: 2 },
      },
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    await usuario.type(await screen.findByLabelText('Peso (kg)'), '12.4');
    await usuario.type(screen.getByLabelText('Frecuencia cardíaca'), '110');
    await usuario.type(screen.getByLabelText('Anamnesis'), 'Come bien');
    await usuario.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByText('Borrador guardado.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'PUT')!.body).toEqual({
      motivo: 'Vómito',
      anamnesis: 'Come bien',
      examenFisico: { pesoKg: '12.4', frecuenciaCardiaca: 110 },
      version: 1,
    });
  });

  it('finalizar guarda y finaliza con la versión nueva y muestra la hora en la zona de la clínica', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': {
        status: 200,
        body: atencion({
          servicios: [
            {
              lineaId: 'l-1',
              servicioId: 's',
              codigo: 'URG-001',
              nombre: 'Consulta de urgencia',
              cantidad: 1,
              precioBase: null,
            },
          ],
        }),
      },
      'PUT /api/atenciones/a-1': {
        status: 200,
        body: { atencionId: 'a-1', estado: 'BORRADOR', version: 2 },
      },
      'POST /api/atenciones/a-1/finalizar': {
        status: 200,
        body: { estado: 'FINALIZADA', finalizadaEn: '2026-12-01T23:40:00-05:00' },
      },
    });
    renderizarApp('/atenciones/a-1', vet());
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Finalizar atención' }));
    expect(
      await screen.findByText(/Atención finalizada el 01 dic 2026 · 23:40/),
    ).toBeInTheDocument();
    expect(llamadas.find((l) => l.path.endsWith('/finalizar'))!.body).toEqual({ version: 2 });
  });

  it('sin servicios, el aviso de la spec aparece y la atención sigue en borrador', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion() },
      'PUT /api/atenciones/a-1': {
        status: 200,
        body: { atencionId: 'a-1', estado: 'BORRADOR', version: 2 },
      },
      'POST /api/atenciones/a-1/finalizar': error(
        409,
        'ATENCION_SIN_SERVICIOS',
        'La atención necesita al menos un servicio para finalizarse.',
      ),
    });
    renderizarApp('/atenciones/a-1', vet());
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Finalizar atención' }));
    expect(
      await screen.findByText('La atención necesita al menos un servicio para finalizarse.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Borrador')).toBeInTheDocument();
    expect(screen.getByText('Sin servicios')).toBeInTheDocument();
  });

  it('ante un conflicto de versión avisa y recarga la atención vigente', async () => {
    let lecturas = 0;
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': () => ({
        status: 200,
        body: atencion({ motivo: ++lecturas > 1 ? 'Cambiado por otra persona' : 'Vómito' }),
      }),
      'PUT /api/atenciones/a-1': error(
        409,
        'VERSION_EN_CONFLICTO',
        'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
      ),
    });
    renderizarApp('/atenciones/a-1', vet());
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByText(/Otra persona modificó el recurso/)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText('Motivo de consulta')).toHaveValue('Cambiado por otra persona'),
    );
  });

  it('los errores de rango del examen salen junto al campo', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion() },
      'PUT /api/atenciones/a-1': error(
        400,
        'DATOS_INVALIDOS',
        'Uno o más datos no cumplen las reglas; revise los campos marcados.',
        [{ campo: 'examenFisico.temperaturaC', problema: 'Debe estar entre 30 y 45.' }],
      ),
    });
    renderizarApp('/atenciones/a-1', vet());
    const usuario = userEvent.setup();
    await usuario.type(await screen.findByLabelText('Temperatura (°C)'), '50');
    await usuario.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByText('Debe estar entre 30 y 45.')).toBeInTheDocument();
  });

  it('descartar vuelve a la lista', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': { status: 200, body: atencion() },
      'DELETE /api/atenciones/a-1': { status: 204 },
      'GET /api/atenciones': { status: 200, body: { items: [] } },
    });
    renderizarApp('/atenciones/a-1', vet());
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Descartar borrador' }));
    expect(await screen.findByText('No tiene borradores')).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'DELETE')).toBe(true);
  });

  it('una atención finalizada es de solo lectura: sin botones y con la sugerencia de una adenda', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': {
        status: 200,
        body: atencion({
          estado: 'FINALIZADA',
          finalizadaEn: '2026-12-01T23:40:00-05:00',
          servicios: [
            {
              lineaId: 'l-1',
              servicioId: 's',
              codigo: 'U',
              nombre: 'Consulta de urgencia',
              cantidad: 1,
              precioBase: '95000.00',
            },
          ],
        }),
      },
    });
    renderizarApp('/atenciones/a-1', vet());
    expect(await screen.findByText('Atención finalizada')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Finalizar atención' })).toBeNull();
    expect(screen.getByLabelText('Anamnesis')).toBeDisabled();
    expect(screen.getByText(/Consulta de urgencia × 1 · 95000.00/)).toBeInTheDocument();
  });

  it('el borrador de otro veterinario se lee pero no se edita', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-1': {
        status: 200,
        body: atencion({ veterinario: { usuarioId: 'u-2', nombre: 'Dr. Pablo Ruiz' } }),
      },
    });
    renderizarApp('/atenciones/a-1', vet());
    expect(await screen.findByText('Solo lectura')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar borrador' })).toBeNull();
  });

  it('una atención que no existe muestra el aviso del servidor', async () => {
    instalarFetch({
      ...base,
      'GET /api/atenciones/a-9': error(
        404,
        'ATENCION_NO_ENCONTRADA',
        'La atención no existe en la clínica.',
      ),
    });
    renderizarApp('/atenciones/a-9', vet());
    expect(await screen.findByText('La atención no existe en la clínica.')).toBeInTheDocument();
    expect(within(document.body).queryByRole('button', { name: 'Finalizar atención' })).toBeNull();
  });
});
