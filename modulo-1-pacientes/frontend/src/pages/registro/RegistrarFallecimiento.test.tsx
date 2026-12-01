// Feature M1-005
// «Registrar fallecimiento» dentro de la ficha de la mascota, con `fetch` simulado (no contra el
// backend vivo ni con M0 real): permisos, la ventana con su advertencia de irreversibilidad, las
// reglas de la fecha antes de enviar, el cuerpo que se envía, los errores del servidor y cómo se
// ve una mascota fallecida.
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';
import { formatearFechaDeCalendario, hoyEnLaClinica } from './etiquetasDeMascotas';
import { validarFallecimiento } from './RegistrarFallecimiento';

const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
};
const ana = {
  tutorId: 't-1',
  tipoDocumento: 'CC',
  numeroDocumento: '1082345678',
  nombres: 'Ana Pérez',
  apellidos: null,
  nombre: 'Ana Pérez',
  email: null,
  telefono: '3001234567',
  direccion: null,
  ciudad: null,
  aceptaRecordatorios: true,
  version: 1,
  actualizadoEn: '2026-12-03T10:00:00-05:00',
  mascotasActivas: 1,
};
const especies = {
  items: [
    {
      especieId: 'e-1',
      codigo: 'CANINO',
      nombre: 'Canino',
      activa: true,
      version: 1,
      razas: [{ razaId: 'r-1', nombre: 'Labrador', activa: true, version: 1 }],
    },
  ],
};
const mascota = (extra: Record<string, unknown> = {}) => ({
  mascotaId: 'm-1',
  tutorId: 't-1',
  numeroHistoria: 'HC-000124',
  nombre: 'Firulais',
  especieId: 'e-1',
  razaId: 'r-1',
  sexo: 'MACHO',
  fechaNacimiento: '2023-05-01',
  fechaNacimientoEstimada: false,
  edad: { anios: 3, meses: 6, aproximada: false },
  color: null,
  microchip: null,
  esterilizado: false,
  tamano: 'GRANDE',
  pesoKg: '12.50',
  alergias: null,
  condicionesCronicas: null,
  alertaComportamiento: null,
  alertas: [],
  estado: 'ACTIVA',
  fallecimiento: null,
  version: 2,
  actualizadoEn: '2026-12-03T10:00:00-05:00',
  ...extra,
});
const rutas = (extra: Record<string, any> = {}) => ({
  ...base,
  'GET /api/especies': { status: 200, body: especies },
  'GET /api/tutores': {
    status: 200,
    body: { items: [ana], pagina: 1, tamanoPagina: 10, total: 1 },
  },
  'GET /api/tutores/t-1/mascotas': { status: 200, body: { items: [mascota()] } },
  ...extra,
});
const abrir = (roles = ['RECEPCIONISTA']) => renderizarApp('/mascotas', sesionDePrueba({ roles }));
const buscarTutor = async () => {
  await userEvent.type(
    screen.getByLabelText('Buscar al tutor por nombre, apellido o documento'),
    '1082345678',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Buscar tutor' }));
  await screen.findByRole('table', { name: 'Mascotas' });
};
const hoy = () => hoyEnLaClinica('America/Bogota');
const ayer = () => hoyEnLaClinica('America/Bogota', new Date(Date.now() - 86_400_000));
const abrirVentana = async () => {
  await userEvent.click(
    screen.getByRole('button', { name: 'Registrar el fallecimiento de Firulais' }),
  );
  return screen.getByRole('dialog');
};
const escribirFecha = (dialogo: HTMLElement, valor: string) =>
  fireEvent.change(within(dialogo).getByLabelText(/Fecha del fallecimiento/), {
    target: { value: valor },
  });

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('Registrar fallecimiento: permisos', () => {
  it('recepción y veterinaria ven la acción en una mascota activa; administración no', async () => {
    for (const [rol, ve] of [
      ['RECEPCIONISTA', true],
      ['VETERINARIO', true],
      ['ADMIN_CLINICA', false],
    ] as const) {
      sessionStorage.clear();
      vi.restoreAllMocks();
      instalarFetch(rutas());
      const { unmount } = abrir([rol]);
      await buscarTutor();
      const boton = screen.queryByRole('button', {
        name: 'Registrar el fallecimiento de Firulais',
      });
      expect(boton !== null, rol).toBe(ve);
      unmount();
    }
  });

  it('una mascota fallecida no ofrece ninguna acción y muestra cuándo, de qué y quién lo registró', async () => {
    instalarFetch(
      rutas({
        'GET /api/tutores/t-1/mascotas': {
          status: 200,
          body: {
            items: [
              mascota({
                estado: 'FALLECIDA',
                fallecimiento: {
                  fecha: '2026-12-04',
                  causa: 'Insuficiencia renal',
                  registradoPor: 'u-1',
                  registradaEn: '2026-12-05T09:00:00-05:00',
                },
              }),
            ],
          },
        },
      }),
    );
    abrir();
    await buscarTutor();
    const tabla = screen.getByRole('table', { name: 'Mascotas' });
    expect(within(tabla).getByText('Fallecida')).toBeInTheDocument();
    expect(
      within(tabla).getByText(
        /Falleció el 04 dic 2026 · Insuficiencia renal · registrado 05 dic 2026 · 09:00/,
      ),
    ).toBeInTheDocument();
    expect(within(tabla).queryByRole('button')).toBeNull();
  });
});

describe('Registrar fallecimiento: la ventana', () => {
  it('advierte que no se puede deshacer, conserva la historia y limita la fecha entre el nacimiento y hoy', async () => {
    instalarFetch(rutas());
    abrir();
    await buscarTutor();
    const dialogo = await abrirVentana();
    expect(within(dialogo).getByText('Este registro no se puede deshacer')).toBeInTheDocument();
    expect(within(dialogo).getByText(/Se conserva toda su historia clínica/)).toBeInTheDocument();
    const fecha = within(dialogo).getByLabelText(/Fecha del fallecimiento/);
    expect(fecha).toHaveAttribute('type', 'date');
    expect(fecha).toHaveAttribute('min', '2023-05-01');
    expect(fecha).toHaveAttribute('max', hoy());
    expect(
      within(dialogo).getByText('Entre el nacimiento (01 may 2023) y hoy.'),
    ).toBeInTheDocument();
  });

  it('Fecha imposible: antes del nacimiento o futura, avisa sin llamar al servidor', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    await buscarTutor();
    const dialogo = await abrirVentana();
    escribirFecha(dialogo, '2023-04-30');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Registrar fallecimiento' }));
    expect(
      await within(dialogo).findByText('La fecha debe estar entre el nacimiento y hoy.'),
    ).toBeInTheDocument();
    escribirFecha(dialogo, '2999-01-01');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Registrar fallecimiento' }));
    expect(
      within(dialogo).getByText('La fecha debe estar entre el nacimiento y hoy.'),
    ).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });

  it('sin fecha pide elegirla y una causa de más de 500 caracteres se marca antes de enviar', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    await buscarTutor();
    const dialogo = await abrirVentana();
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Registrar fallecimiento' }));
    expect(within(dialogo).getByText('Elija la fecha del fallecimiento.')).toBeInTheDocument();
    escribirFecha(dialogo, ayer());
    fireEvent.change(within(dialogo).getByLabelText(/Causa/), {
      target: { value: 'a'.repeat(501) },
    });
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Registrar fallecimiento' }));
    expect(within(dialogo).getByText('Máximo 500 caracteres.')).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });

  it('las reglas locales: extremos válidos y la mascota sin fecha de nacimiento', () => {
    expect(
      validarFallecimiento({ fecha: '2023-05-01', causa: '' }, '2023-05-01', '2026-12-05'),
    ).toEqual({});
    expect(
      validarFallecimiento({ fecha: '2026-12-05', causa: '' }, '2023-05-01', '2026-12-05'),
    ).toEqual({});
    expect(validarFallecimiento({ fecha: '1999-01-01', causa: '' }, null, '2026-12-05')).toEqual(
      {},
    );
    expect(
      validarFallecimiento({ fecha: '2026-12-06', causa: '' }, null, '2026-12-05').fecha,
    ).toBeDefined();
    expect(formatearFechaDeCalendario('2026-12-04')).toBe('04 dic 2026');
  });
});

describe('Registrar fallecimiento: enviar', () => {
  it('Registro: envía fecha, causa y versión; avisa, cierra y la lista ya la muestra «Fallecida»', async () => {
    let registrada = false;
    const llamadas = instalarFetch(
      rutas({
        'POST /api/mascotas/m-1/fallecimiento': () => {
          registrada = true;
          return { status: 200, body: { mascotaId: 'm-1', estado: 'FALLECIDA', version: 3 } };
        },
        'GET /api/tutores/t-1/mascotas': () => ({
          status: 200,
          body: {
            items: [
              registrada
                ? mascota({
                    estado: 'FALLECIDA',
                    version: 3,
                    fallecimiento: {
                      fecha: ayer(),
                      causa: 'Vejez',
                      registradoPor: 'u-1',
                      registradaEn: null,
                    },
                  })
                : mascota(),
            ],
          },
        }),
      }),
    );
    abrir(['VETERINARIO']);
    await buscarTutor();
    const dialogo = await abrirVentana();
    escribirFecha(dialogo, ayer());
    fireEvent.change(within(dialogo).getByLabelText(/Causa/), { target: { value: '  Vejez  ' } });
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Registrar fallecimiento' }));

    expect(await screen.findByText(/Se registró el fallecimiento de Firulais/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    const envio = llamadas.find((l) => l.method === 'POST')!;
    expect(envio.path).toBe('/api/mascotas/m-1/fallecimiento');
    expect(envio.body).toEqual({ fecha: ayer(), causa: 'Vejez', version: 2 });
    const tabla = await screen.findByRole('table', { name: 'Mascotas' });
    expect(await within(tabla).findByText('Fallecida')).toBeInTheDocument();
    expect(within(tabla).queryByRole('button')).toBeNull();
  });

  it('la causa es opcional: en blanco no viaja', async () => {
    const llamadas = instalarFetch(
      rutas({
        'POST /api/mascotas/m-1/fallecimiento': {
          status: 200,
          body: { mascotaId: 'm-1', estado: 'FALLECIDA', version: 3 },
        },
      }),
    );
    abrir();
    await buscarTutor();
    const dialogo = await abrirVentana();
    escribirFecha(dialogo, hoy());
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Registrar fallecimiento' }));
    await screen.findByText(/Se registró el fallecimiento/);
    expect(llamadas.find((l) => l.method === 'POST')!.body).toEqual({ fecha: hoy(), version: 2 });
  });

  it('si el servidor rechaza la fecha, la deja en el campo y la ventana sigue abierta', async () => {
    instalarFetch(
      rutas({
        'POST /api/mascotas/m-1/fallecimiento': error(
          400,
          'FECHA_FALLECIMIENTO_INVALIDA',
          'La fecha debe estar entre el nacimiento y hoy.',
        ),
      }),
    );
    abrir();
    await buscarTutor();
    const dialogo = await abrirVentana();
    escribirFecha(dialogo, ayer());
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Registrar fallecimiento' }));
    expect(
      (await within(dialogo).findAllByText('La fecha debe estar entre el nacimiento y hoy.'))
        .length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('Doble registro: si ya estaba fallecida avisa, cierra y recarga', async () => {
    const llamadas = instalarFetch(
      rutas({
        'POST /api/mascotas/m-1/fallecimiento': error(
          409,
          'MASCOTA_FALLECIDA',
          'La mascota está registrada como fallecida.',
        ),
      }),
    );
    abrir();
    await buscarTutor();
    const dialogo = await abrirVentana();
    escribirFecha(dialogo, ayer());
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Registrar fallecimiento' }));
    expect(
      await screen.findByText('La mascota está registrada como fallecida.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(llamadas.filter((l) => l.path === '/api/tutores/t-1/mascotas').length).toBe(2);
  });

  it('ante un conflicto de versión avisa, cierra y recarga', async () => {
    const llamadas = instalarFetch(
      rutas({
        'POST /api/mascotas/m-1/fallecimiento': error(
          409,
          'VERSION_EN_CONFLICTO',
          'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
        ),
      }),
    );
    abrir();
    await buscarTutor();
    const dialogo = await abrirVentana();
    escribirFecha(dialogo, ayer());
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Registrar fallecimiento' }));
    expect(await screen.findByText(/Otra persona modificó el recurso/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(llamadas.filter((l) => l.path === '/api/tutores/t-1/mascotas').length).toBe(2);
  });

  it('cancelar cierra la ventana sin llamar al servidor', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    await buscarTutor();
    const dialogo = await abrirVentana();
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });
});
