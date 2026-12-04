// Feature M4-002
// Caso de uso «Gestionar productos» con el acceso a datos en memoria y reloj fijo.
import { GestionarProductosService } from '../../../src/application/services/catalogo/gestionar-productos.service';
import { CambioNoPermitidoError } from '../../../src/domain/errors/cambio-no-permitido.error';
import { CodigoProductoDuplicadoError } from '../../../src/domain/errors/codigo-producto-duplicado.error';
import {
  ProhibidoError,
  SedeNoPermitidaError,
  VersionEnConflictoError,
} from '../../../src/domain/errors/error-dominio';
import { PrecioInvalidoError } from '../../../src/domain/errors/precio-invalido.error';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import { ProveedorNoEncontradoError } from '../../../src/domain/errors/proveedor-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { TransaccionMemoria } from '../../support/dobles';
import {
  AlmacenProductos,
  HistorialPreciosMemoria,
  MovimientosMemoria,
  ProductoSedeMemoria,
  ProductosMemoria,
} from '../../support/productos-memoria';
import { AlmacenProveedores, ProveedoresMemoria } from '../../support/proveedores-memoria';

const AHORA = new Date('2026-12-04T15:30:00.000Z');
const CLINICA_A = 'c0000000-0000-4000-8000-00000000000a';
const CLINICA_B = 'c0000000-0000-4000-8000-00000000000b';
const SEDE_A = 'a1111111-1111-4111-8111-111111111111';
const SEDE_B = 'b2222222-2222-4222-8222-222222222222';

const actor = (clinicaId: string | null = CLINICA_A, sedes = [SEDE_A]): UsuarioAutenticado => ({
  usuarioId: 'u0000000-0000-4000-8000-000000000001',
  clinicaId,
  nombre: 'Ana',
  roles: ['ADMIN_CLINICA'],
  sedes,
  zonaHoraria: 'America/Bogota',
});

const amoxicilina = (cambios: Record<string, unknown> = {}) => ({
  codigo: 'AMX-250',
  nombre: 'Amoxicilina 250 mg',
  presentacion: 'Caja x 20 tabletas',
  categoria: 'MEDICAMENTO',
  unidad: 'TABLETA',
  facturableEnAtencion: true,
  precioBase: '1200',
  categoriaImpuesto: 'EXCLUIDO',
  ...cambios,
});
const ediciones = (version: number, cambios: Record<string, unknown> = {}) => {
  const { codigo: _codigo, ...resto } = amoxicilina();
  return { ...resto, version, ...cambios };
};

function crearServicio() {
  const almacen = new AlmacenProductos();
  const proveedores = new AlmacenProveedores();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(almacen);
  let n = 0;
  const servicio = new GestionarProductosService(
    new ProductosMemoria(almacen),
    new ProductoSedeMemoria(almacen),
    new HistorialPreciosMemoria(almacen),
    new MovimientosMemoria(almacen),
    new ProveedoresMemoria(proveedores),
    { nuevoId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` },
    { ahora: () => AHORA },
    transaccion,
  );
  return { almacen, proveedores, servicio };
}

describe('GestionarProductosService', () => {
  it('Medicamento: crea activo con auditoría, receta y lote, y deja el alta como primera fila del historial', async () => {
    const { servicio, almacen } = crearServicio();
    const r = await servicio.crear(actor(), amoxicilina());
    expect(r.version).toBe(1);
    expect(almacen.productos.get(r.productoId)).toMatchObject({
      clinicaId: CLINICA_A,
      estado: 'ACTIVO',
      requiereReceta: true,
      manejaLote: true,
    });
    expect(almacen.auditoria.get(r.productoId)).toEqual({
      creadoPor: actor().usuarioId,
      actualizadoPor: actor().usuarioId,
    });
    expect(almacen.historial).toEqual([
      expect.objectContaining({
        precioAnterior: null,
        precioNuevo: '1200.00',
        categoriaAnterior: null,
        categoriaNueva: 'EXCLUIDO',
      }),
    ]);
  });

  it('sin clínica en el token (superadministrador) es PROHIBIDO', async () => {
    await expect(crearServicio().servicio.crear(actor(null), amoxicilina())).rejects.toBeInstanceOf(
      ProhibidoError,
    );
  });

  it('Código repetido: rechaza con CODIGO_PRODUCTO_DUPLICADO y no deja historial del segundo; otra clínica sí puede', async () => {
    const { servicio, almacen } = crearServicio();
    await servicio.crear(actor(), amoxicilina());
    await expect(
      servicio.crear(actor(), amoxicilina({ codigo: 'amx-250' })),
    ).rejects.toBeInstanceOf(CodigoProductoDuplicadoError);
    expect(almacen.historial).toHaveLength(1);
    await expect(servicio.crear(actor(CLINICA_B), amoxicilina())).resolves.toBeDefined();
  });

  it('una carrera por el código (el índice único salta) se deshace entera: no queda producto ni historial', async () => {
    const { servicio, almacen } = crearServicio();
    almacen.carrerasPendientes = 1;
    await expect(servicio.crear(actor(), amoxicilina())).rejects.toBeInstanceOf(
      CodigoProductoDuplicadoError,
    );
    expect(almacen.productos.size).toBe(0);
    expect(almacen.historial).toHaveLength(0);
  });

  it('precio con 3 decimales es PRECIO_INVALIDO y no guarda nada', async () => {
    const { servicio, almacen } = crearServicio();
    await expect(
      servicio.crear(actor(), amoxicilina({ precioBase: '1200.555' })),
    ).rejects.toBeInstanceOf(PrecioInvalidoError);
    expect(almacen.productos.size).toBe(0);
  });

  it('proveedor preferido que no existe en la clínica es PROVEEDOR_NO_ENCONTRADO', async () => {
    const { servicio } = crearServicio();
    await expect(
      servicio.crear(
        actor(),
        amoxicilina({ proveedorPreferidoId: '99999999-9999-4999-8999-999999999999' }),
      ),
    ).rejects.toBeInstanceOf(ProveedorNoEncontradoError);
  });

  it('Cambio de precio: queda en el historial con el precio y el impuesto anteriores; la versión sube', async () => {
    const { servicio, almacen } = crearServicio();
    const { productoId } = await servicio.crear(actor(), amoxicilina());
    const editado = await servicio.editar(
      actor(),
      productoId,
      ediciones(1, { precioBase: '1300', categoriaImpuesto: 'GENERAL' }),
    );
    expect(editado).toMatchObject({
      precioBase: '1300.00',
      categoriaImpuesto: 'GENERAL',
      version: 2,
    });
    const { items } = await servicio.historialDePrecios(actor(), productoId);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      precioAnterior: '1200.00',
      precioNuevo: '1300.00',
      categoriaImpuestoAnterior: 'EXCLUIDO',
      categoriaImpuestoNueva: 'GENERAL',
    });
    expect(items[1]).toMatchObject({ precioAnterior: null, precioNuevo: '1200.00' });
    // FR-005: la fila anterior no se tocó.
    expect(almacen.historial[0]).toMatchObject({ precioNuevo: '1200.00' });
  });

  it('editar sin cambiar precio ni impuesto no agrega fila al historial', async () => {
    const { servicio, almacen } = crearServicio();
    const { productoId } = await servicio.crear(actor(), amoxicilina());
    await servicio.editar(
      actor(),
      productoId,
      ediciones(1, { nombre: 'Amoxicilina 250 mg genérica' }),
    );
    expect(almacen.historial).toHaveLength(1);
  });

  it('SC-001: si guardar pierde la carrera de versión no queda fila de historial', async () => {
    const { servicio, almacen } = crearServicio();
    const { productoId } = await servicio.crear(actor(), amoxicilina());
    almacen.conflictosPendientes = 1;
    await expect(
      servicio.editar(actor(), productoId, ediciones(1, { precioBase: '1500' })),
    ).rejects.toBeInstanceOf(VersionEnConflictoError);
    expect(almacen.historial).toHaveLength(1);
    expect(almacen.productos.get(productoId)?.precioBase.texto).toBe('1200.00');
  });

  it('versión vieja es VERSION_EN_CONFLICTO; producto de otra clínica o inexistente, PRODUCTO_NO_ENCONTRADO', async () => {
    const { servicio } = crearServicio();
    const { productoId } = await servicio.crear(actor(), amoxicilina());
    await servicio.editar(actor(), productoId, ediciones(1));
    await expect(servicio.editar(actor(), productoId, ediciones(1))).rejects.toBeInstanceOf(
      VersionEnConflictoError,
    );
    await expect(
      servicio.editar(actor(CLINICA_B), productoId, ediciones(2)),
    ).rejects.toBeInstanceOf(ProductoNoEncontradoError);
  });

  it('caso límite 2: con movimientos no se cambia el lote ni la unidad, pero sí lo demás', async () => {
    const { servicio, almacen } = crearServicio();
    const { productoId } = await servicio.crear(
      actor(),
      amoxicilina({ categoria: 'INSUMO', unidad: 'UNIDAD', manejaLote: false }),
    );
    almacen.conMovimientos.add(productoId);
    const base = ediciones(1, { categoria: 'INSUMO', unidad: 'UNIDAD', manejaLote: false });
    await expect(
      servicio.editar(actor(), productoId, { ...base, manejaLote: true }),
    ).rejects.toBeInstanceOf(CambioNoPermitidoError);
    await expect(
      servicio.editar(actor(), productoId, { ...base, unidad: 'CAJA' }),
    ).rejects.toBeInstanceOf(CambioNoPermitidoError);
    await expect(
      servicio.editar(actor(), productoId, { ...base, precioBase: '5' }),
    ).resolves.toMatchObject({ precioBase: '5.00' });
  });

  it('sin movimientos sí se cambian el lote y la unidad', async () => {
    const { servicio } = crearServicio();
    const { productoId } = await servicio.crear(
      actor(),
      amoxicilina({ categoria: 'INSUMO', unidad: 'UNIDAD', manejaLote: false }),
    );
    const r = await servicio.editar(
      actor(),
      productoId,
      ediciones(1, { categoria: 'INSUMO', unidad: 'CAJA', manejaLote: true }),
    );
    expect(r).toMatchObject({ unidad: 'CAJA', manejaLote: true });
  });

  it('Archivar: el producto deja de ofrecerse (404 al editar o ver historial), no se borra y el código sigue ocupado', async () => {
    const { servicio, almacen } = crearServicio();
    const { productoId } = await servicio.crear(actor(), amoxicilina());
    const r = await servicio.archivar(actor(), productoId, { version: 1 });
    expect(r).toMatchObject({ estado: 'ARCHIVADO', version: 2 });
    expect(almacen.productos.has(productoId)).toBe(true);
    expect(almacen.historial).toHaveLength(1);
    await expect(servicio.editar(actor(), productoId, ediciones(2))).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
    await expect(servicio.archivar(actor(), productoId, { version: 2 })).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
    await expect(servicio.historialDePrecios(actor(), productoId)).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
    await expect(servicio.crear(actor(), amoxicilina())).rejects.toBeInstanceOf(
      CodigoProductoDuplicadoError,
    );
  });

  it('la lista oculta los archivados salvo que se pidan, filtra por texto y categoría y trae los mínimos', async () => {
    const { servicio } = crearServicio();
    const a = await servicio.crear(actor(), amoxicilina());
    await servicio.crear(
      actor(),
      amoxicilina({
        codigo: 'GAS-1',
        nombre: 'Gasas estériles',
        categoria: 'INSUMO',
        unidad: 'UNIDAD',
        facturableEnAtencion: false,
      }),
    );
    await servicio.definirStockMinimo(actor(), a.productoId, {
      items: [{ sedeId: SEDE_A, stockMinimo: '50' }],
      version: 1,
    });
    await servicio.archivar(
      actor(),
      (await servicio.listar(actor(), { q: 'gasas' })).items[0].productoId,
      { version: 1 },
    );
    const activos = await servicio.listar(actor(), {});
    expect(activos.items.map((p) => p.codigo)).toEqual(['AMX-250']);
    expect(activos.items[0].stockMinimo).toEqual([{ sedeId: SEDE_A, stockMinimo: '50.00' }]);
    expect((await servicio.listar(actor(), { incluirArchivados: true })).total).toBe(2);
    expect((await servicio.listar(actor(), { q: 'AMX', categoria: 'MEDICAMENTO' })).total).toBe(1);
    expect((await servicio.listar(actor(), { categoria: 'VACUNA' })).total).toBe(0);
    await expect(servicio.listar(actor(), { categoria: 'JUGUETE' })).rejects.toThrow();
    expect((await servicio.listar(actor(CLINICA_B), {})).total).toBe(0);
  });

  it('Mínimo: define el mínimo de la sede del usuario, sube la versión del producto y lo actualiza al repetir', async () => {
    const { servicio } = crearServicio();
    const { productoId } = await servicio.crear(actor(), amoxicilina());
    const uno = await servicio.definirStockMinimo(actor(), productoId, {
      items: [{ sedeId: SEDE_A, stockMinimo: '50' }],
      version: 1,
    });
    expect(uno).toMatchObject({
      version: 2,
      stockMinimo: [{ sedeId: SEDE_A, stockMinimo: '50.00' }],
    });
    const dos = await servicio.definirStockMinimo(actor(), productoId, {
      items: [{ sedeId: SEDE_A, stockMinimo: '75.5' }],
      version: 2,
    });
    expect(dos.stockMinimo).toEqual([{ sedeId: SEDE_A, stockMinimo: '75.50' }]);
  });

  it('Otra sede: una sede que no está en el token es SEDE_NO_PERMITIDA y no guarda ninguna de la lista', async () => {
    const { servicio, almacen } = crearServicio();
    const { productoId } = await servicio.crear(actor(), amoxicilina());
    await expect(
      servicio.definirStockMinimo(actor(), productoId, {
        items: [
          { sedeId: SEDE_A, stockMinimo: '10' },
          { sedeId: SEDE_B, stockMinimo: '10' },
        ],
        version: 1,
      }),
    ).rejects.toBeInstanceOf(SedeNoPermitidaError);
    expect(almacen.minimos.size).toBe(0);
    expect(almacen.productos.get(productoId)?.version).toBe(1);
  });

  it('stock mínimo con versión vieja es VERSION_EN_CONFLICTO y un fallo al guardar deshace los mínimos', async () => {
    const { servicio, almacen } = crearServicio();
    const { productoId } = await servicio.crear(actor(), amoxicilina());
    await expect(
      servicio.definirStockMinimo(actor(), productoId, {
        items: [{ sedeId: SEDE_A, stockMinimo: '1' }],
        version: 7,
      }),
    ).rejects.toBeInstanceOf(VersionEnConflictoError);
    almacen.conflictosPendientes = 1;
    await expect(
      servicio.definirStockMinimo(actor(), productoId, {
        items: [{ sedeId: SEDE_A, stockMinimo: '1' }],
        version: 1,
      }),
    ).rejects.toBeInstanceOf(VersionEnConflictoError);
    expect(almacen.minimos.size).toBe(0);
  });
});
