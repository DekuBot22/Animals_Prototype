// Feature M1-013
// Feature M1-014
// Pantalla «Historia clínica», con `fetch` simulado: la línea de tiempo (orden, etiquetas, fechas en la
// zona de la clínica, detalle), los filtros con la consulta exacta, la paginación, la curva de peso,
// los estados vacío, de carga y de error, la ruta protegida (la recepción no entra) y que no hay nada
// que editar. M1-014: las adendas bajo cada atención y el formulario para agregarlas.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';

const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
  'GET /api/pacientes/m-1': {
    status: 200,
    body: {
      mascota: { mascotaId: 'm-1', numeroHistoria: 'HC-000124', nombre: 'Luna', estado: 'ACTIVA' },
      tutor: {},
    },
  },
};
const vet = () => sesionDePrueba({ roles: ['VETERINARIO'], nombre: 'Dra. Laura Gómez' });
const registro = (extra: Record<string, unknown>) => ({
  tipo: 'ATENCION',
  fecha: '2026-12-01T22:55:00-05:00',
  resumen: 'Consulta: Vómito desde ayer · Diagnóstico: Gastroenteritis',
  referenciaId: 'a-1',
  atencionId: 'a-1',
  veterinarioNombre: 'Dra. Laura Gómez',
  detalle: {
    tipoDeAtencion: 'CONSULTA',
    motivo: 'Vómito desde ayer',
    anamnesis: null,
    pesoKg: '12.40',
  },
  ...extra,
});
const historia = (extra: Record<string, unknown> = {}) => ({
  items: [
    registro({}),
    registro({
      tipo: 'VACUNA',
      fecha: '2026-11-20T10:00:00-05:00',
      resumen: 'Triple canina · Refuerzo anual',
      referenciaId: 'v-1',
      detalle: {
        nombreVacuna: 'Triple canina',
        dosis: 'Refuerzo anual',
        codigoLote: 'L-2027-009',
        proximaDosisFecha: '2027-11-20',
      },
    }),
    registro({
      tipo: 'RECETA',
      fecha: '2026-11-10T09:00:00-05:00',
      resumen: 'Receta RX-000045 · 1 medicamento',
      referenciaId: 'r-1',
      detalle: { codigo: 'RX-000045', cantidadDeMedicamentos: 1, venceEn: '2026-12-10' },
    }),
    registro({
      tipo: 'CONSENTIMIENTO',
      fecha: '2026-11-01T08:00:00-05:00',
      resumen: 'Consentimiento de cirugía firmado por Ana Pérez',
      referenciaId: 'k-1',
      veterinarioNombre: null,
      detalle: { tipoDeConsentimiento: 'CIRUGIA', firmante: 'Ana Pérez', tipoDeFirmante: 'TUTOR' },
    }),
  ],
  pagina: 1,
  tamanoPagina: 20,
  total: 4,
  curvaPeso: [
    { atencionId: 'a-0', fecha: '2026-10-01T10:00:00-05:00', pesoKg: '11.00' },
    { atencionId: 'a-1', fecha: '2026-12-01T22:55:00-05:00', pesoKg: '12.40' },
  ],
  ...extra,
});

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Historia clínica: línea de tiempo', () => {
  it('muestra el encabezado, los registros en el orden recibido, las fechas de la clínica y la curva de peso', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/historia': { status: 200, body: historia() },
    });
    renderizarApp('/mascotas/m-1/historia', vet());
    expect(
      await screen.findByRole('heading', { name: 'Historia clínica de Luna' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Historia HC-000124')).toBeInTheDocument();

    const items = (
      await screen.findAllByText(/Consulta: Vómito|Triple canina ·|Receta RX|Consentimiento de/)
    ).map((n) => n.textContent);
    expect(items).toEqual([
      'Consulta: Vómito desde ayer · Diagnóstico: Gastroenteritis',
      'Triple canina · Refuerzo anual',
      'Receta RX-000045 · 1 medicamento',
      'Consentimiento de cirugía firmado por Ana Pérez',
    ]);
    // 22:55 del 1 de dic en Bogotá se muestra como 1 de dic, no como 2 de dic.
    expect(screen.getByText(/01 dic 2026 · 22:55/)).toBeInTheDocument();
    expect(llamadas.find((l) => l.path.endsWith('/historia'))!.query.toString()).toBe(
      'pagina=1&tamanoPagina=20',
    );

    expect(
      screen.getByRole('img', { name: 'Curva de peso: de 11.00 kg a 12.40 kg' }),
    ).toBeInTheDocument();
    const pesos = within(screen.getByRole('list', { name: 'Pesos registrados' })).getAllByRole(
      'listitem',
    );
    expect(pesos.map((p) => p.textContent)).toEqual([
      '01 oct 2026: 11.00 kg',
      '01 dic 2026: 12.40 kg',
    ]);
  });

  it('el detalle de cada registro se abre sin otra consulta y los días de calendario no se corren', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/historia': { status: 200, body: historia() },
    });
    renderizarApp('/mascotas/m-1/historia', vet());
    const usuario = userEvent.setup();
    await screen.findByText('Triple canina · Refuerzo anual');
    const antes = llamadas.length;
    const resumenes = screen.getAllByText('Ver detalle');
    await usuario.click(resumenes[1]);
    expect(screen.getByText('20/11/2027')).toBeInTheDocument();
    expect(screen.getByText('L-2027-009')).toBeInTheDocument();
    await usuario.click(resumenes[0]);
    expect(screen.getByText('Vómito desde ayer', { selector: 'dd' })).toBeInTheDocument();
    expect(llamadas.length).toBe(antes);
  });

  it('el veterinario abre la hoja de la receta y del consentimiento; el administrador no ve esos enlaces', async () => {
    instalarFetch({ ...base, 'GET /api/mascotas/m-1/historia': { status: 200, body: historia() } });
    const { unmount } = renderizarApp('/mascotas/m-1/historia', vet());
    expect(await screen.findByRole('link', { name: 'Ver receta' })).toHaveAttribute(
      'href',
      '/recetas/r-1/imprimir',
    );
    expect(screen.getByRole('link', { name: 'Ver consentimiento' })).toHaveAttribute(
      'href',
      '/consentimientos/k-1/imprimir',
    );
    unmount();
    localStorage.clear();
    sessionStorage.clear();
    renderizarApp('/mascotas/m-1/historia', sesionDePrueba({ roles: ['ADMIN_CLINICA'] }));
    await screen.findByText('Receta RX-000045 · 1 medicamento');
    expect(screen.queryByRole('link', { name: 'Ver receta' })).not.toBeInTheDocument();
  });

  it('no se edita nada: sin botones de guardar, editar, finalizar ni descartar; lo único que se agrega es una adenda (solo el veterinario)', async () => {
    instalarFetch({ ...base, 'GET /api/mascotas/m-1/historia': { status: 200, body: historia() } });
    const { unmount } = renderizarApp('/mascotas/m-1/historia', vet());
    await screen.findByText('Triple canina · Refuerzo anual');
    for (const nombre of [/Guardar/, /Editar/, /Finalizar/, /Descartar/, /Borrar/, /Eliminar/]) {
      expect(screen.queryByRole('button', { name: nombre })).not.toBeInTheDocument();
    }
    expect(screen.getAllByRole('button', { name: /Agregar/ }).map((b) => b.textContent)).toEqual([
      'Agregar adenda',
    ]);
    unmount();
    localStorage.clear();
    sessionStorage.clear();
    renderizarApp('/mascotas/m-1/historia', sesionDePrueba({ roles: ['ADMIN_CLINICA'] }));
    await screen.findByText('Triple canina · Refuerzo anual');
    expect(screen.queryByRole('button', { name: /Agregar/ })).not.toBeInTheDocument();
  });

  it('una mascota fallecida se marca y su historia se muestra', async () => {
    instalarFetch({
      ...base,
      'GET /api/pacientes/m-1': {
        status: 200,
        body: {
          mascota: {
            mascotaId: 'm-1',
            numeroHistoria: 'HC-000124',
            nombre: 'Luna',
            estado: 'FALLECIDA',
          },
        },
      },
      'GET /api/mascotas/m-1/historia': { status: 200, body: historia() },
    });
    renderizarApp('/mascotas/m-1/historia', vet());
    expect(await screen.findByText('Fallecida')).toBeInTheDocument();
    expect(await screen.findByText('Triple canina · Refuerzo anual')).toBeInTheDocument();
  });

  it('si la ficha no carga, la historia se muestra igual con el título general', async () => {
    instalarFetch({
      ...base,
      'GET /api/pacientes/m-1': error(500, 'ERROR_INESPERADO', 'Falló.'),
      'GET /api/mascotas/m-1/historia': { status: 200, body: historia() },
    });
    renderizarApp('/mascotas/m-1/historia', vet());
    expect(await screen.findByText('Triple canina · Refuerzo anual')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Historia clínica' })).toBeInTheDocument();
  });
});

describe('Historia clínica: filtros y páginas', () => {
  it('filtrar por tipo y fechas manda la consulta exacta y vuelve a la página 1', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/historia': (p) =>
        p.query.get('tipo') === 'VACUNA'
          ? { status: 200, body: historia({ items: [historia().items[1]], total: 1 }) }
          : { status: 200, body: historia({ total: 45 }) },
    });
    renderizarApp('/mascotas/m-1/historia', vet());
    const usuario = userEvent.setup();
    await screen.findByText('Receta RX-000045 · 1 medicamento');
    await usuario.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(llamadas.some((l) => l.query.get('pagina') === '2')).toBe(true));

    await usuario.selectOptions(screen.getByLabelText('Tipo de registro'), 'VACUNA');
    await usuario.type(screen.getByLabelText('Desde'), '2026-11-01');
    await usuario.type(screen.getByLabelText('Hasta'), '2026-11-30');
    await waitFor(() => {
      const ultima = llamadas.filter((l) => l.path.endsWith('/historia')).at(-1)!;
      expect(Object.fromEntries(ultima.query)).toEqual({
        tipo: 'VACUNA',
        desde: '2026-11-01',
        hasta: '2026-11-30',
        pagina: '1',
        tamanoPagina: '20',
      });
    });
    expect(await screen.findByText('Página 1 de 1 · 1 registro')).toBeInTheDocument();
    expect(screen.queryByText('Receta RX-000045 · 1 medicamento')).not.toBeInTheDocument();
  });

  it('avisa un rango invertido y «Quitar filtros» limpia todo', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/historia': { status: 200, body: historia() },
    });
    renderizarApp('/mascotas/m-1/historia', vet());
    const usuario = userEvent.setup();
    await screen.findByText('Receta RX-000045 · 1 medicamento');
    await usuario.type(screen.getByLabelText('Desde'), '2026-12-02');
    await usuario.type(screen.getByLabelText('Hasta'), '2026-12-01');
    expect(
      screen.getByText('La fecha hasta no puede ser anterior a la fecha desde.'),
    ).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(screen.getByLabelText('Desde')).toHaveValue('');
    expect(screen.getByLabelText('Hasta')).toHaveValue('');
    await waitFor(() =>
      expect(
        llamadas
          .filter((l) => l.path.endsWith('/historia'))
          .at(-1)!
          .query.toString(),
      ).toBe('pagina=1&tamanoPagina=20'),
    );
  });
});

describe('Historia clínica: estados', () => {
  it('sin registros dice que la mascota no tiene atenciones finalizadas y la curva, que no hay pesos', async () => {
    instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/historia': {
        status: 200,
        body: { items: [], pagina: 1, tamanoPagina: 20, total: 0, curvaPeso: [] },
      },
    });
    renderizarApp('/mascotas/m-1/historia', vet());
    expect(await screen.findByText('Sin registros clínicos')).toBeInTheDocument();
    expect(screen.getByText('Sin pesos registrados')).toBeInTheDocument();
  });

  it('con filtros y sin coincidencias lo dice distinto', async () => {
    instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/historia': (p) => ({
        status: 200,
        body: p.query.get('tipo')
          ? { items: [], pagina: 1, tamanoPagina: 20, total: 0, curvaPeso: [] }
          : historia(),
      }),
    });
    renderizarApp('/mascotas/m-1/historia', vet());
    const usuario = userEvent.setup();
    await screen.findByText('Receta RX-000045 · 1 medicamento');
    await usuario.selectOptions(screen.getByLabelText('Tipo de registro'), 'RECETA');
    expect(await screen.findByText('Ningún registro coincide con los filtros')).toBeInTheDocument();
  });

  it('muestra «Cargando» y luego, ante un error del servidor, su mensaje legible con «Reintentar»', async () => {
    let intentos = 0;
    instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/historia': () =>
        intentos++ === 0
          ? error(404, 'MASCOTA_NO_ENCONTRADA', 'La mascota no existe en la clínica.')
          : { status: 200, body: historia() },
    });
    renderizarApp('/mascotas/m-1/historia', vet());
    const usuario = userEvent.setup();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando');
    expect(await screen.findByText('La mascota no existe en la clínica.')).toBeInTheDocument();
    expect(screen.queryByText(/MASCOTA_NO_ENCONTRADA/)).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Receta RX-000045 · 1 medicamento')).toBeInTheDocument();
  });

  it('la recepción no entra: «Sin permiso» y ninguna consulta de historia', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/historia': { status: 200, body: historia() },
    });
    renderizarApp('/mascotas/m-1/historia', sesionDePrueba({ roles: ['RECEPCIONISTA'] }));
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
    expect(llamadas.some((l) => l.path.endsWith('/historia'))).toBe(false);
  });
});

describe('Historia clínica: adendas (M1-014)', () => {
  const conAdendas = () =>
    historia({
      items: [
        registro({
          adendas: [
            {
              adendaId: 'd-1',
              texto: 'El peso correcto es 12,8 kg',
              autorId: 'v-2',
              autorNombre: 'Dr. Pablo Ruiz',
              creadaEn: '2026-12-03T09:30:00-05:00',
            },
            {
              adendaId: 'd-2',
              texto: 'Se confirmó el diagnóstico con laboratorio',
              autorId: 'v-1',
              autorNombre: 'Dra. Laura Gómez',
              creadaEn: '2026-12-04T08:00:00-05:00',
            },
          ],
        }),
        registro({
          referenciaId: 'a-2',
          atencionId: 'a-2',
          fecha: '2026-11-15T10:00:00-05:00',
          resumen: 'Control: Revisión',
          adendas: [],
        }),
      ],
      total: 2,
    });

  it('SC-001: cada adenda se ve debajo de su atención con su autor y su hora de la clínica, en orden', async () => {
    instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/historia': { status: 200, body: conAdendas() },
    });
    renderizarApp('/mascotas/m-1/historia', vet());
    const lista = await screen.findByRole('list', { name: 'Adendas' });
    const items = within(lista).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual([
      'Adenda · Dr. Pablo Ruiz · 03 dic 2026 · 09:30El peso correcto es 12,8 kg',
      'Adenda · Dra. Laura Gómez · 04 dic 2026 · 08:00Se confirmó el diagnóstico con laboratorio',
    ]);
    // La atención sin adendas no muestra lista; y la adenda no trae botones de editar ni borrar.
    expect(screen.getAllByRole('list', { name: 'Adendas' })).toHaveLength(1);
    expect(within(lista).queryByRole('button')).not.toBeInTheDocument();
  });

  it('el administrador ve las adendas pero no puede agregar', async () => {
    instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/historia': { status: 200, body: conAdendas() },
    });
    renderizarApp('/mascotas/m-1/historia', sesionDePrueba({ roles: ['ADMIN_CLINICA'] }));
    expect(await screen.findByText('El peso correcto es 12,8 kg')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Agregar adenda' })).not.toBeInTheDocument();
  });

  it('solo las atenciones ofrecen «Agregar adenda»: vacunas, recetas y consentimientos no', async () => {
    instalarFetch({ ...base, 'GET /api/mascotas/m-1/historia': { status: 200, body: historia() } });
    renderizarApp('/mascotas/m-1/historia', vet());
    await screen.findByText('Triple canina · Refuerzo anual');
    // La historia de ejemplo tiene una atención, una vacuna, una receta y un consentimiento.
    expect(screen.getAllByRole('button', { name: 'Agregar adenda' })).toHaveLength(1);
  });

  it('Adenda: el veterinario escribe, guarda, la API recibe el texto y la historia se vuelve a leer con la adenda nueva', async () => {
    let guardada = false;
    const llamadas = instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/historia': () => ({
        status: 200,
        body: guardada ? conAdendas() : historia(),
      }),
      'POST /api/atenciones/a-1/adendas': () => {
        guardada = true;
        return { status: 201, body: { adendaId: 'd-1', creadaEn: '2026-12-03T09:30:00-05:00' } };
      },
    });
    renderizarApp('/mascotas/m-1/historia', vet());
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole('button', { name: 'Agregar adenda' }));
    const formulario = screen.getByRole('form', { name: 'Agregar adenda' });
    await usuario.type(within(formulario).getByLabelText(/Adenda/), 'El peso correcto es 12,8 kg');
    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar adenda' }));

    expect(await screen.findByText('Adenda agregada.')).toBeInTheDocument();
    const envio = llamadas.find((l) => l.method === 'POST')!;
    expect(envio.path).toBe('/api/atenciones/a-1/adendas');
    expect(envio.body).toEqual({ texto: 'El peso correcto es 12,8 kg' });
    // El formulario se cierra y la historia muestra la adenda con autor y hora.
    expect(screen.queryByRole('form', { name: 'Agregar adenda' })).not.toBeInTheDocument();
    expect(await screen.findByText('Dr. Pablo Ruiz', { exact: false })).toBeInTheDocument();
    expect(llamadas.filter((l) => l.path.endsWith('/historia'))).toHaveLength(2);
  });

  it('Texto corto: el aviso de la API sale junto al campo y el texto escrito se conserva', async () => {
    instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/historia': { status: 200, body: historia() },
      'POST /api/atenciones/a-1/adendas': error(
        400,
        'DATOS_INVALIDOS',
        'Uno o más datos no cumplen las reglas; revise los campos marcados.',
        [{ campo: 'texto', problema: 'Debe tener entre 10 y 2000 caracteres' }],
      ),
    });
    renderizarApp('/mascotas/m-1/historia', vet());
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole('button', { name: 'Agregar adenda' }));
    const formulario = screen.getByRole('form', { name: 'Agregar adenda' });
    await usuario.type(within(formulario).getByLabelText(/Adenda/), 'Corto');
    await usuario.click(within(formulario).getByRole('button', { name: 'Guardar adenda' }));

    expect(
      await within(formulario).findByText('Debe tener entre 10 y 2000 caracteres'),
    ).toBeInTheDocument();
    expect(
      within(formulario).getByText(
        'Uno o más datos no cumplen las reglas; revise los campos marcados.',
      ),
    ).toBeInTheDocument();
    expect(within(formulario).getByLabelText(/Adenda/)).toHaveValue('Corto');
  });

  it('un error del servidor se muestra con su mensaje y «Cancelar» cierra el formulario sin enviar nada', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/mascotas/m-1/historia': { status: 200, body: historia() },
      'POST /api/atenciones/a-1/adendas': error(
        409,
        'ADENDA_SOLO_FINALIZADA',
        'Solo se agregan adendas a atenciones finalizadas.',
      ),
    });
    renderizarApp('/mascotas/m-1/historia', vet());
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole('button', { name: 'Agregar adenda' }));
    await usuario.type(screen.getByLabelText(/Adenda/), 'Una aclaración válida');
    await usuario.click(screen.getByRole('button', { name: 'Guardar adenda' }));
    expect(
      await screen.findByText('Solo se agregan adendas a atenciones finalizadas.'),
    ).toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('form', { name: 'Agregar adenda' })).not.toBeInTheDocument();
    expect(llamadas.filter((l) => l.method === 'POST')).toHaveLength(1);
  });
});
