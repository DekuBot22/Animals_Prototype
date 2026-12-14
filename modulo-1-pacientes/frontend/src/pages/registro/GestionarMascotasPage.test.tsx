// Feature M1-004
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { error, instalarFetch, renderizarApp, sesionDePrueba } from '../../test/helpers';
import { cuerpoDe, validarMascota, type BorradorDeMascota } from './FormularioDeMascota';
import { formatearEdad, formatearPeso, hoyEnLaClinica } from './etiquetasDeMascotas';

const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': { status: 200, body: { items: [] } },
};
const tutor = (tutorId: string, nombre: string, doc: string) => ({
  tutorId,
  tipoDocumento: 'CC',
  numeroDocumento: doc,
  nombres: nombre,
  apellidos: null,
  nombre,
  email: null,
  telefono: '3001234567',
  direccion: null,
  ciudad: null,
  aceptaRecordatorios: true,
  version: 1,
  actualizadoEn: '2026-12-03T10:00:00-05:00',
  mascotasActivas: 1,
});
const ana = tutor('t-1', 'Ana Pérez', '1082345678');
const luis = tutor('t-2', 'Luis Gómez', '1099999999');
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
  fechaNacimientoEstimada: true,
  edad: { anios: 3, meses: 6, aproximada: true },
  color: 'Café',
  microchip: null,
  esterilizado: false,
  tamano: 'GRANDE',
  pesoKg: '12.50',
  alergias: 'Penicilina',
  condicionesCronicas: null,
  alertaComportamiento: null,
  alertas: [{ tipo: 'ALERGIA', descripcion: 'Penicilina' }],
  estado: 'ACTIVA',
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
const recepcionista = () => sesionDePrueba({ roles: ['RECEPCIONISTA'] });
const abrir = (sesion = recepcionista(), ruta = '/mascotas') => renderizarApp(ruta, sesion);
const buscarTutor = async (texto: string) => {
  await userEvent.type(
    screen.getByLabelText('Buscar al tutor por nombre, apellido o documento'),
    texto,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Buscar tutor' }));
};

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('Ficha de la mascota: permisos y lista', () => {
  it('los tres roles de clínica ven «Mascotas»; el cajero no entra', async () => {
    for (const rol of ['RECEPCIONISTA', 'ADMIN_CLINICA', 'VETERINARIO']) {
      sessionStorage.clear();
      vi.restoreAllMocks();
      instalarFetch(rutas());
      const { unmount } = abrir(sesionDePrueba({ roles: [rol] }));
      expect(
        await screen.findByRole('heading', { name: 'Ficha de la mascota' }),
      ).toBeInTheDocument();
      unmount();
    }
    sessionStorage.clear();
    vi.restoreAllMocks();
    instalarFetch(rutas());
    abrir(sesionDePrueba({ roles: ['CAJERO'] }));
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
  });

  it('con un solo tutor encontrado muestra sus mascotas con historia, edad aprox., peso y alerta', async () => {
    instalarFetch(rutas());
    abrir();
    await buscarTutor('1082345678');
    const tabla = await screen.findByRole('table', { name: 'Mascotas' });
    expect(within(tabla).getByText('HC-000124')).toBeInTheDocument();
    expect(within(tabla).getByText('Firulais')).toBeInTheDocument();
    expect(within(tabla).getByText('Canino · Labrador')).toBeInTheDocument();
    expect(within(tabla).getByText('3 años 6 meses (aprox.)')).toBeInTheDocument();
    expect(within(tabla).getByText('12,50 kg')).toBeInTheDocument();
    expect(within(tabla).getByText('Alergia: Penicilina')).toBeInTheDocument();
  });

  it('con menos de 2 caracteres avisa sin llamar al servidor', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    await buscarTutor('a');
    expect(
      await screen.findByText('La búsqueda necesita al menos 2 caracteres.'),
    ).toBeInTheDocument();
    expect(llamadas.some((l) => l.path === '/api/tutores')).toBe(false);
  });

  it('con varios tutores deja elegir uno antes de ver mascotas', async () => {
    instalarFetch(
      rutas({
        'GET /api/tutores': {
          status: 200,
          body: { items: [ana, luis], pagina: 1, tamanoPagina: 10, total: 2 },
        },
      }),
    );
    abrir();
    await buscarTutor('Pérez');
    await userEvent.click(await screen.findByRole('button', { name: 'Ver mascotas de Ana Pérez' }));
    expect(await screen.findByRole('table', { name: 'Mascotas' })).toBeInTheDocument();
  });

  it('llegar con ?q= busca de una vez', async () => {
    instalarFetch(rutas());
    abrir(recepcionista(), '/mascotas?q=1082345678');
    expect(await screen.findByRole('table', { name: 'Mascotas' })).toBeInTheDocument();
  });

  it('un tutor sin mascotas muestra el estado vacío', async () => {
    instalarFetch(rutas({ 'GET /api/tutores/t-1/mascotas': { status: 200, body: { items: [] } } }));
    abrir();
    await buscarTutor('1082345678');
    expect(await screen.findByText('Este tutor no tiene mascotas')).toBeInTheDocument();
  });

  it('una mascota fallecida es solo de consulta', async () => {
    instalarFetch(
      rutas({
        'GET /api/tutores/t-1/mascotas': {
          status: 200,
          body: { items: [mascota({ estado: 'FALLECIDA' })] },
        },
      }),
    );
    abrir();
    await buscarTutor('1082345678');
    const tabla = await screen.findByRole('table', { name: 'Mascotas' });
    expect(within(tabla).getByText('Fallecida')).toBeInTheDocument();
    expect(within(tabla).queryByRole('button')).toBeNull();
  });

  it('el veterinario edita pero no ve «Cambiar tutor»', async () => {
    instalarFetch(rutas());
    abrir(sesionDePrueba({ roles: ['VETERINARIO'] }));
    await buscarTutor('1082345678');
    await screen.findByRole('table', { name: 'Mascotas' });
    expect(screen.getByRole('button', { name: 'Editar a Firulais' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cambiar el tutor de Firulais' })).toBeNull();
  });
});

describe('Ficha de la mascota: registrar y editar', () => {
  it('registra una mascota y muestra el número de historia asignado', async () => {
    const llamadas = instalarFetch(
      rutas({
        'POST /api/mascotas': {
          status: 201,
          body: { mascotaId: 'm-9', numeroHistoria: 'HC-000125', version: 1 },
        },
      }),
    );
    abrir();
    await buscarTutor('1082345678');
    await screen.findByRole('table', { name: 'Mascotas' });
    await userEvent.click(screen.getByRole('button', { name: 'Nueva mascota' }));
    const d = screen.getByRole('dialog');
    await userEvent.type(within(d).getByLabelText(/Nombre/), 'Luna');
    await userEvent.selectOptions(within(d).getByLabelText(/Especie/), 'e-1');
    await userEvent.type(within(d).getByLabelText(/Peso/), '4,5');
    await userEvent.click(within(d).getByRole('button', { name: 'Guardar mascota' }));
    expect(await screen.findByText(/HC-000125/)).toBeInTheDocument();
    const envio = llamadas.find((l) => l.method === 'POST' && l.path === '/api/mascotas')!;
    expect(envio.body).toMatchObject({
      tutorId: 't-1',
      nombre: 'Luna',
      especieId: 'e-1',
      pesoKg: '4.5',
    });
  });

  it('no envía si falta el nombre o la especie', async () => {
    const llamadas = instalarFetch(rutas());
    abrir();
    await buscarTutor('1082345678');
    await screen.findByRole('table', { name: 'Mascotas' });
    await userEvent.click(screen.getByRole('button', { name: 'Nueva mascota' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar mascota' }),
    );
    expect(await screen.findByText('Escriba el nombre de la mascota.')).toBeInTheDocument();
    expect(screen.getByText('Elija la especie.')).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);
  });

  it('edita con la versión que se cargó', async () => {
    const llamadas = instalarFetch(
      rutas({ 'PUT /api/mascotas/m-1': { status: 200, body: mascota({ version: 3 }) } }),
    );
    abrir();
    await buscarTutor('1082345678');
    await userEvent.click(await screen.findByRole('button', { name: 'Editar a Firulais' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar mascota' }),
    );
    expect(await screen.findByText('Ficha actualizada.')).toBeInTheDocument();
    const envio = llamadas.find((l) => l.method === 'PUT')!;
    expect(envio.body).toMatchObject({
      version: 2,
      pesoKg: '12.50',
      fechaNacimientoEstimada: true,
    });
  });

  it('ante un conflicto de versión avisa, cierra y recarga', async () => {
    const llamadas = instalarFetch(
      rutas({
        'PUT /api/mascotas/m-1': error(
          409,
          'VERSION_EN_CONFLICTO',
          'Otra persona modificó la ficha.',
        ),
      }),
    );
    abrir();
    await buscarTutor('1082345678');
    await userEvent.click(await screen.findByRole('button', { name: 'Editar a Firulais' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar mascota' }),
    );
    expect(await screen.findByText('Otra persona modificó la ficha.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(llamadas.filter((l) => l.path === '/api/tutores/t-1/mascotas').length).toBe(2);
  });

  it('muestra el microchip duplicado que informa el servidor', async () => {
    instalarFetch(
      rutas({
        'PUT /api/mascotas/m-1': error(
          409,
          'MICROCHIP_DUPLICADO',
          'Ya existe una mascota con ese microchip.',
        ),
      }),
    );
    abrir();
    await buscarTutor('1082345678');
    await userEvent.click(await screen.findByRole('button', { name: 'Editar a Firulais' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar mascota' }),
    );
    expect(await screen.findByText('Ya existe una mascota con ese microchip.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('Ficha de la mascota: cambiar de tutor', () => {
  it('busca al tutor nuevo, confirma y la mascota sale de la lista', async () => {
    let cambiado = false;
    const llamadas = instalarFetch(
      rutas({
        'GET /api/tutores': (p: any) => ({
          status: 200,
          body: {
            items: p.query.get('q') === 'Luis' ? [luis] : [ana],
            pagina: 1,
            tamanoPagina: 10,
            total: 1,
          },
        }),
        'GET /api/tutores/t-1/mascotas': () => ({
          status: 200,
          body: { items: cambiado ? [] : [mascota()] },
        }),
        'PATCH /api/mascotas/m-1/tutor': () => {
          cambiado = true;
          return {
            status: 200,
            body: {
              ...mascota({ tutorId: 't-2', version: 3 }),
              historialDeTutor: [
                {
                  tutorAnteriorId: 't-1',
                  tutorNuevoId: 't-2',
                  cambiadoPor: 'u-1',
                  cambiadoEn: '2026-12-03T11:00:00-05:00',
                },
              ],
            },
          };
        },
      }),
    );
    abrir();
    await buscarTutor('1082345678');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Cambiar el tutor de Firulais' }),
    );
    const d = screen.getByRole('dialog');
    await userEvent.type(within(d).getByLabelText('Buscar al tutor nuevo'), 'Luis');
    await userEvent.click(within(d).getByRole('button', { name: 'Buscar tutor' }));
    await userEvent.click(await within(d).findByRole('button', { name: 'Elegir a Luis Gómez' }));
    await userEvent.click(within(d).getByRole('button', { name: 'Pasar a Luis Gómez' }));
    expect(await screen.findByText(/ahora es de Luis Gómez/)).toBeInTheDocument();
    expect(await screen.findByText('Este tutor no tiene mascotas')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'PATCH')!.body).toEqual({
      tutorId: 't-2',
      version: 2,
    });
  });

  it('no ofrece al tutor actual como destino', async () => {
    instalarFetch(rutas());
    abrir();
    await buscarTutor('1082345678');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Cambiar el tutor de Firulais' }),
    );
    const d = screen.getByRole('dialog');
    await userEvent.type(within(d).getByLabelText('Buscar al tutor nuevo'), 'Ana');
    await userEvent.click(within(d).getByRole('button', { name: 'Buscar tutor' }));
    expect(await within(d).findByText('Ningún otro tutor coincide')).toBeInTheDocument();
  });
});

describe('Ficha de la mascota: reglas del formulario', () => {
  const vacio: BorradorDeMascota = {
    nombre: 'Luna',
    especieId: 'e-1',
    razaId: '',
    sexo: 'HEMBRA',
    fechaNacimiento: '',
    fechaNacimientoEstimada: true,
    color: '',
    microchip: '',
    esterilizado: false,
    tamano: 'MEDIANO',
    pesoKg: '',
    alergias: '',
    condicionesCronicas: '',
    alertaComportamiento: '',
  };

  it('rechaza fecha futura, microchip que no tiene 15 dígitos y pesos fuera de rango', () => {
    const e = validarMascota(
      { ...vacio, fechaNacimiento: '2027-01-01', microchip: '123', pesoKg: '1000' },
      '2026-12-03',
    );
    expect(Object.keys(e).sort()).toEqual(['fechaNacimiento', 'microchip', 'pesoKg']);
    expect(validarMascota({ ...vacio, pesoKg: '0' }, '2026-12-03').pesoKg).toBeDefined();
    expect(
      validarMascota({ ...vacio, pesoKg: '12,5', microchip: '123456789012345' }, '2026-12-03'),
    ).toEqual({});
  });

  it('el peso viaja como texto con punto y la estimación se descarta sin fecha', () => {
    const c = cuerpoDe({ ...vacio, pesoKg: '12,5' });
    expect(c.pesoKg).toBe('12.5');
    expect(c.fechaNacimientoEstimada).toBe(false);
    expect(c.razaId).toBeUndefined();
  });

  it('formatea edad y peso; la fecha de hoy usa la zona de la clínica', () => {
    expect(formatearEdad(null)).toBe('—');
    expect(formatearEdad({ anios: 1, meses: 0, aproximada: false })).toBe('1 año');
    expect(formatearEdad({ anios: 0, meses: 0, aproximada: false })).toBe('Menos de 1 mes');
    expect(formatearPeso('12.50')).toBe('12,50 kg');
    // 03:00 UTC del 4 de diciembre sigue siendo el 3 en Bogotá.
    expect(hoyEnLaClinica('America/Bogota', new Date('2026-12-04T03:00:00Z'))).toBe('2026-12-03');
  });
});
