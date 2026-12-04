// Feature M4-002
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProductoApi } from '../../api/productos';
import {
  error,
  instalarFetch,
  renderizarApp,
  sesionDePrueba,
  type PeticionFalsa,
  type Ruta,
} from '../../test/helpers';
import { borradorDe, cuerpoDe, validarProducto } from './FormularioDeProducto';

const SEDE_1 = 's-1';
const SEDE_2 = 's-2';

const base: Record<string, Ruta> = {
  'GET /api/clinica': { status: 200, body: { nombreComercial: 'Patitas', plan: 'PRO' } },
  'GET /api/sedes': {
    status: 200,
    body: {
      items: [
        {
          sedeId: SEDE_1,
          nombre: 'Sede Centro',
          ciudad: 'Santa Marta',
          direccion: 'x',
          telefono: null,
          activa: true,
        },
        {
          sedeId: SEDE_2,
          nombre: 'Sede Rodadero',
          ciudad: 'Santa Marta',
          direccion: 'y',
          telefono: null,
          activa: true,
        },
      ],
    },
  },
  'GET /api/proveedores': {
    status: 200,
    body: {
      items: [{ proveedorId: 'prov-1', razonSocial: 'Distribuidora del Caribe', activo: true }],
      pagina: 1,
      tamanoPagina: 100,
      total: 1,
    },
  },
};

const amoxicilina: ProductoApi = {
  productoId: 'pr-1',
  codigo: 'AMX-250',
  nombre: 'Amoxicilina 250 mg',
  presentacion: 'Caja x 20 tabletas',
  categoria: 'MEDICAMENTO',
  unidad: 'TABLETA',
  requiereReceta: true,
  facturableEnAtencion: true,
  manejaLote: true,
  precioBase: '1200.00',
  categoriaImpuesto: 'EXCLUIDO',
  proveedorPreferidoId: null,
  estado: 'ACTIVO',
  version: 2,
  stockMinimo: [{ sedeId: SEDE_1, stockMinimo: '50.00' }],
  actualizadoEn: '2026-12-04T10:30:00-05:00',
};
const gasas: ProductoApi = {
  ...amoxicilina,
  productoId: 'pr-2',
  codigo: 'GAS-01',
  nombre: 'Gasas estériles',
  presentacion: 'Paquete x 10',
  categoria: 'INSUMO',
  unidad: 'UNIDAD',
  requiereReceta: false,
  facturableEnAtencion: false,
  manejaLote: false,
  precioBase: '800.00',
  categoriaImpuesto: 'GENERAL',
  version: 1,
  stockMinimo: [],
};
const vieja: ProductoApi = {
  ...gasas,
  productoId: 'pr-3',
  codigo: 'OLD-1',
  nombre: 'Vendas viejas',
  estado: 'ARCHIVADO',
};

const pagina = (items: ProductoApi[]) => ({
  status: 200,
  body: { items, pagina: 1, tamanoPagina: 20, total: items.length },
});

const abrir = () =>
  renderizarApp('/configuracion/productos', sesionDePrueba({ sedes: [SEDE_1, SEDE_2] }));

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('pantalla «Productos»', () => {
  it('muestra la carga y luego la tabla con precio con formato, impuesto, receta, cobro aparte y lote', async () => {
    instalarFetch({ ...base, 'GET /admin/productos': pagina([amoxicilina, gasas]) });
    abrir();
    expect(screen.getByText('Cargando productos…')).toBeInTheDocument();
    const tabla = await screen.findByRole('table', { name: 'Productos' });
    const filas = within(tabla).getAllByRole('row');
    expect(within(filas[1]).getByText('AMX-250')).toBeInTheDocument();
    expect(within(filas[1]).getByText('$ 1.200,00')).toBeInTheDocument();
    expect(within(filas[1]).getByText('Excluido')).toBeInTheDocument();
    expect(within(filas[1]).getByText('Medicamento')).toBeInTheDocument();
    expect(within(filas[2]).getByText('$ 800,00')).toBeInTheDocument();
    // Gasas: sin receta, sin cobro aparte, sin lote.
    expect(within(filas[2]).getAllByText('No')).toHaveLength(3);
    expect(within(filas[1]).getAllByText('Sí')).toHaveLength(3);
  });

  it('sin productos muestra el estado vacío; con filtros sin resultados, el aviso de filtros', async () => {
    instalarFetch({
      ...base,
      'GET /admin/productos': (p: PeticionFalsa) => (p.query.get('q') ? pagina([]) : pagina([])),
    });
    abrir();
    expect(await screen.findByText('Todavía no hay productos')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Buscar por código, nombre o presentación'), 'zzz');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByText('Ningún producto coincide')).toBeInTheDocument();
  });

  it('si la carga falla muestra el mensaje legible del servidor y permite reintentar', async () => {
    let intentos = 0;
    instalarFetch({
      ...base,
      'GET /admin/productos': () => {
        intentos += 1;
        return intentos === 1
          ? error(
              403,
              'PROHIBIDO',
              'El rol del usuario no permite esta operación o el recurso no le corresponde.',
            )
          : pagina([amoxicilina]);
      },
    });
    abrir();
    expect(
      await screen.findByText(/El rol del usuario no permite esta operación/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByText('Amoxicilina 250 mg')).toBeInTheDocument();
  });

  it('busca, filtra por categoría y pide los archivados enviando q, categoria e incluirArchivados', async () => {
    const llamadas = instalarFetch({ ...base, 'GET /admin/productos': pagina([amoxicilina]) });
    abrir();
    await screen.findByText('Amoxicilina 250 mg');
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'VACUNA');
    await userEvent.click(screen.getByLabelText('Incluir archivados'));
    await userEvent.type(screen.getByLabelText('Buscar por código, nombre o presentación'), 'amox');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => {
      const ultima = llamadas.filter((l) => l.path === '/admin/productos').pop()!;
      expect(ultima.query.get('q')).toBe('amox');
      expect(ultima.query.get('categoria')).toBe('VACUNA');
      expect(ultima.query.get('incluirArchivados')).toBe('true');
    });
  });

  it('un producto archivado no ofrece acciones', async () => {
    instalarFetch({ ...base, 'GET /admin/productos': pagina([vieja]) });
    abrir();
    const fila = (await screen.findByText('Vendas viejas')).closest('tr')!;
    expect(
      within(fila).getByText('Archivado', { selector: 'span:not([class*="secundario"])' }),
    ).toBeInTheDocument();
    expect(within(fila).queryByRole('button')).toBeNull();
  });

  it('Crear: valida en pantalla; medicamento deja el lote marcado y bloqueado; envía el precio como texto con 2 decimales', async () => {
    let lista = [gasas];
    const llamadas = instalarFetch({
      ...base,
      'GET /admin/productos': () => pagina(lista),
      'POST /admin/productos': () => {
        lista = [...lista, amoxicilina];
        return { status: 201, body: { productoId: 'pr-1', version: 1 } };
      },
    });
    abrir();
    await screen.findByText('Gasas estériles');
    await userEvent.click(screen.getByRole('button', { name: 'Nuevo producto' }));
    const dialogo = screen.getByRole('dialog');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar producto' }));
    expect(within(dialogo).getByText('Escriba el código.')).toBeInTheDocument();
    expect(within(dialogo).getByText('Escriba el nombre.')).toBeInTheDocument();
    expect(within(dialogo).getByText(/Escriba un precio de 0 en adelante/)).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'POST')).toBe(false);

    const lote = within(dialogo).getByLabelText(/Maneja lote/);
    expect(lote).toBeChecked();
    expect(lote).toBeDisabled();
    expect(within(dialogo).getByLabelText('Requiere receta')).toBeChecked();

    await userEvent.type(within(dialogo).getByLabelText(/^Código/), 'AMX-250');
    await userEvent.type(within(dialogo).getByLabelText(/^Nombre/), ' Amoxicilina 250 mg ');
    await userEvent.type(within(dialogo).getByLabelText(/^Presentación/), 'Caja x 20 tabletas');
    await userEvent.selectOptions(within(dialogo).getByLabelText(/^Unidad/), 'TABLETA');
    await userEvent.type(within(dialogo).getByLabelText(/^Precio base/), '1200');
    await userEvent.selectOptions(
      within(dialogo).getByLabelText(/^Categoría de impuesto/),
      'EXCLUIDO',
    );
    await userEvent.selectOptions(within(dialogo).getByLabelText('Proveedor preferido'), 'prov-1');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar producto' }));

    expect(await screen.findByText('Producto creado.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'POST')!.body).toEqual({
      codigo: 'AMX-250',
      nombre: 'Amoxicilina 250 mg',
      presentacion: 'Caja x 20 tabletas',
      categoria: 'MEDICAMENTO',
      unidad: 'TABLETA',
      requiereReceta: true,
      facturableEnAtencion: true,
      manejaLote: true,
      precioBase: '1200.00',
      categoriaImpuesto: 'EXCLUIDO',
      proveedorPreferidoId: 'prov-1',
    });
    expect(await screen.findByText('Amoxicilina 250 mg')).toBeInTheDocument();
  });

  it('al elegir insumo el lote se puede decidir y la receta deja de marcarse por defecto', async () => {
    instalarFetch({ ...base, 'GET /admin/productos': pagina([]) });
    abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo producto' }));
    const dialogo = screen.getByRole('dialog');
    await userEvent.selectOptions(within(dialogo).getByLabelText(/^Categoría\s+\*/), 'INSUMO');
    expect(within(dialogo).getByLabelText('Requiere receta')).not.toBeChecked();
    expect(within(dialogo).getByLabelText('Maneja lote')).toBeEnabled();
  });

  it('código repetido y precio inválido del servidor: muestran su mensaje y marcan el campo sin cerrar la ventana', async () => {
    let respuesta = error(
      409,
      'CODIGO_PRODUCTO_DUPLICADO',
      'Ya existe un producto con ese código.',
    );
    instalarFetch({
      ...base,
      'GET /admin/productos': pagina([]),
      'POST /admin/productos': () => respuesta,
    });
    abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo producto' }));
    const dialogo = screen.getByRole('dialog');
    await userEvent.type(within(dialogo).getByLabelText(/^Código/), 'AMX-250');
    await userEvent.type(within(dialogo).getByLabelText(/^Nombre/), 'X');
    await userEvent.type(within(dialogo).getByLabelText(/^Presentación/), 'Y');
    await userEvent.type(within(dialogo).getByLabelText(/^Precio base/), '10');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar producto' }));
    expect(
      await within(dialogo).findByText('Ya existe un producto con ese código.'),
    ).toBeInTheDocument();
    expect(within(dialogo).getByText('Ya existe un producto con este código.')).toBeInTheDocument();

    respuesta = error(
      400,
      'PRECIO_INVALIDO',
      'El precio debe ser un decimal >= 0 con máximo 2 decimales.',
    );
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar producto' }));
    expect(await within(dialogo).findByText('El precio no es válido.')).toBeInTheDocument();
  });

  it('Editar: el código queda bloqueado y envía todos los datos con la versión leída', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /admin/productos': pagina([amoxicilina]),
      'PUT /admin/productos/pr-1': {
        status: 200,
        body: { ...amoxicilina, precioBase: '1300.00', version: 3 },
      },
    });
    abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Editar Amoxicilina 250 mg' }));
    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByLabelText(/^Código/)).toBeDisabled();
    const precio = within(dialogo).getByLabelText(/^Precio base/);
    expect(precio).toHaveValue('1200.00');
    await userEvent.clear(precio);
    await userEvent.type(precio, '1300');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar producto' }));
    expect(await screen.findByText('Producto actualizado.')).toBeInTheDocument();
    const put = llamadas.find((l) => l.method === 'PUT')!;
    expect(put.body).toMatchObject({
      precioBase: '1300.00',
      version: 2,
      categoria: 'MEDICAMENTO',
      unidad: 'TABLETA',
      manejaLote: true,
    });
    expect(put.body).not.toHaveProperty('codigo');
  });

  it('CAMBIO_NO_PERMITIDO: muestra el mensaje del servidor y marca la unidad', async () => {
    instalarFetch({
      ...base,
      'GET /admin/productos': pagina([gasas]),
      'PUT /admin/productos/pr-2': error(
        409,
        'CAMBIO_NO_PERMITIDO',
        'No se puede cambiar el manejo de lote ni la unidad de un producto con movimientos.',
      ),
    });
    abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Editar Gasas estériles' }));
    const dialogo = screen.getByRole('dialog');
    await userEvent.selectOptions(within(dialogo).getByLabelText(/^Unidad/), 'CAJA');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar producto' }));
    expect(
      await within(dialogo).findByText(/No se puede cambiar el manejo de lote ni la unidad/),
    ).toBeInTheDocument();
    expect(
      within(dialogo).getByText('Con movimientos no se cambia la unidad ni el manejo de lote.'),
    ).toBeInTheDocument();
  });

  it('VERSION_EN_CONFLICTO al editar: cierra la ventana, avisa con el mensaje del servidor y vuelve a cargar', async () => {
    let cargas = 0;
    instalarFetch({
      ...base,
      'GET /admin/productos': () => {
        cargas += 1;
        return pagina([amoxicilina]);
      },
      'PUT /admin/productos/pr-1': error(
        409,
        'VERSION_EN_CONFLICTO',
        'Otra persona modificó el recurso; recárguelo y vuelva a intentar.',
      ),
    });
    abrir();
    await userEvent.click(await screen.findByRole('button', { name: 'Editar Amoxicilina 250 mg' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar producto' }),
    );
    expect(
      await screen.findByText('Otra persona modificó el recurso; recárguelo y vuelva a intentar.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(cargas).toBe(2);
  });

  it('Archivar: pide confirmación, envía la versión leída y avisa', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /admin/productos': pagina([amoxicilina]),
      'PATCH /admin/productos/pr-1/archivar': {
        status: 200,
        body: { ...amoxicilina, estado: 'ARCHIVADO', version: 3 },
      },
    });
    abrir();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Archivar Amoxicilina 250 mg' }),
    );
    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByText(/no se borra nada/)).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'PATCH')).toBe(false);
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Archivar producto' }));
    expect(await screen.findByText('Producto «Amoxicilina 250 mg» archivado.')).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'PATCH')!.body).toEqual({ version: 2 });
  });

  it('Historial: muestra cada cambio con precios con formato, el alta y el impuesto', async () => {
    instalarFetch({
      ...base,
      'GET /admin/productos': pagina([amoxicilina]),
      'GET /admin/productos/pr-1/historial-precios': {
        status: 200,
        body: {
          items: [
            {
              cambioId: 'h2',
              precioAnterior: '1200.00',
              precioNuevo: '1300.00',
              categoriaImpuestoAnterior: 'EXCLUIDO',
              categoriaImpuestoNueva: 'GENERAL',
              cambiadoPor: 'u',
              cambiadoEn: '2026-12-05T09:00:00-05:00',
            },
            {
              cambioId: 'h1',
              precioAnterior: null,
              precioNuevo: '1200.00',
              categoriaImpuestoAnterior: null,
              categoriaImpuestoNueva: 'EXCLUIDO',
              cambiadoPor: 'u',
              cambiadoEn: '2026-12-04T10:30:00-05:00',
            },
          ],
        },
      },
    });
    abrir();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Historial de precios de Amoxicilina 250 mg' }),
    );
    const tabla = await screen.findByRole('table', { name: 'Historial de precios' });
    const filas = within(tabla).getAllByRole('row');
    expect(within(filas[1]).getByText('$ 1.300,00')).toBeInTheDocument();
    expect(within(filas[1]).getByText('$ 1.200,00')).toBeInTheDocument();
    expect(within(filas[1]).getByText('05 dic 2026 · 09:00')).toBeInTheDocument();
    expect(within(filas[2]).getByText('Alta')).toBeInTheDocument();
  });

  it('Stock mínimo: ofrece solo las sedes del usuario, parte de lo definido, valida y envía texto decimal', async () => {
    const llamadas = instalarFetch({
      ...base,
      'GET /api/sedes': {
        status: 200,
        body: {
          items: [
            {
              sedeId: SEDE_1,
              nombre: 'Sede Centro',
              ciudad: 'c',
              direccion: 'd',
              telefono: null,
              activa: true,
            },
            {
              sedeId: SEDE_2,
              nombre: 'Sede Rodadero',
              ciudad: 'c',
              direccion: 'd',
              telefono: null,
              activa: true,
            },
            {
              sedeId: 's-ajena',
              nombre: 'Sede Ajena',
              ciudad: 'c',
              direccion: 'd',
              telefono: null,
              activa: true,
            },
          ],
        },
      },
      'GET /admin/productos': pagina([amoxicilina]),
      'PUT /admin/productos/pr-1/stock-minimo': {
        status: 200,
        body: { ...amoxicilina, version: 3 },
      },
    });
    abrir();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Stock mínimo de Amoxicilina 250 mg' }),
    );
    const dialogo = screen.getByRole('dialog');
    const centro = await within(dialogo).findByLabelText('Mínimo en Sede Centro');
    expect(centro).toHaveValue('50.00');
    expect(within(dialogo).queryByLabelText('Mínimo en Sede Ajena')).toBeNull();
    const rodadero = within(dialogo).getByLabelText('Mínimo en Sede Rodadero');
    await userEvent.type(rodadero, '1.234');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar stock mínimo' }));
    expect(
      await within(dialogo).findByText('De 0 en adelante, con punto y máximo 2 decimales.'),
    ).toBeInTheDocument();
    expect(llamadas.some((l) => l.method === 'PUT')).toBe(false);
    await userEvent.clear(rodadero);
    await userEvent.type(rodadero, '20.5');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar stock mínimo' }));
    expect(
      await screen.findByText('Stock mínimo de «Amoxicilina 250 mg» actualizado.'),
    ).toBeInTheDocument();
    expect(llamadas.find((l) => l.method === 'PUT')!.body).toEqual({
      items: [
        { sedeId: SEDE_1, stockMinimo: '50.00' },
        { sedeId: SEDE_2, stockMinimo: '20.50' },
      ],
      version: 2,
    });
  });

  it('Stock mínimo: SEDE_NO_PERMITIDA del servidor se muestra en la ventana', async () => {
    instalarFetch({
      ...base,
      'GET /admin/productos': pagina([gasas]),
      'PUT /admin/productos/pr-2/stock-minimo': error(
        403,
        'SEDE_NO_PERMITIDA',
        'No tiene acceso a la sede seleccionada.',
      ),
    });
    abrir();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Stock mínimo de Gasas estériles' }),
    );
    const dialogo = screen.getByRole('dialog');
    await userEvent.type(await within(dialogo).findByLabelText('Mínimo en Sede Centro'), '5');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar stock mínimo' }));
    expect(
      await within(dialogo).findByText('No tiene acceso a la sede seleccionada.'),
    ).toBeInTheDocument();
  });

  it('un cajero no ve la pantalla: «Sin permiso»', async () => {
    instalarFetch({ ...base });
    renderizarApp('/configuracion/productos', sesionDePrueba({ roles: ['CAJERO'] }));
    expect(await screen.findByText('Sin permiso')).toBeInTheDocument();
  });
});

describe('reglas del formulario', () => {
  it('validarProducto marca código, nombre, presentación y precio; el código no se valida al editar', () => {
    const vacio = borradorDe(null);
    expect(Object.keys(validarProducto(vacio, true)).sort()).toEqual([
      'codigo',
      'nombre',
      'precioBase',
      'presentacion',
    ]);
    expect(Object.keys(validarProducto(borradorDe(amoxicilina), false))).toEqual([]);
    expect(
      validarProducto(
        { ...vacio, codigo: 'A B', nombre: 'n', presentacion: 'p', precioBase: '1' },
        true,
      ).codigo,
    ).toMatch(/letras, números/);
    expect(
      validarProducto(
        { ...vacio, codigo: 'X', nombre: 'n', presentacion: 'p', precioBase: '1.999' },
        true,
      ).precioBase,
    ).toBeDefined();
  });

  it('cuerpoDe fuerza el lote en medicamento y vacuna, completa el precio y manda null sin proveedor', () => {
    const c = cuerpoDe({
      ...borradorDe(null),
      manejaLote: false,
      precioBase: '5',
      proveedorPreferidoId: '',
    });
    expect(c).toMatchObject({ manejaLote: true, precioBase: '5.00', proveedorPreferidoId: null });
    expect(cuerpoDe({ ...borradorDe(gasas), manejaLote: false }).manejaLote).toBe(false);
  });
});
