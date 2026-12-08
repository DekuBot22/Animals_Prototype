// Feature M4-005
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExistenciaApi } from '../../api/existencias';
import { error, instalarFetch, renderizarApp, sesionDePrueba, type Ruta } from '../../test/helpers';

const base: Record<string, Ruta> = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': {
    status: 200,
    body: {
      items: [
        {
          sedeId: 's-1',
          nombre: 'Principal',
          ciudad: 'Santa Marta',
          direccion: 'Calle 1',
          telefono: null,
          activa: true,
        },
      ],
    },
  },
};
const lote = (extra: object) => ({
  loteId: 'l-1',
  codigoLote: 'AMX-A',
  fechaVencimiento: '2027-02-28',
  cantidadDisponible: '10.00',
  vencido: false,
  negativo: false,
  ...extra,
});
const amoxicilina: ExistenciaApi = {
  productoId: 'p-1',
  codigo: 'AMX-250',
  nombre: 'Amoxicilina 250 mg',
  unidad: 'TABLETA',
  stockMinimo: '0.00',
  existencia: '7.00',
  bajoMinimo: false,
  lotes: [
    lote({ loteId: 'l-neg', codigoLote: 'AMX-NEG', cantidadDisponible: '-3.00', negativo: true }),
    lote({}),
    lote({
      loteId: 'l-viejo',
      codigoLote: 'AMX-VIEJO',
      fechaVencimiento: '2026-12-03',
      cantidadDisponible: '5.00',
      vencido: true,
    }),
  ],
};
const pagina = (items: ExistenciaApi[]) => ({
  status: 200,
  body: { items, pagina: 1, tamanoPagina: 20, total: items.length },
});
const abrir = () =>
  renderizarApp('/inventario', sesionDePrueba({ roles: ['AUX_FARMACIA'], sedes: ['s-1'] }));
const ajustar = async (lote: string) => {
  await userEvent.click(
    await screen.findByRole('button', { name: `Ajustar lote ${lote} de Amoxicilina 250 mg` }),
  );
  return screen.findByRole('dialog');
};
const ajustes = (llamadas: { method: string; path: string }[]) =>
  llamadas.filter((l) => l.method === 'POST' && l.path === '/api/ajustes');

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('vet.m4.sedeActiva', 's-1');
  vi.restoreAllMocks();
});

describe('pantalla «Existencias · Ajustar» (acción de «Existencias y kardex»)', () => {
  it('Escenario «Conteo»: contar 8 en un lote con 10 envía cantidadContada como texto con motivo CONTEO_FISICO, la sede activa y recarga las existencias', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/existencias': pagina([amoxicilina]),
      'POST /api/ajustes': {
        status: 201,
        body: { ajusteId: 'a-1', tipo: 'NEGATIVO', cantidad: '2.00', saldoLote: '8.00' },
      },
    });
    abrir();
    const d = await ajustar('AMX-A');
    expect(within(d).getByText(/el sistema dice que hay 10/i)).toBeInTheDocument();
    // Un lote no negativo abre en «Contar»: el motivo ya es conteo físico y no se cambia.
    expect(within(d).getByLabelText(/Motivo/)).toBeDisabled();
    await userEvent.type(within(d).getByLabelText(/Cantidad contada/), '8');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    expect(
      await screen.findByText(
        /Ajuste registrado: el lote AMX-A de Amoxicilina 250 mg quedó con 8\./,
      ),
    ).toBeInTheDocument();
    const envio = ajustes(llamadas)[0] as unknown as {
      body: object;
      headers: Record<string, string>;
    };
    expect(envio.body).toEqual({
      productoId: 'p-1',
      loteId: 'l-1',
      cantidadContada: '8.00',
      motivo: 'CONTEO_FISICO',
    });
    expect(envio.headers['X-Sede-Id']).toBe('s-1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(llamadas.filter((l) => l.path === '/api/existencias').length).toBeGreaterThan(1),
    );
  });

  it('Escenario «Baja por vencimiento»: un lote vencido se puede ajustar; restar 5 con motivo Vencimiento', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/existencias': pagina([amoxicilina]),
      'POST /api/ajustes': {
        status: 201,
        body: { ajusteId: 'a-1', tipo: 'NEGATIVO', cantidad: '5.00', saldoLote: '0.00' },
      },
    });
    abrir();
    const d = await ajustar('AMX-VIEJO');
    await userEvent.selectOptions(within(d).getByLabelText(/Qué desea hacer/), 'RESTAR');
    await userEvent.type(within(d).getByLabelText(/^Cantidad/), '5');
    await userEvent.selectOptions(within(d).getByLabelText(/Motivo/), 'VENCIMIENTO');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    expect(await screen.findByText(/quedó con 0\./)).toBeInTheDocument();
    expect((ajustes(llamadas)[0] as unknown as { body: object }).body).toEqual({
      productoId: 'p-1',
      loteId: 'l-viejo',
      tipo: 'NEGATIVO',
      cantidad: '5.00',
      motivo: 'VENCIMIENTO',
    });
  });

  it('Escenario «Corrige negativo»: el lote en −3 abre sumando con motivo Corrección; sumar 3 envía POSITIVO', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/existencias': pagina([amoxicilina]),
      'POST /api/ajustes': {
        status: 201,
        body: { ajusteId: 'a-1', tipo: 'POSITIVO', cantidad: '3.00', saldoLote: '0.00' },
      },
    });
    abrir();
    const d = await ajustar('AMX-NEG');
    expect(within(d).getByLabelText(/Qué desea hacer/)).toHaveValue('SUMAR');
    expect(within(d).getByLabelText(/Motivo/)).toHaveValue('CORRECCION');
    await userEvent.type(within(d).getByLabelText(/^Cantidad/), '3');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    await screen.findByText(/Ajuste registrado/);
    expect((ajustes(llamadas)[0] as unknown as { body: object }).body).toEqual({
      productoId: 'p-1',
      loteId: 'l-neg',
      tipo: 'POSITIVO',
      cantidad: '3.00',
      motivo: 'CORRECCION',
    });
  });

  it('Escenario «Excede»: el aviso de la spec se muestra en la ventana, que sigue abierta, y no se recargan las existencias', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/existencias': pagina([amoxicilina]),
      'POST /api/ajustes': error(
        409,
        'AJUSTE_EXCEDE_EXISTENCIA',
        'Un ajuste negativo no puede dejar el lote por debajo de cero.',
      ),
    });
    abrir();
    const d = await ajustar('AMX-A');
    await userEvent.selectOptions(within(d).getByLabelText(/Qué desea hacer/), 'RESTAR');
    await userEvent.type(within(d).getByLabelText(/^Cantidad/), '50');
    await userEvent.selectOptions(within(d).getByLabelText(/Motivo/), 'PERDIDA');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    expect(
      await within(d).findByText('Un ajuste negativo no puede dejar el lote por debajo de cero.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(llamadas.filter((l) => l.path === '/api/existencias')).toHaveLength(1);
  });

  it('Escenario «Daño»: restar 2 con motivo Daño envía NEGATIVO con la cantidad como texto (nunca número)', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/existencias': pagina([amoxicilina]),
      'POST /api/ajustes': {
        status: 201,
        body: { ajusteId: 'a-1', tipo: 'NEGATIVO', cantidad: '2.00', saldoLote: '8.00' },
      },
    });
    abrir();
    const d = await ajustar('AMX-A');
    await userEvent.selectOptions(within(d).getByLabelText(/Qué desea hacer/), 'RESTAR');
    await userEvent.type(within(d).getByLabelText(/^Cantidad/), '2');
    await userEvent.selectOptions(within(d).getByLabelText(/Motivo/), 'DANO');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    await screen.findByText(/quedó con 8\./);
    const cuerpo = (ajustes(llamadas)[0] as unknown as { body: Record<string, unknown> }).body;
    expect(cuerpo).toMatchObject({ tipo: 'NEGATIVO', cantidad: '2.00', motivo: 'DANO' });
    expect(typeof cuerpo.cantidad).toBe('string');
  });

  it('caso límite «El motivo otro exige observación»: sin observación se marca el campo y no se envía; con observación se envía', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/existencias': pagina([amoxicilina]),
      'POST /api/ajustes': {
        status: 201,
        body: { ajusteId: 'a-1', tipo: 'NEGATIVO', cantidad: '1.00', saldoLote: '9.00' },
      },
    });
    abrir();
    const d = await ajustar('AMX-A');
    await userEvent.selectOptions(within(d).getByLabelText(/Qué desea hacer/), 'RESTAR');
    await userEvent.type(within(d).getByLabelText(/^Cantidad/), '1');
    await userEvent.selectOptions(within(d).getByLabelText(/Motivo/), 'OTRO');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    expect(
      await within(d).findByText('El motivo «Otro» exige una observación.'),
    ).toBeInTheDocument();
    expect(ajustes(llamadas)).toHaveLength(0);
    await userEvent.type(within(d).getByLabelText(/Observación/), ' Muestra para laboratorio ');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    await screen.findByText(/Ajuste registrado/);
    expect((ajustes(llamadas)[0] as unknown as { body: object }).body).toMatchObject({
      motivo: 'OTRO',
      observacion: 'Muestra para laboratorio',
    });
  });

  it('FR-002: el motivo es obligatorio y se ofrecen los de la spec, incluida la devolución del cliente; «Conteo físico» solo con «Contar»', async () => {
    const llamadas = instalarFetch({ ...base, 'GET /api/existencias': pagina([amoxicilina]) });
    abrir();
    const d = await ajustar('AMX-A');
    await userEvent.selectOptions(within(d).getByLabelText(/Qué desea hacer/), 'SUMAR');
    const motivo = within(d).getByLabelText(/Motivo/);
    expect(motivo).toHaveValue('');
    await userEvent.type(within(d).getByLabelText(/^Cantidad/), '1');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    expect(await within(d).findByText('Elija el motivo.')).toBeInTheDocument();
    expect(ajustes(llamadas)).toHaveLength(0);
    expect(
      within(motivo)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([
      'Elija…',
      'Vencimiento',
      'Daño',
      'Pérdida',
      'Devolución del cliente',
      'Corrección',
      'Otro',
    ]);
  });

  it('FR-001: cantidad vacía, cero o con 3 decimales marca el campo y no envía; el conteo admite 0', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/existencias': pagina([amoxicilina]),
      'POST /api/ajustes': {
        status: 201,
        body: { ajusteId: 'a-1', tipo: 'NEGATIVO', cantidad: '10.00', saldoLote: '0.00' },
      },
    });
    abrir();
    const d = await ajustar('AMX-A');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    expect(await within(d).findByText(/De 0 en adelante/)).toBeInTheDocument();
    await userEvent.selectOptions(within(d).getByLabelText(/Qué desea hacer/), 'RESTAR');
    await userEvent.selectOptions(within(d).getByLabelText(/Motivo/), 'DANO');
    for (const texto of ['0', '1.234']) {
      const cantidad = within(d).getByLabelText(/^Cantidad/);
      await userEvent.clear(cantidad);
      await userEvent.type(cantidad, texto);
      await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
      expect(
        await within(d).findByText(/Mayor que 0, con punto y máximo 2 decimales/),
      ).toBeInTheDocument();
    }
    expect(ajustes(llamadas)).toHaveLength(0);
    await userEvent.selectOptions(within(d).getByLabelText(/Qué desea hacer/), 'CONTAR');
    const contada = within(d).getByLabelText(/Cantidad contada/);
    await userEvent.clear(contada);
    await userEvent.type(contada, '0');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    await screen.findByText(/quedó con 0\./);
    expect((ajustes(llamadas)[0] as unknown as { body: object }).body).toMatchObject({
      cantidadContada: '0.00',
    });
  });

  it('errores del servidor por campo (DATOS_INVALIDOS) se muestran junto al campo; un fallo de red es legible', async () => {
    let n = 0;
    instalarFetch({
      ...base,
      'GET /api/existencias': pagina([amoxicilina]),
      'POST /api/ajustes': () =>
        ++n === 1
          ? error(
              400,
              'DATOS_INVALIDOS',
              'Uno o más datos no cumplen las reglas; revise los campos marcados.',
              [
                {
                  campo: 'cantidadContada',
                  problema:
                    'Lo contado coincide con la existencia del lote: no hay nada que ajustar',
                },
              ],
            )
          : error(404, 'LOTE_NO_ENCONTRADO', 'El lote no existe en la sede.'),
    });
    abrir();
    const d = await ajustar('AMX-A');
    await userEvent.type(within(d).getByLabelText(/Cantidad contada/), '10');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    expect(await within(d).findByText(/no hay nada que ajustar/)).toBeInTheDocument();
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    expect(await within(d).findByText('El lote no existe en la sede.')).toBeInTheDocument();
  });

  it('cada lote con existencia tiene su botón «Ajustar» (vigentes y vencidos); cancelar cierra sin enviar', async () => {
    const llamadas = instalarFetch({ ...base, 'GET /api/existencias': pagina([amoxicilina]) });
    abrir();
    await screen.findByRole('table', { name: 'Existencias de la sede' });
    expect(screen.getAllByRole('button', { name: /^Ajustar lote/ })).toHaveLength(3);
    const d = await ajustar('AMX-A');
    await userEvent.click(within(d).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(ajustes(llamadas)).toHaveLength(0);
  });

  it('Lote en 0: «Otro lote» ofrece también los lotes que el sistema tiene en 0 y un conteo de 4 se envía para ese lote', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/existencias': pagina([amoxicilina]),
      'GET /api/ajustes/lotes': {
        status: 200,
        body: {
          items: [
            lote({}),
            lote({ loteId: 'l-cero', codigoLote: 'AMX-CERO', cantidadDisponible: '0.00' }),
          ],
        },
      },
      'POST /api/ajustes': {
        status: 201,
        body: { ajusteId: 'a-1', tipo: 'POSITIVO', cantidad: '4.00', saldoLote: '4.00' },
      },
    });
    abrir();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Ajustar otro lote de Amoxicilina 250 mg' }),
    );
    const d = await screen.findByRole('dialog');
    // Sin lote elegido todavía: pide elegirlo y no envía.
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    expect(await within(d).findByText('Elija el lote.')).toBeInTheDocument();
    expect(ajustes(llamadas)).toHaveLength(0);

    const selector = within(d).getByLabelText(/^Lote/);
    await waitFor(() =>
      expect(
        within(selector)
          .getAllByRole('option')
          .map((o) => o.textContent),
      ).toEqual(['Elija…', 'AMX-A · hay 10', 'AMX-CERO · hay 0']),
    );
    expect(llamadas.find((l) => l.path === '/api/ajustes/lotes')!.query.get('productoId')).toBe(
      'p-1',
    );
    await userEvent.selectOptions(selector, 'l-cero');
    expect(within(d).getByLabelText(/Motivo/)).toHaveValue('CONTEO_FISICO');
    await userEvent.type(within(d).getByLabelText(/Cantidad contada/), '4');
    await userEvent.click(within(d).getByRole('button', { name: 'Registrar ajuste' }));
    expect(
      await screen.findByText(/lote AMX-CERO de Amoxicilina 250 mg quedó con 4\./),
    ).toBeInTheDocument();
    expect((ajustes(llamadas)[0] as unknown as { body: object }).body).toEqual({
      productoId: 'p-1',
      loteId: 'l-cero',
      cantidadContada: '4.00',
      motivo: 'CONTEO_FISICO',
    });
  });

  it('Lote en 0: si no se pueden cargar los lotes al abrir «Otro lote», se avisa con el mensaje del servidor', async () => {
    instalarFetch({
      ...base,
      'GET /api/existencias': pagina([amoxicilina]),
      'GET /api/ajustes/lotes': error(
        404,
        'PRODUCTO_NO_ENCONTRADO',
        'El producto no existe en la clínica o está archivado.',
      ),
    });
    abrir();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Ajustar otro lote de Amoxicilina 250 mg' }),
    );
    expect(
      await screen.findByText('El producto no existe en la clínica o está archivado.'),
    ).toBeInTheDocument();
  });
});
