// Feature M1-001
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';
import { validarBorrador } from './EsquemaDeVacunacionEditor';

const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
};
const raza = (razaId: string, nombre: string, activa = true) => ({
  razaId,
  nombre,
  activa,
  version: 1,
});
const perro = {
  especieId: 'e-1',
  codigo: 'CANINO',
  nombre: 'Perro',
  activa: true,
  version: 1,
  razas: [raza('r-1', 'Criollo'), raza('r-2', 'Labrador', false)],
};
const gato = {
  especieId: 'e-2',
  codigo: 'FELINO',
  nombre: 'Gato',
  activa: true,
  version: 1,
  razas: [],
};
const dosis = (dosisCodigo: string, orden: number, extra: object = {}) => ({
  dosisCodigo,
  nombre: `Dosis ${dosisCodigo}`,
  orden,
  edadMinimaSemanas: 6,
  intervaloDias: 21,
  activa: true,
  ...extra,
});
const esquema = {
  especieId: 'e-1',
  nombre: 'Esquema canino',
  version: 3,
  actualizadoEn: '2026-11-30T20:30:00-05:00',
  dosis: [
    dosis('PRIMERA', 1),
    dosis('REFUERZO', 2, { intervaloDias: null }),
    dosis('VIEJA', 3, { activa: false }),
  ],
};
const rutas = (extra: Record<string, any> = {}) => ({
  ...base,
  'GET /api/especies': { status: 200, body: { items: [perro, gato] } },
  'GET /api/esquemas-vacunacion/e-1': { status: 200, body: esquema },
  ...extra,
});
const abrir = () => renderizarApp('/configuracion/especies', sesionDePrueba());

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('Especies y vacunas: lista y estados', () => {
  it('pide también las inactivas, muestra especies y razas y la fecha en la zona de la clínica', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    expect(await screen.findByRole('table', { name: 'Especies' })).toBeInTheDocument();
    const lista = llamadas.find((l) => l.path === '/api/especies')!;
    expect(lista.query.get('incluirInactivas')).toBe('true');
    expect(await screen.findByRole('table', { name: 'Razas de Perro' })).toBeInTheDocument();
    expect(screen.getByText('Labrador')).toBeInTheDocument();
    expect(await screen.findByText(/Última modificación: 30 nov 2026 · 20:30/)).toBeInTheDocument();
  });

  it('muestra el estado de carga y luego el vacío', async () => {
    instalarFetch(rutas({ 'GET /api/especies': { status: 200, body: { items: [] } } }));
    abrir();
    expect(await screen.findByText('Todavía no hay especies')).toBeInTheDocument();
  });

  it('un error de carga se explica y se puede reintentar', async () => {
    let intento = 0;
    instalarFetch(
      rutas({
        'GET /api/especies': () =>
          ++intento === 1
            ? error(500, 'ERROR_INTERNO', 'Falló el servidor.')
            : { status: 200, body: { items: [perro] } },
      }),
    );
    abrir();
    expect(await screen.findByText('Falló el servidor.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('table', { name: 'Especies' })).toBeInTheDocument();
  });
});

describe('Especies y razas', () => {
  it('crea una especie con su código y recarga la lista', async () => {
    const llamadas = instalarFetch(
      rutas({
        'POST /admin/especies': {
          status: 201,
          body: { ...gato, especieId: 'e-3', codigo: 'EQUINO', nombre: 'Caballo' },
        },
      }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Especies' });
    await userEvent.click(screen.getByRole('button', { name: 'Nueva especie' }));
    await userEvent.type(within(screen.getByRole('dialog')).getByLabelText(/Código/), 'equino');
    await userEvent.type(within(screen.getByRole('dialog')).getByLabelText(/Nombre/), 'Caballo');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar especie' }));
    expect(await screen.findByText('Especie creada.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'POST' && l.path === '/admin/especies')!.body).toEqual(
      {
        codigo: 'EQUINO',
        nombre: 'Caballo',
      },
    );
    expect(llamadas.filter((l) => l.path === '/api/especies').length).toBe(2);
  });

  it('un código con formato inválido se marca sin llamar al servidor', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    await screen.findByRole('table', { name: 'Especies' });
    await userEvent.click(screen.getByRole('button', { name: 'Nueva especie' }));
    await userEvent.type(within(screen.getByRole('dialog')).getByLabelText(/Código/), 'a1');
    await userEvent.type(within(screen.getByRole('dialog')).getByLabelText(/Nombre/), 'X');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar especie' }));
    expect(await screen.findByText(/de 3 a 20 letras mayúsculas/i)).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });

  it('una raza duplicada muestra el mensaje del servidor y deja la ventana abierta', async () => {
    instalarFetch(
      rutas({
        'POST /admin/especies/e-1/razas': error(
          409,
          'RAZA_DUPLICADA',
          'Ya existe una raza llamada «Criollo» en esta especie.',
        ),
      }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Razas de Perro' });
    await userEvent.click(screen.getByRole('button', { name: 'Nueva raza' }));
    await userEvent.type(within(screen.getByRole('dialog')).getByLabelText(/Nombre/), 'criollo');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar raza' }));
    expect(
      await screen.findByText('Ya existe una raza llamada «Criollo» en esta especie.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar raza' })).toBeInTheDocument();
  });

  it('desactivar una raza envía su versión y recarga', async () => {
    const llamadas = instalarFetch(
      rutas({ 'PUT /admin/razas/r-1': { status: 200, body: raza('r-1', 'Criollo', false) } }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Razas de Perro' });
    await userEvent.click(screen.getByRole('button', { name: 'Desactivar la raza Criollo' }));
    expect(await screen.findByText('Raza desactivada.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.path === '/admin/razas/r-1')!.body).toEqual({
      nombre: 'Criollo',
      activa: false,
      version: 1,
    });
  });

  it('reactivar una especie inactiva la envía como activa', async () => {
    const inactiva = { ...gato, activa: false };
    const llamadas = instalarFetch(
      rutas({
        'GET /api/especies': { status: 200, body: { items: [perro, inactiva] } },
        'PUT /admin/especies/e-2': { status: 200, body: gato },
      }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Especies' });
    await userEvent.click(screen.getByRole('button', { name: 'Reactivar Gato' }));
    expect(await screen.findByText('Especie reactivada.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.path === '/admin/especies/e-2')!.body.activa).toBe(true);
  });

  it('un conflicto de versión avisa y vuelve a leer lo vigente', async () => {
    const llamadas = instalarFetch(
      rutas({
        'PUT /admin/especies/e-2': error(
          409,
          'VERSION_EN_CONFLICTO',
          'Otra persona modificó esta especie.',
        ),
      }),
    );
    abrir();
    await screen.findByRole('table', { name: 'Especies' });
    await userEvent.click(screen.getByRole('button', { name: 'Desactivar Gato' }));
    expect(await screen.findByText('Otra persona modificó esta especie.')).toBeInTheDocument();
    await waitFor(() => expect(llamadas.filter((l) => l.path === '/api/especies').length).toBe(2));
  });
});

describe('Esquema de vacunación', () => {
  it('muestra solo las dosis activas y ofrece reincorporar las retiradas', async () => {
    instalarFetch(rutas());
    abrir();
    const form = await screen.findByRole('form', { name: 'Esquema de vacunación' });
    expect(within(form).getByLabelText('Código de la dosis 1')).toHaveValue('PRIMERA');
    expect(within(form).getByLabelText('Código de la dosis 2')).toHaveValue('REFUERZO');
    expect(within(form).queryByLabelText('Código de la dosis 3')).not.toBeInTheDocument();
    expect(
      within(form).getByRole('button', { name: 'Reincorporar Dosis VIEJA' }),
    ).toBeInTheDocument();
  });

  it('guarda el esquema con la versión leída y las dosis como están en pantalla', async () => {
    const llamadas = instalarFetch(
      rutas({
        'PUT /admin/esquemas-vacunacion/e-1': { status: 200, body: { ...esquema, version: 4 } },
      }),
    );
    abrir();
    const form = await screen.findByRole('form', { name: 'Esquema de vacunación' });
    await userEvent.click(within(form).getByRole('button', { name: 'Agregar dosis' }));
    await userEvent.type(within(form).getByLabelText('Código de la dosis 3'), 'anual');
    await userEvent.type(within(form).getByLabelText('Nombre de la dosis 3'), 'Anual');
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar esquema' }));
    expect(await screen.findByText(/Esquema guardado/)).toBeInTheDocument();
    const put = llamadas.find(
      (l) => l.method === 'PUT' && l.path === '/admin/esquemas-vacunacion/e-1',
    )!;
    expect(put.body).toEqual({
      nombre: 'Esquema canino',
      version: 3,
      dosis: [
        {
          dosisCodigo: 'PRIMERA',
          nombre: 'Dosis PRIMERA',
          orden: 1,
          edadMinimaSemanas: 6,
          intervaloDias: 21,
        },
        { dosisCodigo: 'REFUERZO', nombre: 'Dosis REFUERZO', orden: 2, edadMinimaSemanas: 6 },
        { dosisCodigo: 'ANUAL', nombre: 'Anual', orden: 3, edadMinimaSemanas: 0 },
      ],
    });
  });

  it('quitar una dosis la deja fuera del cuerpo enviado', async () => {
    const llamadas = instalarFetch(
      rutas({ 'PUT /admin/esquemas-vacunacion/e-1': { status: 200, body: esquema } }),
    );
    abrir();
    const form = await screen.findByRole('form', { name: 'Esquema de vacunación' });
    await userEvent.click(within(form).getByRole('button', { name: 'Quitar la dosis 2' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar esquema' }));
    await screen.findByText(/Esquema guardado/);
    const put = llamadas.find(
      (l) => l.method === 'PUT' && l.path === '/admin/esquemas-vacunacion/e-1',
    )!;
    expect(put.body.dosis.map((d: any) => d.dosisCodigo)).toEqual(['PRIMERA']);
  });

  it('un código repetido se marca en la fila y no llama al servidor', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    const form = await screen.findByRole('form', { name: 'Esquema de vacunación' });
    await userEvent.click(within(form).getByRole('button', { name: 'Agregar dosis' }));
    await userEvent.type(within(form).getByLabelText('Código de la dosis 3'), 'PRIMERA');
    await userEvent.type(within(form).getByLabelText('Nombre de la dosis 3'), 'Otra');
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar esquema' }));
    expect(
      await screen.findByText('Dos dosis del esquema tienen el mismo código.'),
    ).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'PUT')).toBe(false);
  });

  it('el error de validación del servidor aparece junto a la fila indicada', async () => {
    instalarFetch(
      rutas({
        'PUT /admin/esquemas-vacunacion/e-1': error(
          400,
          'DATOS_INVALIDOS',
          'Hay datos inválidos.',
          [{ campo: 'dosis.1.intervaloDias', problema: 'Debe ser mayor o igual a 1.' }],
        ),
      }),
    );
    abrir();
    const form = await screen.findByRole('form', { name: 'Esquema de vacunación' });
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar esquema' }));
    expect(await screen.findByText('Debe ser mayor o igual a 1.')).toBeInTheDocument();
  });

  it('un conflicto de versión recarga el esquema vigente y muestra el aviso', async () => {
    let lecturas = 0;
    const llamadas = instalarFetch(
      rutas({
        'GET /api/esquemas-vacunacion/e-1': () => {
          lecturas++;
          return { status: 200, body: lecturas === 1 ? esquema : { ...esquema, version: 5 } };
        },
        'PUT /admin/esquemas-vacunacion/e-1': error(
          409,
          'VERSION_EN_CONFLICTO',
          'El esquema cambió mientras lo editaba.',
        ),
      }),
    );
    abrir();
    const form = await screen.findByRole('form', { name: 'Esquema de vacunación' });
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar esquema' }));
    expect(await screen.findByText('El esquema cambió mientras lo editaba.')).toBeInTheDocument();
    await waitFor(() =>
      expect(llamadas.filter((l) => l.path === '/api/esquemas-vacunacion/e-1').length).toBe(2),
    );
  });

  it('sin esquema guardado no envía versión', async () => {
    const llamadas = instalarFetch(
      rutas({
        'GET /api/esquemas-vacunacion/e-1': {
          status: 200,
          body: { especieId: 'e-1', nombre: null, version: 0, actualizadoEn: null, dosis: [] },
        },
        'PUT /admin/esquemas-vacunacion/e-1': { status: 200, body: esquema },
      }),
    );
    abrir();
    const form = await screen.findByRole('form', { name: 'Esquema de vacunación' });
    expect(within(form).getByText(/aún no tiene esquema/)).toBeInTheDocument();
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar esquema' }));
    await screen.findByText(/Esquema guardado/);
    const put = llamadas.find(
      (l) => l.method === 'PUT' && l.path === '/admin/esquemas-vacunacion/e-1',
    )!;
    expect(put.body).toEqual({ nombre: 'Esquema de Perro', dosis: [] });
  });
});

describe('validarBorrador', () => {
  const fila = (extra: object = {}) => ({
    clave: 1,
    dosisCodigo: 'AB',
    nombre: 'x',
    orden: '1',
    edadMinimaSemanas: '0',
    intervaloDias: '',
    existente: false,
    ...extra,
  });
  it('acepta una dosis válida y rechaza orden, edad e intervalo fuera de rango', () => {
    expect(validarBorrador('N', [fila()])).toEqual({});
    const e = validarBorrador('', [
      fila({ orden: '0', edadMinimaSemanas: '-1', intervaloDias: '0', nombre: ' ' }),
    ]);
    expect(Object.keys(e).sort()).toEqual([
      '0.edadMinimaSemanas',
      '0.intervaloDias',
      '0.nombre',
      '0.orden',
      'nombre',
    ]);
  });
});
