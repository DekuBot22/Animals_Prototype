// Feature M4-011
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlertaApi } from '../../api/alertas';
import { guardarSedeActiva } from '../../auth/sedeActiva';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';

const sede = (sedeId: string, nombre: string) => ({
  sedeId,
  nombre,
  ciudad: 'Santa Marta',
  direccion: 'Calle 1',
  telefono: null,
  activa: true,
});
const base: Record<string, Ruta> = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': {
    status: 200,
    body: { items: [sede('s-1', 'Sede Centro'), sede('s-2', 'Sede Norte')] },
  },
};

const amoxicilina = {
  productoId: 'p-1',
  codigo: 'AMX-250',
  nombre: 'Amoxicilina 250 mg',
  unidad: 'TABLETA',
};
const gasas = { productoId: 'p-2', codigo: 'GAS-01', nombre: 'Gasas estériles', unidad: 'UNIDAD' };

const stockBajo: AlertaApi = {
  tipo: 'STOCK_BAJO',
  producto: amoxicilina,
  cantidad: '30.00',
  stockMinimo: '50.00',
};
const negativa: AlertaApi = {
  tipo: 'EXISTENCIA_NEGATIVA',
  producto: gasas,
  lote: { loteId: 'l-sin', codigoLote: 'SIN-LOTE' },
  cantidad: '-2.00',
};
const porVencer: AlertaApi = {
  tipo: 'POR_VENCER',
  producto: amoxicilina,
  lote: { loteId: 'l-pv', codigoLote: 'AMX0125' },
  cantidad: '12.00',
  fechaVencimiento: '2027-01-13',
  diasParaVencer: 40,
};
const venceHoy: AlertaApi = {
  ...porVencer,
  lote: { loteId: 'l-hoy', codigoLote: 'AMX-HOY' },
  fechaVencimiento: '2026-12-04',
  diasParaVencer: 0,
};
const vencida: AlertaApi = {
  tipo: 'VENCIDO',
  producto: amoxicilina,
  lote: { loteId: 'l-v', codigoLote: 'AMX0825' },
  cantidad: '5.00',
  fechaVencimiento: '2026-11-01',
};
const cuatro = [stockBajo, negativa, porVencer, vencida];
const resumenDe = (items: AlertaApi[]) => ({
  status: 200,
  body: {
    STOCK_BAJO: items.filter((a) => a.tipo === 'STOCK_BAJO').length,
    EXISTENCIA_NEGATIVA: items.filter((a) => a.tipo === 'EXISTENCIA_NEGATIVA').length,
    POR_VENCER: items.filter((a) => a.tipo === 'POR_VENCER').length,
    VENCIDO: items.filter((a) => a.tipo === 'VENCIDO').length,
  },
});
const lista = (items: AlertaApi[]) => ({ status: 200, body: { items } });
const rutas = (items: AlertaApi[], extra: Record<string, Ruta> = {}): Record<string, Ruta> => ({
  ...base,
  'GET /api/alertas': lista(items),
  'GET /api/alertas/resumen': resumenDe(items),
  ...extra,
});

const auxiliar = () =>
  sesionDePrueba({ roles: ['AUX_FARMACIA'], sedes: ['s-1', 's-2'], nombre: 'Aux Ana' });
const administrador = () =>
  sesionDePrueba({ roles: ['ADMIN_CLINICA'], sedes: ['s-1', 's-2'], nombre: 'Ana Admin' });
const tablaDeAlertas = async () =>
  within(await screen.findByRole('table', { name: 'Alertas de la sede' }));

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('vet.m4.sedeActiva', 's-1');
  vi.restoreAllMocks();
});

describe('Pantalla «Alertas» (/inventario/alertas)', () => {
  it('lista los cuatro tipos de la sede activa con el detalle de cada uno: 30 de 50, negativa, 40 días y vencida', async () => {
    const llamadas = instalarFetch(rutas(cuatro));
    renderizarApp('/inventario/alertas', auxiliar());

    const t = await tablaDeAlertas();
    const filas = t.getAllByRole('row').slice(1);
    expect(filas).toHaveLength(4);

    // Bajo mínimo: 30 de 50.
    expect(within(filas[0]).getByText('Stock bajo')).toBeInTheDocument();
    expect(within(filas[0]).getByText(/AMX-250 · Amoxicilina 250 mg/)).toBeInTheDocument();
    expect(within(filas[0]).getByText('30 de 50')).toBeInTheDocument();
    // Negativa: el lote técnico se muestra «Sin lote», con signo.
    expect(within(filas[1]).getByText('Existencia negativa')).toBeInTheDocument();
    expect(within(filas[1]).getByText('Sin lote')).toBeInTheDocument();
    expect(within(filas[1]).getByText('−2')).toBeInTheDocument();
    // Por vencer: 40 días.
    expect(within(filas[2]).getByText('Por vencer')).toBeInTheDocument();
    expect(within(filas[2]).getByText('AMX0125')).toBeInTheDocument();
    expect(within(filas[2]).getByText('Faltan 40 días (13 ene 2027)')).toBeInTheDocument();
    // Vencido: con la acción de dar de baja.
    expect(within(filas[3]).getByText('Vencido')).toBeInTheDocument();
    expect(within(filas[3]).getByText('Venció el 01 nov 2026')).toBeInTheDocument();
    expect(
      within(filas[3]).getByRole('button', {
        name: 'Dar de baja lote AMX0825 de Amoxicilina 250 mg',
      }),
    ).toBeInTheDocument();

    const pedida = llamadas.find((l) => l.path === '/api/alertas')!;
    expect(pedida.headers['X-Sede-Id']).toBe('s-1');
    expect(pedida.headers.Authorization).toBe('Bearer token-de-prueba');
  });

  it('vence hoy: «Vence hoy» (0 días)', async () => {
    instalarFetch(rutas([venceHoy]));
    renderizarApp('/inventario/alertas', auxiliar());
    expect(await screen.findByText('Vence hoy (04 dic 2026)')).toBeInTheDocument();
  });

  it('estado de carga, vacío y error con reintento', async () => {
    let intentos = 0;
    instalarFetch(
      rutas([], {
        'GET /api/alertas': () => {
          intentos += 1;
          return intentos === 1
            ? error(500, 'ERROR_INTERNO', 'No se pudo completar la operación.')
            : lista([]);
        },
      }),
    );
    renderizarApp('/inventario/alertas', auxiliar());
    expect(screen.getByRole('status')).toHaveTextContent('Cargando alertas…');
    expect(await screen.findByText('No se pudieron cargar las alertas')).toBeInTheDocument();
    expect(screen.getByText('No se pudo completar la operación.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('No hay alertas en esta sede')).toBeInTheDocument();
  });

  it('el filtro por tipo muestra solo ese tipo con su conteo y avisa si no hay de ese tipo', async () => {
    instalarFetch(rutas([stockBajo, negativa, vencida]));
    renderizarApp('/inventario/alertas', auxiliar());
    await tablaDeAlertas();

    const filtros = within(screen.getByRole('group', { name: 'Filtrar por tipo de alerta' }));
    expect(filtros.getByRole('button', { name: 'Todas (3)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(filtros.getByRole('button', { name: 'Vencido (1)' }));
    const t = await tablaDeAlertas();
    expect(t.getAllByRole('row')).toHaveLength(2);
    expect(t.getByText('Vencido')).toBeInTheDocument();
    expect(t.queryByText('Stock bajo')).not.toBeInTheDocument();

    await userEvent.click(filtros.getByRole('button', { name: 'Por vencer (0)' }));
    expect(await screen.findByText('No hay alertas de «Por vencer»')).toBeInTheDocument();
  });

  it('«Dar de baja» abre la ventana de ajuste de M4-005 con el lote preseleccionado y listo para restar por vencimiento; al registrar, la lista se recarga', async () => {
    let ajustado = false;
    const llamadas = instalarFetch(
      rutas([vencida], {
        'GET /api/alertas': () => lista(ajustado ? [] : [vencida]),
        'GET /api/ajustes/lotes': {
          status: 200,
          body: {
            items: [
              {
                loteId: 'l-v',
                codigoLote: 'AMX0825',
                fechaVencimiento: '2026-11-01',
                cantidadDisponible: '5.00',
                vencido: true,
                negativo: false,
              },
            ],
          },
        },
        'POST /api/ajustes': () => {
          ajustado = true;
          return {
            status: 201,
            body: { ajusteId: 'a-1', tipo: 'NEGATIVO', cantidad: '5.00', saldoLote: '0.00' },
          };
        },
      }),
    );
    renderizarApp('/inventario/alertas', auxiliar());
    await userEvent.click(
      await screen.findByRole('button', {
        name: 'Dar de baja lote AMX0825 de Amoxicilina 250 mg',
      }),
    );

    const d = within(await screen.findByRole('dialog'));
    expect(d.getByText('Ajustar lote AMX0825')).toBeInTheDocument();
    expect(d.getByRole('combobox', { name: /Lote/ })).toHaveValue('l-v');
    expect(d.getByRole('combobox', { name: /Qué desea hacer/ })).toHaveValue('RESTAR');
    expect(d.getByRole('textbox', { name: /Cantidad/ })).toHaveValue('5.00');
    expect(d.getByRole('combobox', { name: /Motivo/ })).toHaveValue('VENCIMIENTO');

    await userEvent.click(d.getByRole('button', { name: 'Registrar ajuste' }));
    expect(
      await screen.findByText(
        /Ajuste registrado: el lote AMX0825 de Amoxicilina 250 mg quedó con 0/,
      ),
    ).toBeInTheDocument();
    const envio = llamadas.find((l) => l.method === 'POST' && l.path === '/api/ajustes')!;
    expect(envio.body).toEqual({
      productoId: 'p-1',
      loteId: 'l-v',
      tipo: 'NEGATIVO',
      cantidad: '5.00',
      motivo: 'VENCIMIENTO',
    });
    expect(envio.headers['X-Sede-Id']).toBe('s-1');
    // La alerta desaparece sola: la lista se recargó.
    expect(await screen.findByText('No hay alertas en esta sede')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('«Ajustar» una existencia negativa abre la ventana de M4-005 con el lote, para sumar con motivo «Corrección»', async () => {
    instalarFetch(
      rutas([negativa], {
        'GET /api/ajustes/lotes': {
          status: 200,
          body: {
            items: [
              {
                loteId: 'l-sin',
                codigoLote: 'SIN-LOTE',
                fechaVencimiento: null,
                cantidadDisponible: '-2.00',
                vencido: false,
                negativo: true,
              },
            ],
          },
        },
      }),
    );
    renderizarApp('/inventario/alertas', auxiliar());
    await userEvent.click(
      await screen.findByRole('button', { name: 'Ajustar lote Sin lote de Gasas estériles' }),
    );
    const d = within(await screen.findByRole('dialog'));
    expect(d.getByRole('combobox', { name: /Qué desea hacer/ })).toHaveValue('SUMAR');
    expect(d.getByRole('combobox', { name: /Motivo/ })).toHaveValue('CORRECCION');
    expect(d.getByText(/El sistema dice que hay −2/)).toBeInTheDocument();
  });

  it('el stock bajo y el por vencer no tienen acción de ajuste (no hay nada que dar de baja ni corregir)', async () => {
    instalarFetch(rutas([stockBajo, porVencer]));
    renderizarApp('/inventario/alertas', auxiliar());
    const t = await tablaDeAlertas();
    expect(t.queryByRole('button')).not.toBeInTheDocument();
  });

  it('cambio de sede: pide de nuevo con la sede elegida, sin recargar y sin las alertas de la anterior; la ventana de ajuste abierta se cierra', async () => {
    const llamadas = instalarFetch(
      rutas([], {
        'GET /api/alertas': (p) =>
          lista(
            p.headers['X-Sede-Id'] === 's-2'
              ? [{ ...negativa, producto: { ...gasas, nombre: 'Gasas de Norte' } }]
              : [vencida],
          ),
        'GET /api/alertas/resumen': (p) =>
          resumenDe(p.headers['X-Sede-Id'] === 's-2' ? [negativa] : [vencida]),
        'GET /api/ajustes/lotes': { status: 200, body: { items: [] } },
      }),
    );
    renderizarApp('/inventario/alertas', auxiliar());
    await userEvent.click(await screen.findByRole('button', { name: /Dar de baja lote AMX0825/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    const barra = screen.getByRole('navigation', { name: 'Secciones' });

    await userEvent.selectOptions(
      await screen.findByRole('combobox', { name: 'Sede activa' }),
      's-2',
    );

    expect(await screen.findByText(/Gasas de Norte/)).toBeInTheDocument();
    expect(screen.queryByText(/AMX0825/)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      llamadas.filter((l) => l.path === '/api/alertas').map((l) => l.headers['X-Sede-Id']),
    ).toEqual(['s-1', 's-2']);
    expect(screen.getByRole('navigation', { name: 'Secciones' })).toBe(barra);
    expect(llamadas.filter((l) => l.path === '/api/clinica')).toHaveLength(1);
    expect(llamadas.filter((l) => l.path === '/api/sedes')).toHaveLength(1);

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Sede activa' }), 's-1');
    expect(
      await screen.findByRole('button', { name: /Dar de baja lote AMX0825/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('una respuesta tardía de la sede anterior no pisa a la sede activa', async () => {
    let soltarCentro: (() => void) | undefined;
    const centro = new Promise<void>((resolver) => {
      soltarCentro = resolver;
    });
    // Se simula una respuesta lenta: la de s-1 se entrega cuando ya se eligió s-2.
    const original = globalThis.fetch;
    instalarFetch(
      rutas([], {
        'GET /api/alertas': (p) =>
          lista(
            p.headers['X-Sede-Id'] === 's-2'
              ? [{ ...negativa, producto: { ...gasas, nombre: 'Gasas de Norte' } }]
              : [vencida],
          ),
      }),
    );
    const rapido = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const cabeceras = (init?.headers ?? {}) as Record<string, string>;
      if (
        String(input).includes('/api/alertas') &&
        !String(input).includes('resumen') &&
        cabeceras['X-Sede-Id'] === 's-1'
      ) {
        await centro;
      }
      return rapido(input, init);
    });
    renderizarApp('/inventario/alertas', auxiliar());
    await screen.findByRole('combobox', { name: 'Sede activa' });
    guardarSedeActiva('s-2');
    expect(await screen.findByText(/Gasas de Norte/)).toBeInTheDocument();
    soltarCentro?.();
    await waitFor(() => expect(screen.queryByText(/AMX0825/)).not.toBeInTheDocument());
    expect(screen.getByText(/Gasas de Norte/)).toBeInTheDocument();
    globalThis.fetch = original;
  });
});

describe('Días de aviso de vencimiento (solo el administrador)', () => {
  const configuracion = (dias: number, version: number) => ({
    status: 200,
    body: { diasAvisoVencimiento: dias, version },
  });

  it('el auxiliar de farmacia no ve la configuración ni la pide', async () => {
    const llamadas = instalarFetch(rutas(cuatro));
    renderizarApp('/inventario/alertas', auxiliar());
    await tablaDeAlertas();
    expect(screen.queryByText('Días de aviso de vencimiento')).not.toBeInTheDocument();
    expect(llamadas.some((l) => l.path === '/admin/configuracion-alertas')).toBe(false);
  });

  it('el administrador ve los días vigentes, los cambia a 90 con la versión leída y las alertas se recargan', async () => {
    let guardado = false;
    const llamadas = instalarFetch(
      rutas([], {
        'GET /admin/configuracion-alertas': configuracion(60, 0),
        'PUT /admin/configuracion-alertas': () => {
          guardado = true;
          return configuracion(90, 1);
        },
        'GET /api/alertas': () => lista(guardado ? [porVencer, venceHoy] : [porVencer]),
      }),
    );
    renderizarApp('/inventario/alertas', administrador());
    const campo = await screen.findByRole('textbox', { name: /Días de aviso/ });
    await waitFor(() => expect(campo).toHaveValue('60'));
    await tablaDeAlertas();

    await userEvent.clear(campo);
    await userEvent.type(campo, '90');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar días' }));

    expect(
      await screen.findByText(/Días de aviso guardados: los lotes que vencen en 90 días/),
    ).toBeInTheDocument();
    const envio = llamadas.find((l) => l.method === 'PUT')!;
    expect(envio.body).toEqual({ diasAvisoVencimiento: 90, version: 0 });
    expect(envio.headers['X-Sede-Id']).toBeUndefined();
    await waitFor(async () => expect((await tablaDeAlertas()).getAllByRole('row')).toHaveLength(3));
  });

  it('valida 1 a 365 antes de enviar y no llama al servidor', async () => {
    const llamadas = instalarFetch(
      rutas([], { 'GET /admin/configuracion-alertas': configuracion(60, 1) }),
    );
    renderizarApp('/inventario/alertas', administrador());
    const campo = await screen.findByRole('textbox', { name: /Días de aviso/ });
    await waitFor(() => expect(campo).toHaveValue('60'));
    for (const malo of ['0', '366', '1.5', 'abc', '']) {
      await userEvent.clear(campo);
      if (malo) await userEvent.type(campo, malo);
      await userEvent.click(screen.getByRole('button', { name: 'Guardar días' }));
      expect(await screen.findByText('Debe ser un número entero de 1 a 365.')).toBeInTheDocument();
    }
    expect(llamadas.some((l) => l.method === 'PUT')).toBe(false);
  });

  it('muestra el mensaje del servidor junto al campo si lo rechaza (DATOS_INVALIDOS)', async () => {
    instalarFetch(
      rutas([], {
        'GET /admin/configuracion-alertas': configuracion(60, 1),
        'PUT /admin/configuracion-alertas': error(
          400,
          'DATOS_INVALIDOS',
          'Uno o más datos no cumplen las reglas; revise los campos marcados.',
          [{ campo: 'diasAvisoVencimiento', problema: 'Debe ser un número entero de 1 a 365' }],
        ),
      }),
    );
    renderizarApp('/inventario/alertas', administrador());
    const campo = await screen.findByRole('textbox', { name: /Días de aviso/ });
    await waitFor(() => expect(campo).toHaveValue('60'));
    await userEvent.clear(campo);
    await userEvent.type(campo, '30');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar días' }));
    expect(await screen.findByText('Debe ser un número entero de 1 a 365')).toBeInTheDocument();
    expect(
      screen.getByText('Uno o más datos no cumplen las reglas; revise los campos marcados.'),
    ).toBeInTheDocument();
  });

  it('VERSION_EN_CONFLICTO: avisa con el mensaje del servidor y recarga los días vigentes', async () => {
    let lecturas = 0;
    instalarFetch(
      rutas([], {
        'GET /admin/configuracion-alertas': () => {
          lecturas += 1;
          return lecturas === 1 ? configuracion(60, 1) : configuracion(120, 2);
        },
        'PUT /admin/configuracion-alertas': error(
          409,
          'VERSION_EN_CONFLICTO',
          'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
        ),
      }),
    );
    renderizarApp('/inventario/alertas', administrador());
    const campo = await screen.findByRole('textbox', { name: /Días de aviso/ });
    await waitFor(() => expect(campo).toHaveValue('60'));
    await userEvent.clear(campo);
    await userEvent.type(campo, '30');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar días' }));

    expect(
      await screen.findByText('Otra persona modificó el recurso; recárguelo y vuelva a intentar.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(campo).toHaveValue('120'));
    expect(lecturas).toBe(2);
  });

  it('si no se pueden leer los días, lo dice con un botón para reintentar', async () => {
    let intentos = 0;
    instalarFetch(
      rutas([], {
        'GET /admin/configuracion-alertas': () => {
          intentos += 1;
          return intentos === 1
            ? error(500, 'ERROR_INTERNO', 'No se pudo completar la operación.')
            : configuracion(45, 1);
        },
      }),
    );
    renderizarApp('/inventario/alertas', administrador());
    expect(await screen.findByText('No se pudieron cargar los días de aviso')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(async () =>
      expect(await screen.findByRole('textbox', { name: /Días de aviso/ })).toHaveValue('45'),
    );
  });
});

describe('Permisos de la pantalla', () => {
  it('AUX_FARMACIA y ADMIN_CLINICA ven «Alertas» en el menú; otros roles no abren la pantalla', async () => {
    instalarFetch(rutas([]));
    const { unmount } = renderizarApp('/inventario/alertas', auxiliar());
    expect(
      within(await screen.findByRole('navigation', { name: 'Secciones' })).getByRole('link', {
        name: /Alertas/,
      }),
    ).toBeInTheDocument();
    unmount();

    renderizarApp('/inventario/alertas', administrador());
    expect(
      within(await screen.findByRole('navigation', { name: 'Secciones' })).getByRole('link', {
        name: /Alertas/,
      }),
    ).toBeInTheDocument();
  });

  it('un cajero no ve el enlace y la ruta responde «Sin permiso»', async () => {
    instalarFetch(rutas([]));
    renderizarApp('/inventario/alertas', sesionDePrueba({ roles: ['CAJERO'], sedes: ['s-1'] }));
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Alertas/ })).not.toBeInTheDocument();
  });
});
