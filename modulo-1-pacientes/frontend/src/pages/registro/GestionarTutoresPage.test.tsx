// Feature M1-003
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  error,
  instalarFetch,
  renderizarApp,
  sesionDePrueba,
  type PeticionFalsa,
} from '../../test/helpers';
import { cuerpoDe, validarTutor, type BorradorDeTutor } from './FormularioDeTutor';

const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
};
const tutor = (tutorId: string, extra: Record<string, unknown> = {}) => ({
  tutorId,
  tipoDocumento: 'CC',
  numeroDocumento: '1082345678',
  nombres: 'Ana',
  apellidos: 'Pérez',
  nombre: 'Ana Pérez',
  email: 'ana.perez@example.com',
  telefono: '3001234567',
  direccion: 'Calle 1 # 2-3',
  ciudad: 'Santa Marta',
  aceptaRecordatorios: true,
  version: 3,
  actualizadoEn: '2026-12-03T10:00:00-05:00',
  mascotasActivas: 0,
  ...extra,
});
const ana = tutor('t-1');
const empresa = tutor('t-2', {
  tipoDocumento: 'NIT',
  numeroDocumento: '900123456',
  nombres: 'Clínica Mascotas SAS',
  apellidos: null,
  nombre: 'Clínica Mascotas SAS',
  email: null,
  telefono: null,
  direccion: null,
  ciudad: null,
  aceptaRecordatorios: false,
  version: 1,
});
const pagina = (items: unknown[], extra: object = {}) => ({
  status: 200,
  body: { items, pagina: 1, tamanoPagina: 20, total: items.length, ...extra },
});
const rutas = (extra: Record<string, any> = {}) => ({
  ...base,
  'GET /api/tutores': pagina([ana, empresa]),
  ...extra,
});
const recepcionista = () => sesionDePrueba({ roles: ['RECEPCIONISTA'] });
const abrir = (sesion = recepcionista()) => renderizarApp('/tutores', sesion);
const dialogo = () => screen.getByRole('dialog');
const buscarTexto = async (texto: string) => {
  await userEvent.type(screen.getByLabelText('Buscar por nombre, apellido o documento'), texto);
  await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
};

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('Tutores: menú y permisos', () => {
  it('recepcionista, administrador y veterinario ven «Tutores» en el menú; el cajero no entra', async () => {
    for (const rol of ['RECEPCIONISTA', 'ADMIN_CLINICA', 'VETERINARIO']) {
      sessionStorage.clear();
      vi.restoreAllMocks();
      instalarFetch(rutas());
      const { unmount } = abrir(sesionDePrueba({ roles: [rol] }));
      expect(await screen.findByRole('heading', { name: 'Tutores' })).toBeInTheDocument();
      expect(screen.getAllByRole('link', { name: 'Tutores' }).length).toBeGreaterThan(0);
      unmount();
    }
    sessionStorage.clear();
    vi.restoreAllMocks();
    instalarFetch(rutas());
    abrir(sesionDePrueba({ roles: ['CAJERO'] }));
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
  });

  it('el veterinario busca y ve, pero no tiene «Nuevo tutor» ni «Editar» (caso límite de la spec)', async () => {
    instalarFetch(rutas());
    abrir(sesionDePrueba({ roles: ['VETERINARIO'] }));
    await screen.findByText('Busque un tutor');
    expect(screen.queryByRole('button', { name: 'Nuevo tutor' })).toBeNull();
    await buscarTexto('Ana');
    const tabla = await screen.findByRole('table', { name: 'Tutores' });
    expect(within(tabla).getByText('Ana Pérez')).toBeInTheDocument();
    expect(within(tabla).queryByRole('button')).toBeNull();
    expect(within(tabla).queryByText('Acciones')).toBeNull();
  });
});

describe('Tutores: búsqueda (US1)', () => {
  it('al abrir invita a buscar y no consulta nada', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    expect(await screen.findByText('Busque un tutor')).toBeInTheDocument();
    expect(llamadas.some((l) => l.path === '/api/tutores')).toBe(false);
  });

  it('con menos de 2 caracteres avisa sin llamar al servidor', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    await screen.findByText('Busque un tutor');
    await buscarTexto('a');
    expect(
      await screen.findByText('La búsqueda necesita al menos 2 caracteres.'),
    ).toBeInTheDocument();
    expect(llamadas.some((l) => l.path === '/api/tutores')).toBe(false);
  });

  it('muestra documento, nombre o razón social, contacto, autorización, mascotas y la fecha en la zona de la clínica', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    await screen.findByText('Busque un tutor');
    await buscarTexto('  Ana ');
    const tabla = await screen.findByRole('table', { name: 'Tutores' });
    const fila = within(tabla).getByText('Ana Pérez').closest('tr')!;
    expect(within(fila).getByText('CC 1082345678')).toBeInTheDocument();
    expect(within(fila).getByText('Calle 1 # 2-3, Santa Marta')).toBeInTheDocument();
    expect(within(fila).getByText('3001234567')).toBeInTheDocument();
    expect(within(fila).getByText('ana.perez@example.com')).toBeInTheDocument();
    expect(within(fila).getByText('Autorizados')).toBeInTheDocument();
    expect(within(fila).getByText('03 dic 2026 · 10:00')).toBeInTheDocument();
    const filaEmpresa = within(tabla).getByText('Clínica Mascotas SAS').closest('tr')!;
    expect(within(filaEmpresa).getByText('NIT 900123456')).toBeInTheDocument();
    expect(within(filaEmpresa).getByText('Sin autorización')).toBeInTheDocument();
    expect(within(filaEmpresa).getByText('Sin teléfono')).toBeInTheDocument();
    const consulta = llamadas.find((l) => l.path === '/api/tutores')!;
    expect(consulta.query.get('q')).toBe('Ana');
    expect(consulta.query.get('tamanoPagina')).toBe('20');
    expect(consulta.headers['X-Sede-Id']).toBeUndefined();
  });

  it('un resultado vacío se explica y ofrece registrar', async () => {
    instalarFetch(rutas({ 'GET /api/tutores': pagina([]) }));
    abrir();
    await screen.findByText('Busque un tutor');
    await buscarTexto('zzz');
    expect(await screen.findByText('Ningún tutor coincide')).toBeInTheDocument();
    expect(screen.getByText(/regístrelo con «Nuevo tutor»/)).toBeInTheDocument();
  });

  it('muestra el estado de carga y un error de carga se puede reintentar', async () => {
    let intento = 0;
    instalarFetch(
      rutas({
        'GET /api/tutores': () =>
          ++intento === 1 ? error(500, 'ERROR_INTERNO', 'Falló el servidor.') : pagina([ana]),
      }),
    );
    abrir();
    await screen.findByText('Busque un tutor');
    await buscarTexto('Ana');
    expect(await screen.findByText('Falló el servidor.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('table', { name: 'Tutores' })).toBeInTheDocument();
  });

  it('si el servidor responde BUSQUEDA_MUY_CORTA muestra su mensaje junto al campo', async () => {
    instalarFetch(
      rutas({
        'GET /api/tutores': () =>
          error(400, 'BUSQUEDA_MUY_CORTA', 'La búsqueda necesita al menos 2 caracteres.'),
      }),
    );
    abrir();
    await screen.findByText('Busque un tutor');
    await buscarTexto('ab');
    expect(
      await screen.findByText('La búsqueda necesita al menos 2 caracteres.'),
    ).toBeInTheDocument();
  });

  it('pagina: pide la página siguiente', async () => {
    const llamadas = instalarFetch(
      rutas({
        'GET /api/tutores': (p: PeticionFalsa) =>
          p.query.get('pagina') === '2'
            ? pagina([empresa], { pagina: 2, total: 21 })
            : pagina([ana], { total: 21 }),
      }),
    );
    abrir();
    await screen.findByText('Busque un tutor');
    await buscarTexto('Ana');
    await screen.findByText('Ana Pérez');
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await screen.findByText('Clínica Mascotas SAS')).toBeInTheDocument();
    expect(llamadas.at(-1)!.query.get('pagina')).toBe('2');
    expect(llamadas.at(-1)!.query.get('q')).toBe('Ana');
  });
});

describe('Tutores: registrar (US1)', () => {
  const abrirFormulario = async () => {
    await screen.findByText('Busque un tutor');
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo tutor' }));
    return dialogo();
  };
  const llenarPersona = async (d: HTMLElement, numero = '1082345678') => {
    await userEvent.type(within(d).getByLabelText(/Número de documento/), numero);
    await userEvent.type(within(d).getByLabelText(/Nombres/), 'Ana');
    await userEvent.type(within(d).getByLabelText(/Apellidos/), 'Pérez');
  };

  it('Registro: sin tocar la casilla el tutor se envía SIN autorización de recordatorios y luego se muestra por su documento', async () => {
    let creado = false;
    const llamadas = instalarFetch(
      rutas({
        'POST /api/tutores': () => {
          creado = true;
          return { status: 201, body: { tutorId: 't-1', version: 1 } };
        },
        'GET /api/tutores': () => pagina(creado ? [ana] : []),
      }),
    );
    abrir();
    const d = await abrirFormulario();
    const casilla = within(d).getByLabelText(/autoriza expresamente recibir recordatorios/);
    expect(casilla).not.toBeChecked();
    await llenarPersona(d);
    await userEvent.type(within(d).getByLabelText('Correo electrónico'), 'ana.perez@example.com');
    await userEvent.type(within(d).getByLabelText('Teléfono'), '3001234567');
    await userEvent.click(within(d).getByRole('button', { name: 'Guardar tutor' }));

    expect(await screen.findByText('Tutor registrado.')).toBeInTheDocument();
    const post = llamadas.find((l) => l.method === 'POST')!;
    expect(post.body).toEqual({
      tipoDocumento: 'CC',
      numeroDocumento: '1082345678',
      nombres: 'Ana',
      apellidos: 'Pérez',
      email: 'ana.perez@example.com',
      telefono: '3001234567',
      aceptaRecordatorios: false,
    });
    expect(post.path).toBe('/api/tutores');
    expect(await screen.findByRole('table', { name: 'Tutores' })).toBeInTheDocument();
    expect(llamadas.at(-1)!.query.get('q')).toBe('1082345678');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('la autorización se envía solo si la recepcionista marca la casilla', async () => {
    const llamadas = instalarFetch(
      rutas({ 'POST /api/tutores': { status: 201, body: { tutorId: 't-1', version: 1 } } }),
    );
    abrir();
    const d = await abrirFormulario();
    await llenarPersona(d);
    await userEvent.click(within(d).getByLabelText(/autoriza expresamente recibir recordatorios/));
    await userEvent.click(within(d).getByRole('button', { name: 'Guardar tutor' }));
    await screen.findByText('Tutor registrado.');
    expect(llamadas.find((l) => l.method === 'POST')!.body.aceptaRecordatorios).toBe(true);
  });

  it('Empresa como tutor: con NIT pide la razón social y quita los apellidos; el cuerpo no los envía', async () => {
    const llamadas = instalarFetch(
      rutas({ 'POST /api/tutores': { status: 201, body: { tutorId: 't-2', version: 1 } } }),
    );
    abrir();
    const d = await abrirFormulario();
    expect(within(d).getByLabelText(/Apellidos/)).toBeInTheDocument();
    await userEvent.selectOptions(within(d).getByLabelText(/Tipo de documento/), 'NIT');
    expect(within(d).queryByLabelText(/Apellidos/)).toBeNull();
    expect(within(d).queryByLabelText(/^Nombres/)).toBeNull();
    await userEvent.type(within(d).getByLabelText(/Razón social/), 'Clínica Mascotas SAS');
    await userEvent.type(within(d).getByLabelText(/Número de documento/), '900123456');
    await userEvent.click(within(d).getByRole('button', { name: 'Guardar tutor' }));
    await screen.findByText('Tutor registrado.');
    const cuerpo = llamadas.find((l) => l.method === 'POST')!.body;
    expect(cuerpo).toMatchObject({ tipoDocumento: 'NIT', nombres: 'Clínica Mascotas SAS' });
    expect(cuerpo).not.toHaveProperty('apellidos');
  });

  it('Documento con formato inválido: lo marca en el campo y no llama al servidor', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    const d = await abrirFormulario();
    await llenarPersona(d, '12AB');
    await userEvent.click(within(d).getByRole('button', { name: 'Guardar tutor' }));
    expect(
      await within(d).findByText(/El número no corresponde al tipo de documento\./),
    ).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });

  it('si el servidor rechaza el documento (DOCUMENTO_INVALIDO) muestra su mensaje', async () => {
    instalarFetch(
      rutas({
        'POST /api/tutores': () =>
          error(400, 'DOCUMENTO_INVALIDO', 'El número no corresponde al tipo de documento.', [
            {
              campo: 'numeroDocumento',
              problema: 'La cédula de ciudadanía lleva de 5 a 10 dígitos',
            },
          ]),
      }),
    );
    abrir();
    const d = await abrirFormulario();
    await llenarPersona(d);
    await userEvent.click(within(d).getByRole('button', { name: 'Guardar tutor' }));
    expect(
      await within(d).findByText('La cédula de ciudadanía lleva de 5 a 10 dígitos'),
    ).toBeInTheDocument();
    expect(
      within(d).getByText('El número no corresponde al tipo de documento.'),
    ).toBeInTheDocument();
  });

  it('valida correo y teléfono (FR-003) antes de enviar', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    const d = await abrirFormulario();
    await llenarPersona(d);
    await userEvent.type(within(d).getByLabelText('Correo electrónico'), 'sin-arroba');
    await userEvent.type(within(d).getByLabelText('Teléfono'), '123');
    await userEvent.click(within(d).getByRole('button', { name: 'Guardar tutor' }));
    expect(await within(d).findByText(/Escriba un correo válido/)).toBeInTheDocument();
    expect(within(d).getByText('De 7 a 15 dígitos, sin espacios ni signos.')).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });

  it('Documento repetido: muestra el aviso del servidor y «Abrir el tutor existente» abre su edición', async () => {
    const llamadas = instalarFetch(
      rutas({
        'POST /api/tutores': () =>
          error(
            409,
            'DOCUMENTO_DUPLICADO',
            'Ya existe un tutor con ese tipo y número de documento.',
          ),
        'GET /api/tutores': pagina([ana]),
      }),
    );
    abrir();
    const d = await abrirFormulario();
    await llenarPersona(d);
    await userEvent.click(within(d).getByRole('button', { name: 'Guardar tutor' }));
    expect(
      await within(d).findByText('Ya existe un tutor con ese tipo y número de documento.'),
    ).toBeInTheDocument();
    await userEvent.click(within(d).getByRole('button', { name: 'Abrir el tutor existente' }));
    await waitFor(() =>
      expect(screen.getByRole('dialog', { name: /Editar a Ana Pérez/ })).toBeInTheDocument(),
    );
    expect(llamadas.at(-1)!.query.get('q')).toBe('1082345678');
    expect(within(dialogo()).getByLabelText(/Número de documento/)).toHaveValue('1082345678');
  });
});

describe('Tutores: editar (US2)', () => {
  const abrirEdicion = async (extra: Record<string, any> = {}) => {
    const llamadas = instalarFetch(rutas(extra));
    abrir();
    await screen.findByText('Busque un tutor');
    await buscarTexto('Ana');
    await screen.findByRole('table', { name: 'Tutores' });
    await userEvent.click(screen.getByRole('button', { name: 'Editar a Ana Pérez' }));
    return { llamadas, d: dialogo() };
  };

  it('precarga los datos del tutor, con la autorización como estaba', async () => {
    const { d } = await abrirEdicion();
    expect(within(d).getByLabelText(/Número de documento/)).toHaveValue('1082345678');
    expect(within(d).getByLabelText(/Nombres/)).toHaveValue('Ana');
    expect(within(d).getByLabelText('Correo electrónico')).toHaveValue('ana.perez@example.com');
    expect(within(d).getByLabelText('Ciudad')).toHaveValue('Santa Marta');
    expect(within(d).getByLabelText(/autoriza expresamente recibir recordatorios/)).toBeChecked();
  });

  it('Retirar autorización: envía el PUT con la versión leída y la autorización en falso', async () => {
    const { llamadas, d } = await abrirEdicion({
      'PUT /api/tutores/t-1': () => ({
        status: 200,
        body: { ...ana, aceptaRecordatorios: false, version: 4 },
      }),
    });
    await userEvent.click(within(d).getByLabelText(/autoriza expresamente recibir recordatorios/));
    await userEvent.click(within(d).getByRole('button', { name: 'Guardar tutor' }));
    expect(await screen.findByText('Tutor actualizado.')).toBeInTheDocument();
    const put = llamadas.find((l) => l.method === 'PUT')!;
    expect(put.path).toBe('/api/tutores/t-1');
    expect(put.body).toMatchObject({
      aceptaRecordatorios: false,
      version: 3,
      numeroDocumento: '1082345678',
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Cambio de correo: el PUT lleva el correo nuevo', async () => {
    const { llamadas, d } = await abrirEdicion({
      'PUT /api/tutores/t-1': { status: 200, body: { ...ana, version: 4 } },
    });
    const correo = within(d).getByLabelText('Correo electrónico');
    await userEvent.clear(correo);
    await userEvent.type(correo, 'ana.nueva@example.com');
    await userEvent.click(within(d).getByRole('button', { name: 'Guardar tutor' }));
    await screen.findByText('Tutor actualizado.');
    expect(llamadas.find((l) => l.method === 'PUT')!.body.email).toBe('ana.nueva@example.com');
  });

  it('Edición concurrente: ante VERSION_EN_CONFLICTO cierra, muestra el aviso del servidor y recarga', async () => {
    let busquedas = 0;
    const { llamadas, d } = await abrirEdicion({
      'GET /api/tutores': () => {
        busquedas += 1;
        return pagina([busquedas > 1 ? tutor('t-1', { version: 4, telefono: '3109999999' }) : ana]);
      },
      'PUT /api/tutores/t-1': () =>
        error(
          409,
          'VERSION_EN_CONFLICTO',
          'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
        ),
    });
    await userEvent.click(within(d).getByRole('button', { name: 'Guardar tutor' }));
    expect(
      await screen.findByText('Otra persona modificó el recurso; recárguelo y vuelva a intentar.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('3109999999')).toBeInTheDocument();
    expect(
      llamadas.filter((l) => l.method === 'GET' && l.path === '/api/tutores').length,
    ).toBeGreaterThan(1);
  });

  it('un tutor que ya no existe (404) muestra el mensaje del servidor dentro de la ventana', async () => {
    const { d } = await abrirEdicion({
      'PUT /api/tutores/t-1': () =>
        error(404, 'TUTOR_NO_ENCONTRADO', 'El tutor no existe en la clínica.'),
    });
    await userEvent.click(within(d).getByRole('button', { name: 'Guardar tutor' }));
    expect(await within(d).findByText('El tutor no existe en la clínica.')).toBeInTheDocument();
  });

  it('corregir el documento a uno de otro tutor muestra DOCUMENTO_DUPLICADO sin cerrar', async () => {
    const { d } = await abrirEdicion({
      'PUT /api/tutores/t-1': () =>
        error(409, 'DOCUMENTO_DUPLICADO', 'Ya existe un tutor con ese tipo y número de documento.'),
    });
    await userEvent.click(within(d).getByRole('button', { name: 'Guardar tutor' }));
    expect(
      await within(d).findByText('Ya existe un tutor con ese tipo y número de documento.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('validarTutor y cuerpoDe', () => {
  const ok: BorradorDeTutor = {
    tipoDocumento: 'CC',
    numeroDocumento: '1082345678',
    nombres: 'Ana',
    apellidos: 'Pérez',
    email: '',
    telefono: '',
    direccion: '',
    ciudad: '',
    aceptaRecordatorios: false,
  };

  it('acepta un borrador válido y los formatos del backend por tipo', () => {
    expect(validarTutor(ok)).toEqual({});
    expect(
      validarTutor({ ...ok, tipoDocumento: 'NIT', numeroDocumento: '900123456', apellidos: '' }),
    ).toEqual({});
    expect(validarTutor({ ...ok, tipoDocumento: 'CE', numeroDocumento: 'ab12' })).toEqual({});
    expect(validarTutor({ ...ok, telefono: '7654321', email: 'a@b.co' })).toEqual({});
  });

  it.each([
    ['CC', '12AB'],
    ['CC', '1234'],
    ['NIT', '12345678'],
    ['NIT', '900123456-7'],
    ['PPT', 'AB-123'],
  ])('rechaza %s con %s', (tipoDocumento, numeroDocumento) => {
    expect(
      validarTutor({ ...ok, tipoDocumento: tipoDocumento as never, numeroDocumento }),
    ).toHaveProperty('numeroDocumento');
  });

  it('pide nombres y apellidos a una persona y solo la razón social a una empresa', () => {
    expect(validarTutor({ ...ok, nombres: '', apellidos: '' })).toEqual({
      nombres: 'Escriba los nombres.',
      apellidos: 'Escriba los apellidos.',
    });
    expect(
      validarTutor({
        ...ok,
        tipoDocumento: 'NIT',
        numeroDocumento: '900123456',
        nombres: '',
        apellidos: '',
      }),
    ).toEqual({
      nombres: 'Escriba la razón social.',
    });
  });

  it('cuerpoDe recorta, omite lo vacío, no envía apellidos con NIT y siempre envía la autorización', () => {
    expect(cuerpoDe({ ...ok, nombres: ' Ana ', email: ' ' })).toEqual({
      tipoDocumento: 'CC',
      numeroDocumento: '1082345678',
      nombres: 'Ana',
      apellidos: 'Pérez',
      email: undefined,
      telefono: undefined,
      direccion: undefined,
      ciudad: undefined,
      aceptaRecordatorios: false,
    });
    expect(cuerpoDe({ ...ok, tipoDocumento: 'NIT', apellidos: 'Sobrante' })).not.toHaveProperty(
      'apellidos',
    );
  });
});
