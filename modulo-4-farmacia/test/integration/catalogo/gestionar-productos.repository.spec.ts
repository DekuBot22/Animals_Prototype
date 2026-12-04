// Feature M4-002
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// caso de uso de productos con su acceso a datos Prisma. Comprueba lo que el doble en memoria no
// puede: el índice único (clinica_id, codigo), los CHECK y las claves foráneas de la migración, el
// control de versión en una sola sentencia, la transacción (producto + historial), el precio como
// NUMERIC(12,2) exacto y el aislamiento entre clínicas. Se omite sin TEST_DATABASE_URL.
//
// `admin` siembra y comprueba sin restricciones; `app` es el cliente de los adaptadores y lleva el
// verificador de aislamiento por `clinicaId`.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { GestionarProductosService } from '../../../src/application/services/catalogo/gestionar-productos.service';
import { CodigoProductoDuplicadoError } from '../../../src/domain/errors/codigo-producto-duplicado.error';
import { VersionEnConflictoError } from '../../../src/domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaMovimientosProductoAdapter } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-movimientos-producto.adapter';
import { PrismaProductoPrecioHistorialRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto-precio-historial.repository';
import { PrismaProductoSedeRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto-sede.repository';
import { PrismaProductoRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto.repository';
import { PrismaProveedorRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-proveedor.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { GeneradorIdCrypto } from '../../../src/infrastructure/adapters/out/sistema/generador-id-crypto';
import { RelojSistema } from '../../../src/infrastructure/adapters/out/sistema/reloj-sistema';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const ADMIN_ID = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';
const SEDE = 'a1111111-1111-4111-8111-111111111111';

describeConBaseDeDatos('PostgreSQL: productos (M4-002)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: GestionarProductosService;

  const actorDe = (clinicaId: string, sedes = [SEDE]): UsuarioAutenticado => ({
    usuarioId: ADMIN_ID,
    clinicaId,
    nombre: 'Ana',
    roles: ['ADMIN_CLINICA'],
    sedes,
    zonaHoraria: 'America/Bogota',
  });
  const comando = (cambios: Record<string, unknown> = {}) => ({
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
  const edicion = (version: number, cambios: Record<string, unknown> = {}) => {
    const { codigo: _codigo, ...resto } = comando();
    return { ...resto, version, ...cambios };
  };

  beforeAll(async () => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);
    servicio = new GestionarProductosService(
      new PrismaProductoRepository(app),
      new PrismaProductoSedeRepository(app),
      new PrismaProductoPrecioHistorialRepository(app),
      new PrismaMovimientosProductoAdapter(app),
      new PrismaProveedorRepository(app),
      new GeneradorIdCrypto(),
      new RelojSistema(),
      new TransaccionPrisma(app as never),
    );
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  it('crea con auditoría, precio exacto y el alta como primera fila del historial, en una transacción', async () => {
    const clinica = randomUUID();
    const { productoId } = await servicio.crear(actorDe(clinica), comando({ precioBase: '0.10' }));
    const fila = await admin.producto.findUniqueOrThrow({ where: { id: productoId } });
    expect(fila).toMatchObject({
      clinicaId: clinica,
      codigo: 'AMX-250',
      estado: 'ACTIVO',
      version: 1,
      creadoPor: ADMIN_ID,
      manejaLote: true,
      requiereReceta: true,
    });
    expect(fila.precioBase.toFixed(2)).toBe('0.10');
    const h = await admin.productoPrecioHistorial.findMany({ where: { productoId } });
    expect(h).toHaveLength(1);
    expect(h[0].precioAnterior).toBeNull();
  });

  it('el índice único (clínica, código) rechaza el repetido, también en una carrera; otra clínica puede repetirlo', async () => {
    const clinica = randomUUID();
    await servicio.crear(actorDe(clinica), comando());
    await expect(servicio.crear(actorDe(clinica), comando())).rejects.toBeInstanceOf(
      CodigoProductoDuplicadoError,
    );
    await servicio.crear(actorDe(randomUUID()), comando());
    const misma = randomUUID();
    const carrera = await Promise.allSettled([
      servicio.crear(actorDe(misma), comando()),
      servicio.crear(actorDe(misma), comando()),
    ]);
    expect(carrera.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      carrera.filter(
        (r) => r.status === 'rejected' && r.reason instanceof CodigoProductoDuplicadoError,
      ),
    ).toHaveLength(1);
    expect(await admin.producto.count({ where: { clinicaId: misma } })).toBe(1);
    expect(await admin.productoPrecioHistorial.count({ where: { clinicaId: misma } })).toBe(1); // la transacción deshizo la del perdedor
  });

  it('un cambio de precio guarda el producto y la fila de historial juntos; la versión sube en uno', async () => {
    const clinica = randomUUID();
    const { productoId } = await servicio.crear(actorDe(clinica), comando());
    const r = await servicio.editar(
      actorDe(clinica),
      productoId,
      edicion(1, { precioBase: '1300' }),
    );
    expect(r).toMatchObject({ precioBase: '1300.00', version: 2 });
    const h = await admin.productoPrecioHistorial.findMany({
      where: { productoId },
      orderBy: { cambiadoEn: 'asc' },
    });
    expect(h.map((x) => x.precioNuevo.toFixed(2))).toEqual(['1200.00', '1300.00']);
    expect(h[1].precioAnterior?.toFixed(2)).toBe('1200.00');
  });

  it('control de versión: dos ediciones con la misma versión, una gana y la otra recibe VERSION_EN_CONFLICTO sin dejar historial', async () => {
    const clinica = randomUUID();
    const { productoId } = await servicio.crear(actorDe(clinica), comando());
    const resultados = await Promise.allSettled([
      servicio.editar(actorDe(clinica), productoId, edicion(1, { precioBase: '1300' })),
      servicio.editar(actorDe(clinica), productoId, edicion(1, { precioBase: '1400' })),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      (resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason,
    ).toBeInstanceOf(VersionEnConflictoError);
    expect(await admin.productoPrecioHistorial.count({ where: { productoId } })).toBe(2);
    expect((await admin.producto.findUniqueOrThrow({ where: { id: productoId } })).version).toBe(2);
  });

  it('archivar no borra: la fila y su historial siguen, y el código sigue ocupado', async () => {
    const clinica = randomUUID();
    const { productoId } = await servicio.crear(actorDe(clinica), comando());
    await servicio.archivar(actorDe(clinica), productoId, { version: 1 });
    expect((await admin.producto.findUniqueOrThrow({ where: { id: productoId } })).estado).toBe(
      'ARCHIVADO',
    );
    expect(await admin.productoPrecioHistorial.count({ where: { productoId } })).toBe(1);
    await expect(servicio.crear(actorDe(clinica), comando())).rejects.toBeInstanceOf(
      CodigoProductoDuplicadoError,
    );
    await expect(servicio.editar(actorDe(clinica), productoId, edicion(2))).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
  });

  it('stock mínimo: define, actualiza sin duplicar la fila y sube la versión del producto', async () => {
    const clinica = randomUUID();
    const { productoId } = await servicio.crear(actorDe(clinica), comando());
    await servicio.definirStockMinimo(actorDe(clinica), productoId, {
      items: [{ sedeId: SEDE, stockMinimo: '50' }],
      version: 1,
    });
    const r = await servicio.definirStockMinimo(actorDe(clinica), productoId, {
      items: [{ sedeId: SEDE, stockMinimo: '75.5' }],
      version: 2,
    });
    expect(r).toMatchObject({ version: 3, stockMinimo: [{ sedeId: SEDE, stockMinimo: '75.50' }] });
    expect(await admin.productoSede.count({ where: { productoId } })).toBe(1);
  });

  it('aislamiento entre clínicas: lista, búsqueda, historial y edición no cruzan; el verificador no salta', async () => {
    const a = randomUUID();
    const b = randomUUID();
    const { productoId } = await servicio.crear(actorDe(a), comando());
    expect((await servicio.listar(actorDe(b), {})).total).toBe(0);
    expect((await servicio.listar(actorDe(a), { q: 'amox' })).total).toBe(1);
    await expect(servicio.editar(actorDe(b), productoId, edicion(1))).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
    await expect(servicio.historialDePrecios(actorDe(b), productoId)).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
    expect((await admin.producto.findUniqueOrThrow({ where: { id: productoId } })).version).toBe(1);
  });

  it('los CHECK y las claves foráneas de la migración son la última defensa', async () => {
    const clinica = randomUUID();
    const fila = (cambios: Record<string, unknown>) =>
      admin.producto.create({
        data: {
          id: randomUUID(),
          clinicaId: clinica,
          codigo: `X${Math.floor(Math.random() * 1e9)}`,
          nombre: 'N',
          presentacion: 'P',
          categoria: 'INSUMO',
          unidad: 'UNIDAD',
          requiereReceta: false,
          facturableEnAtencion: true,
          manejaLote: false,
          precioBase: '1.00',
          categoriaImpuesto: 'GENERAL',
          creadoPor: ADMIN_ID,
          actualizadoPor: ADMIN_ID,
          ...cambios,
        } as never,
      });
    await expect(fila({ precioBase: '-1' })).rejects.toThrow();
    await expect(fila({ categoria: 'JUGUETE' })).rejects.toThrow();
    await expect(fila({ unidad: 'KILO' })).rejects.toThrow();
    await expect(fila({ categoriaImpuesto: 'X' })).rejects.toThrow();
    await expect(fila({ estado: 'BORRADO' })).rejects.toThrow();
    await expect(fila({ codigo: 'minuscula' })).rejects.toThrow();
    await expect(fila({ categoria: 'MEDICAMENTO', manejaLote: false })).rejects.toThrow(); // caso límite 1
    await expect(fila({ categoria: 'VACUNA', manejaLote: false })).rejects.toThrow();
    await expect(fila({ proveedorPreferidoId: randomUUID() })).rejects.toThrow(); // clave foránea
  });
});
