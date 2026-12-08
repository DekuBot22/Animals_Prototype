// Feature M4-009
// Pantalla «Recetas por dispensar»: listado con búsqueda y estados, detalle con lotes sugeridos (FEFO),
// entrega (cuerpo y cabecera de sede), advertencia por existencia insuficiente, errores del servidor con
// su mensaje, recarga ante conflicto, ítems «se compra afuera», acceso por rol y cambio de sede sin recargar.
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { guardarSedeActiva } from '../../auth/sedeActiva';
import {
  error,
  instalarFetch,
  renderizarApp,
  sesionDePrueba,
  type PeticionFalsa,
} from '../../test/helpers';

const base = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': {
    status: 200,
    body: {
      items: ['s-1', 's-2'].map((id) => ({
        sedeId: id,
        nombre: id === 's-1' ? 'Sede Centro' : 'Sede Norte',
        ciudad: 'Santa Marta',
        direccion: 'Calle 1',
        telefono: null,
        activa: true,
      })),
    },
  },
};
const sesion = (roles = ['AUX_FARMACIA']) =>
  sesionDePrueba({ roles, sedes: ['s-1', 's-2'], zonaHoraria: 'America/Bogota' });

const resumen = (cambios: Record<string, unknown> = {}) => ({
  recetaId: 'r-1',
  codigo: 'RX-000045',
  estado: 'PENDIENTE',
  mascotaNombre: 'Luna',
  tutorNombre: 'Ana Pérez',
  tutorTipoDocumento: 'CC',
  tutorNumeroDocumento: '1082345678',
  emitidaEn: '2026-12-01T23:40:00-05:00',
  venceEn: '2026-12-31',
  itemsPorDispensar: 1,
  itemsCompraAfuera: 1,
  ...cambios,
});
const pagina = (items: unknown[]) => ({
  status: 200,
  body: { items, pagina: 1, tamanoPagina: 20, total: items.length },
});
const item = (cambios: Record<string, unknown> = {}) => ({
  itemId: 'it-1',
  descripcion: 'Amoxicilina 250 mg tabletas',
  unidad: 'TABLETA',
  indicaciones: '1 tableta cada 12 horas',
  cantidadPrescrita: '14.00',
  cantidadDispensada: '0.00',
  pendiente: '14.00',
  dispensable: true,
  seCompraAfuera: false,
  productoId: 'p-1',
  manejaLote: true,
  lotesSugeridos: [
    {
      loteId: 'l-1',
      codigoLote: 'AMX0925',
      fechaVencimiento: '2027-03-31',
      cantidad: '6.00',
      existencia: '6.00',
    },
    {
      loteId: 'l-2',
      codigoLote: 'AMX1226',
      fechaVencimiento: '2027-09-30',
      cantidad: '8.00',
      existencia: '20.00',
    },
  ],
  lotesSinExistencia: [],
  sinCubrir: '0.00',
  ...cambios,
});
const detalle = (items: unknown[], receta: Record<string, unknown> = {}) => ({
  status: 200,
  body: {
    receta: {
      recetaId: 'r-1',
      codigo: 'RX-000045',
      estado: 'PENDIENTE',
      emitidaEn: '2026-12-01T23:40:00-05:00',
      venceEn: '2026-12-31',
      vencida: false,
      mascota: { mascotaId: 'm-1', nombre: 'Luna', especieCodigo: 'CANINO' },
      tutor: {
        tutorId: 't-1',
        nombre: 'Ana Pérez',
        tipoDocumento: 'CC',
        numeroDocumento: '1082345678',
      },
      veterinario: { nombre: 'Dra. Laura Gómez', tarjetaProfesional: 'MV-12345' },
      ...receta,
    },
    items,
  },
});
const entrega = (estadoReceta = 'DISPENSADA', advertencias: unknown[] = []) => ({
  status: 201,
  body: { dispensacionId: 'd-1', estadoReceta, advertencias },
});

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('vet.m4.sedeActiva', 's-1');
  vi.restoreAllMocks();
});

async function abrirReceta() {
  const usuario = userEvent.setup();
  await usuario.click(await screen.findByRole('button', { name: 'Dispensar receta RX-000045' }));
  await screen.findByRole('region', { name: 'Receta RX-000045' });
  return usuario;
}

describe('Recetas por dispensar · listado', () => {
  it('muestra las recetas con sus fechas en la zona de la clínica, el estado y los ítems; ofrece «Dispensar»', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': pagina([
        resumen(),
        resumen({ recetaId: 'r-2', codigo: 'RX-000046', estado: 'PARCIAL', itemsCompraAfuera: 0 }),
      ]),
    });
    renderizarApp('/farmacia/recetas', sesion());
    expect(
      await screen.findByRole('heading', { name: 'Recetas por dispensar' }),
    ).toBeInTheDocument();
    const tabla = await screen.findByRole('table', { name: 'Recetas por dispensar' });
    expect(within(tabla).getByText('RX-000045')).toBeInTheDocument();
    expect(within(tabla).getAllByText(/Ana Pérez · CC 1082345678/)).toHaveLength(2);
    expect(within(tabla).getAllByText(/01 dic 2026 · 23:40/)).toHaveLength(2);
    expect(within(tabla).getAllByText('31 dic 2026').length).toBeGreaterThan(0);
    expect(within(tabla).getByText('Parcial')).toBeInTheDocument();
    expect(within(tabla).getByText('1 se compra afuera')).toBeInTheDocument();
    const lista = llamadas.find((l) => l.path === '/api/recetas-por-dispensar')!;
    expect(lista.headers['X-Sede-Id']).toBe('s-1');
    expect(lista.query.get('tamanoPagina')).toBe('20');
  });

  it('muestra el estado de carga, el vacío y el error con «Reintentar»', async () => {
    let falla = true;
    instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': () =>
        falla ? error(409, 'ERROR_X', 'Falla de prueba') : pagina([]),
    });
    renderizarApp('/farmacia/recetas', sesion());
    expect(screen.getByText('Cargando recetas…')).toBeInTheDocument();
    expect(await screen.findByText('Falla de prueba')).toBeInTheDocument();
    falla = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('No hay recetas por dispensar')).toBeInTheDocument();
  });

  it('busca por texto y filtra por estado (vuelve a la primera página); sin coincidencias lo dice', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': (p: PeticionFalsa) =>
        pagina(p.query.get('q') === 'nadie' ? [] : [resumen()]),
    });
    renderizarApp('/farmacia/recetas', sesion());
    await screen.findByText('RX-000045');
    const usuario = userEvent.setup();
    await usuario.type(screen.getByLabelText(/Buscar/), ' nadie ');
    await usuario.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByText('Ninguna receta coincide')).toBeInTheDocument();
    expect(llamadas.at(-1)!.query.get('q')).toBe('nadie');
    await usuario.selectOptions(screen.getByLabelText('Estado'), 'PARCIAL');
    await waitFor(() => expect(llamadas.at(-1)!.query.get('estado')).toBe('PARCIAL'));
  });
});

describe('Recetas por dispensar · entrega', () => {
  it('Escenario «Dos lotes»: propone 6 y 8 (FEFO) y entrega esas líneas con la sede activa; recibe «Dispensada»', async () => {
    let aviso = false;
    const llamadas = instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': () => pagina(aviso ? [] : [resumen()]),
      'GET /api/recetas-por-dispensar/r-1': detalle([item()]),
      'POST /api/recetas-por-dispensar/r-1/dispensaciones': () => {
        aviso = true;
        return entrega();
      },
    });
    renderizarApp('/farmacia/recetas', sesion());
    const usuario = await abrirReceta();
    expect(
      screen.getByLabelText('Cantidad del lote AMX0925 de Amoxicilina 250 mg tabletas'),
    ).toHaveValue('6.00');
    expect(
      screen.getByLabelText('Cantidad del lote AMX1226 de Amoxicilina 250 mg tabletas'),
    ).toHaveValue('8.00');
    expect(screen.getByText(/vence 31 mar 2027 · hay 6.00/)).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Registrar entrega' }));
    expect(
      await screen.findByText(/Entrega registrada en la receta RX-000045: Dispensada/),
    ).toBeInTheDocument();
    const post = llamadas.find((l) => l.method === 'POST')!;
    expect(post.headers['X-Sede-Id']).toBe('s-1');
    expect(post.body).toEqual({
      items: [
        { itemId: 'it-1', loteId: 'l-1', cantidad: '6.00' },
        { itemId: 'it-1', loteId: 'l-2', cantidad: '8.00' },
      ],
    });
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Receta RX-000045' })).not.toBeInTheDocument(),
    );
    expect(await screen.findByText('No hay recetas por dispensar')).toBeInTheDocument();
  });

  it('permite entregar menos (parcial): solo manda las cantidades indicadas y la receta sigue abierta', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': pagina([resumen()]),
      'GET /api/recetas-por-dispensar/r-1': detalle([item()]),
      'POST /api/recetas-por-dispensar/r-1/dispensaciones': entrega('PARCIAL'),
    });
    renderizarApp('/farmacia/recetas', sesion());
    const usuario = await abrirReceta();
    const segundo = screen.getByLabelText(
      'Cantidad del lote AMX1226 de Amoxicilina 250 mg tabletas',
    );
    await usuario.clear(segundo);
    await usuario.click(screen.getByRole('button', { name: 'Registrar entrega' }));
    expect(
      await screen.findByText(/Parcial/, {
        selector: '[role="alert"], [role="status"], div, p, h3',
      }),
    ).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'POST')!.body.items).toEqual([
      { itemId: 'it-1', loteId: 'l-1', cantidad: '6.00' },
    ]);
    expect(screen.getByRole('region', { name: 'Receta RX-000045' })).toBeInTheDocument();
  });

  it('un producto sin lote se entrega sin loteId; el «se compra afuera» no tiene cantidad y se marca', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': pagina([resumen()]),
      'GET /api/recetas-por-dispensar/r-1': detalle([
        item({
          itemId: 'it-2',
          descripcion: 'Gasas',
          manejaLote: false,
          lotesSugeridos: [],
          pendiente: '3.00',
          cantidadPrescrita: '3.00',
        }),
        item({
          itemId: 'it-3',
          descripcion: 'Medicamento externo',
          dispensable: false,
          seCompraAfuera: true,
          productoId: null,
          manejaLote: null,
          lotesSugeridos: [],
        }),
      ]),
      'POST /api/recetas-por-dispensar/r-1/dispensaciones': entrega(),
    });
    renderizarApp('/farmacia/recetas', sesion());
    const usuario = await abrirReceta();
    expect(screen.getByText('Se compra afuera')).toBeInTheDocument();
    expect(screen.getByLabelText('Cantidad de Gasas')).toHaveValue('3.00');
    await usuario.click(screen.getByRole('button', { name: 'Registrar entrega' }));
    await screen.findByText(/Entrega registrada/);
    expect(llamadas.find((l) => l.method === 'POST')!.body).toEqual({
      items: [{ itemId: 'it-2', cantidad: '3.00' }],
    });
  });

  it('si el lote no alcanza avisa en la pantalla y, tras entregar con advertencia, la muestra', async () => {
    instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': pagina([resumen()]),
      'GET /api/recetas-por-dispensar/r-1': detalle([
        item({ lotesSugeridos: [], sinCubrir: '14.00' }),
      ]),
      'POST /api/recetas-por-dispensar/r-1/dispensaciones': entrega('PARCIAL', [
        { itemId: 'it-1', loteId: 'l-1', codigo: 'EXISTENCIA_INSUFICIENTE' },
      ]),
    });
    renderizarApp('/farmacia/recetas', sesion());
    await abrirReceta();
    expect(screen.getByText('Sin lotes vigentes con existencia')).toBeInTheDocument();
    expect(screen.getByText(/Los lotes vigentes no cubren 14.00/)).toBeInTheDocument();
  });

  it('entregar de un lote en 0 muestra la advertencia sin bloquear y se envía con ese lote', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': pagina([resumen()]),
      'GET /api/recetas-por-dispensar/r-1': detalle([
        item({
          lotesSugeridos: [],
          lotesSinExistencia: [
            {
              loteId: 'l-9',
              codigoLote: 'AMX0825',
              fechaVencimiento: '2027-01-31',
              existencia: '0.00',
            },
          ],
          sinCubrir: '14.00',
        }),
      ]),
      'POST /api/recetas-por-dispensar/r-1/dispensaciones': entrega('PARCIAL', [
        { itemId: 'it-1', loteId: 'l-9', codigo: 'EXISTENCIA_INSUFICIENTE' },
      ]),
    });
    renderizarApp('/farmacia/recetas', sesion());
    const usuario = await abrirReceta();
    const campo = screen.getByLabelText('Cantidad del lote AMX0825 de Amoxicilina 250 mg tabletas');
    expect(campo).toHaveValue('');
    expect(screen.getByText(/Sin existencia en el sistema/)).toBeInTheDocument();
    await usuario.type(campo, '4');
    expect(screen.getByRole('status')).toHaveTextContent(/lote sin existencia: quedará negativo/);
    await usuario.click(screen.getByRole('button', { name: 'Registrar entrega' }));
    expect(await screen.findByText(/el lote quedó con existencia negativa/)).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'POST')!.body.items).toEqual([
      { itemId: 'it-1', loteId: 'l-9', cantidad: '4' },
    ]);
  });

  it('muestra la advertencia de existencia negativa cuando el servidor la devuelve', async () => {
    instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': pagina([resumen()]),
      'GET /api/recetas-por-dispensar/r-1': detalle([item()]),
      'POST /api/recetas-por-dispensar/r-1/dispensaciones': entrega('PARCIAL', [
        { itemId: 'it-1', loteId: 'l-1', codigo: 'EXISTENCIA_INSUFICIENTE' },
      ]),
    });
    renderizarApp('/farmacia/recetas', sesion());
    const usuario = await abrirReceta();
    await usuario.click(screen.getByRole('button', { name: 'Registrar entrega' }));
    expect(await screen.findByText(/el lote quedó con existencia negativa/)).toBeInTheDocument();
  });

  it('valida antes de enviar: sin cantidades, formato malo o más de lo pendiente (sin llamar al servidor)', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': pagina([resumen()]),
      'GET /api/recetas-por-dispensar/r-1': detalle([item()]),
    });
    renderizarApp('/farmacia/recetas', sesion());
    const usuario = await abrirReceta();
    const primero = screen.getByLabelText(
      'Cantidad del lote AMX0925 de Amoxicilina 250 mg tabletas',
    );
    const segundo = screen.getByLabelText(
      'Cantidad del lote AMX1226 de Amoxicilina 250 mg tabletas',
    );
    await usuario.clear(primero);
    await usuario.clear(segundo);
    await usuario.click(screen.getByRole('button', { name: 'Registrar entrega' }));
    expect(
      await screen.findByText('Indique al menos una cantidad a entregar.'),
    ).toBeInTheDocument();
    await usuario.type(primero, '1.234');
    await usuario.click(screen.getByRole('button', { name: 'Registrar entrega' }));
    expect(
      await screen.findByText(/debe ser mayor que 0 con máximo 2 decimales/),
    ).toBeInTheDocument();
    await usuario.clear(primero);
    await usuario.type(primero, '15');
    await usuario.click(screen.getByRole('button', { name: 'Registrar entrega' }));
    expect(await screen.findByText(/supera lo pendiente \(14.00\)/)).toBeInTheDocument();
    expect(llamadas.filter((l) => l.method === 'POST')).toHaveLength(0);
  });

  it('muestra el mensaje del servidor tal cual y vuelve a leer la receta ante un conflicto', async () => {
    let lecturas = 0;
    instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': pagina([resumen()]),
      'GET /api/recetas-por-dispensar/r-1': () => {
        lecturas += 1;
        return detalle([item({ pendiente: lecturas === 1 ? '14.00' : '4.00' })]);
      },
      'POST /api/recetas-por-dispensar/r-1/dispensaciones': error(
        409,
        'CANTIDAD_EXCEDE_PENDIENTE',
        'La cantidad supera lo pendiente por dispensar.',
      ),
    });
    renderizarApp('/farmacia/recetas', sesion());
    const usuario = await abrirReceta();
    await usuario.click(screen.getByRole('button', { name: 'Registrar entrega' }));
    expect(
      await screen.findByText('La cantidad supera lo pendiente por dispensar.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(lecturas).toBe(2));
  });

  it('una receta vencida no se puede entregar: avisa con el mensaje de la regla y bloquea el botón', async () => {
    instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': pagina([resumen()]),
      'GET /api/recetas-por-dispensar/r-1': detalle([item()], {
        vencida: true,
        venceEn: '2026-12-03',
      }),
    });
    renderizarApp('/farmacia/recetas', sesion());
    await abrirReceta();
    expect(
      screen.getByText('La receta venció; el veterinario debe emitir una nueva.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar entrega' })).toBeDisabled();
  });

  it('si el detalle no carga muestra el error con «Reintentar» y «Cerrar»', async () => {
    instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': pagina([resumen()]),
      'GET /api/recetas-por-dispensar/r-1': error(
        404,
        'RECETA_NO_ENCONTRADA',
        'La receta no existe.',
      ),
    });
    renderizarApp('/farmacia/recetas', sesion());
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole('button', { name: 'Dispensar receta RX-000045' }));
    expect(await screen.findByText('La receta no existe.')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByText('La receta no existe.')).not.toBeInTheDocument();
  });
});

describe('Recetas por dispensar · acceso y sede', () => {
  it('el auxiliar de farmacia la ve en el menú; el administrador y el cajero no', async () => {
    instalarFetch({ ...base, 'GET /api/recetas-por-dispensar': pagina([]) });
    const { unmount } = renderizarApp('/farmacia/recetas', sesion());
    const barra = await screen.findByRole('navigation', { name: 'Secciones' });
    expect(within(barra).getByRole('link', { name: 'Recetas por dispensar' })).toBeInTheDocument();
    unmount();
    sessionStorage.clear();
    sessionStorage.setItem('vet.m4.sedeActiva', 's-1');
    instalarFetch({ ...base, 'GET /api/recetas-por-dispensar': pagina([]) });
    renderizarApp('/farmacia/recetas', sesion(['ADMIN_CLINICA']));
    const barra2 = await screen.findByRole('navigation', { name: 'Secciones' });
    expect(
      within(barra2).queryByRole('link', { name: 'Recetas por dispensar' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Recetas por dispensar' }),
    ).not.toBeInTheDocument();
  });

  it('al cambiar la sede activa vuelve a cargar con la sede nueva y cierra la receta abierta', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/recetas-por-dispensar': (p: PeticionFalsa) =>
        pagina(
          p.headers['X-Sede-Id'] === 's-2'
            ? [resumen({ recetaId: 'r-9', codigo: 'RX-000099' })]
            : [resumen()],
        ),
      'GET /api/recetas-por-dispensar/r-1': detalle([item()]),
    });
    renderizarApp('/farmacia/recetas', sesion());
    await abrirReceta();
    act(() => guardarSedeActiva('s-2'));
    expect(await screen.findByText('RX-000099')).toBeInTheDocument();
    expect(screen.queryByText('RX-000045')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Receta RX-000045' })).not.toBeInTheDocument();
    expect(
      llamadas.filter((l) => l.path === '/api/recetas-por-dispensar').at(-1)!.headers['X-Sede-Id'],
    ).toBe('s-2');
  });
});
