// Feature M4-003
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// caso de uso de entradas con su acceso a datos Prisma. Comprueba lo que el doble en memoria no puede:
// el incremento atómico del lote con entradas simultáneas (NFR-001), la creación de lote sin romper la
// transacción en una carrera, los CHECK, el índice único y el kardex de solo inserción de la
// migración, la transacción (todo o nada) y el aislamiento entre clínicas con el verificador de
// `clinicaId`. Se omite sin TEST_DATABASE_URL.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { RegistrarEntradaDeMercanciaService } from '../../../src/application/services/inventario/registrar-entrada-de-mercancia.service';
import { LoteConOtroVencimientoError } from '../../../src/domain/errors/lote-con-otro-vencimiento.error';
import { LoteNoValidoError } from '../../../src/domain/errors/lote-no-valido.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaProductoRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto.repository';
import { PrismaProveedorRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-proveedor.repository';
import { PrismaEntradaItemRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-entrada-item.repository';
import { PrismaEntradaMercanciaRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-entrada-mercancia.repository';
import { PrismaLoteRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-lote.repository';
import { PrismaMovimientoInventarioRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-movimiento-inventario.repository';
import { PrismaMovimientosProductoAdapter } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-movimientos-producto.adapter';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { GeneradorIdCrypto } from '../../../src/infrastructure/adapters/out/sistema/generador-id-crypto';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const USUARIO = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const AHORA = new Date('2026-12-04T15:30:00.000Z');

describeConBaseDeDatos('PostgreSQL: entradas de mercancía (M4-003)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: RegistrarEntradaDeMercanciaService;
  let movimientos: PrismaMovimientoInventarioRepository;

  const actorDe = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: USUARIO,
    clinicaId,
    nombre: 'Ana',
    roles: ['AUX_FARMACIA'],
    sedes: [SEDE],
    zonaHoraria: 'America/Bogota',
  });

  /** Siembra con el cliente sin restricciones un proveedor y dos productos (con y sin lote). */
  async function sembrar() {
    const clinicaId = randomUUID();
    const proveedorId = randomUUID();
    const amoxicilina = randomUUID();
    const gasas = randomUUID();
    await admin.proveedor.create({
      data: {
        id: proveedorId,
        clinicaId,
        nit: '900123456',
        digitoVerificacion: '8',
        razonSocial: 'Caribe',
        creadoPor: USUARIO,
        actualizadoPor: USUARIO,
      },
    });
    const producto = (id: string, codigo: string, categoria: string, manejaLote: boolean) =>
      admin.producto.create({
        data: {
          id,
          clinicaId,
          codigo,
          nombre: codigo,
          presentacion: 'Caja',
          categoria,
          unidad: 'UNIDAD',
          requiereReceta: false,
          facturableEnAtencion: true,
          manejaLote,
          precioBase: '1000',
          categoriaImpuesto: 'EXCLUIDO',
          creadoPor: USUARIO,
          actualizadoPor: USUARIO,
        },
      });
    await producto(amoxicilina, 'AMX-250', 'MEDICAMENTO', true);
    await producto(gasas, 'GAS-01', 'INSUMO', false);
    return { clinicaId, proveedorId, amoxicilina, gasas };
  }
  const item = (productoId: string, cambios: Record<string, unknown> = {}) => ({
    productoId,
    codigoLote: 'AMX0925',
    fechaVencimiento: '2027-09-30',
    cantidad: '5',
    costoUnitario: '850.50',
    ...cambios,
  });
  const entrada = (s: { proveedorId: string }, items: unknown[]) => ({
    proveedorId: s.proveedorId,
    documentoProveedor: 'FV-1',
    items,
  });

  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);
    movimientos = new PrismaMovimientoInventarioRepository(app);
    servicio = new RegistrarEntradaDeMercanciaService(
      new PrismaProveedorRepository(app),
      new PrismaProductoRepository(app),
      new PrismaLoteRepository(app),
      movimientos,
      new PrismaEntradaMercanciaRepository(app),
      new PrismaEntradaItemRepository(app),
      new GeneradorIdCrypto(),
      { ahora: () => AHORA },
      new TransaccionPrisma(app as never),
    );
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  it('una entrada guarda lote, ítem, movimiento y entrada juntos, con importes y saldo exactos', async () => {
    const s = await sembrar();
    const r = await servicio.registrar(
      actorDe(s.clinicaId),
      SEDE,
      entrada(s, [item(s.amoxicilina, { cantidad: '100' })]),
    );
    expect(r.lotes[0].cantidadDisponible).toBe('100.00');
    const lote = await admin.lote.findUniqueOrThrow({ where: { id: r.lotes[0].loteId } });
    expect(lote.fechaVencimiento?.toISOString().slice(0, 10)).toBe('2027-09-30');
    const m = await admin.movimientoInventario.findMany({ where: { clinicaId: s.clinicaId } });
    expect(m).toHaveLength(1);
    expect(m[0].saldoLote.toFixed(2)).toBe('100.00');
    expect(m[0].costoUnitario?.toFixed(2)).toBe('850.50');
    expect(await admin.entradaItem.count({ where: { entradaId: r.entradaId } })).toBe(1);
  });

  it('NFR-001: entradas simultáneas al mismo lote no pierden cantidades (incremento en la base) y los saldos del kardex son distintos', async () => {
    const s = await sembrar();
    const resultados = await Promise.all(
      Array.from({ length: 12 }, () =>
        servicio.registrar(actorDe(s.clinicaId), SEDE, entrada(s, [item(s.amoxicilina)])),
      ),
    );
    const lote = await admin.lote.findFirstOrThrow({ where: { clinicaId: s.clinicaId } });
    expect(lote.cantidadDisponible.toFixed(2)).toBe('60.00');
    expect(await admin.lote.count({ where: { clinicaId: s.clinicaId } })).toBe(1);
    const saldos = (
      await admin.movimientoInventario.findMany({ where: { clinicaId: s.clinicaId } })
    ).map((x) => x.saldoLote.toFixed(2));
    expect(new Set(saldos).size).toBe(12);
    expect(resultados).toHaveLength(12);
  });

  it('todo o nada: un ítem rechazado deshace la entrada, el lote y los movimientos anteriores', async () => {
    const s = await sembrar();
    await servicio.registrar(actorDe(s.clinicaId), SEDE, entrada(s, [item(s.amoxicilina)]));
    await expect(
      servicio.registrar(
        actorDe(s.clinicaId),
        SEDE,
        entrada(s, [
          item(s.gasas, { codigoLote: undefined, fechaVencimiento: undefined }),
          item(s.amoxicilina, { fechaVencimiento: '2027-10-31' }),
        ]),
      ),
    ).rejects.toBeInstanceOf(LoteConOtroVencimientoError);
    expect(await admin.entradaMercancia.count({ where: { clinicaId: s.clinicaId } })).toBe(1);
    expect(await admin.lote.count({ where: { clinicaId: s.clinicaId } })).toBe(1);
    expect(await admin.movimientoInventario.count({ where: { clinicaId: s.clinicaId } })).toBe(1);
  });

  it('el lote técnico SIN-LOTE se reutiliza; el CHECK impide un lote técnico con vencimiento', async () => {
    const s = await sembrar();
    const sin = { codigoLote: undefined, fechaVencimiento: undefined };
    await servicio.registrar(actorDe(s.clinicaId), SEDE, entrada(s, [item(s.gasas, sin)]));
    await servicio.registrar(actorDe(s.clinicaId), SEDE, entrada(s, [item(s.gasas, sin)]));
    const lotes = await admin.lote.findMany({ where: { productoId: s.gasas } });
    expect(lotes).toHaveLength(1);
    expect(lotes[0]).toMatchObject({ codigoLote: 'SIN-LOTE', esTecnico: true });
    expect(lotes[0].cantidadDisponible.toFixed(2)).toBe('10.00');
    await expect(
      admin.lote.create({
        data: {
          id: randomUUID(),
          clinicaId: s.clinicaId,
          sedeId: SEDE,
          productoId: s.gasas,
          codigoLote: 'X',
          esTecnico: true,
          fechaVencimiento: new Date('2027-01-01'),
        },
      }),
    ).rejects.toThrow();
  });

  it('el índice único de lote por (clínica, sede, producto, código) y el de origen del movimiento rechazan repetidos', async () => {
    const s = await sembrar();
    const r = await servicio.registrar(
      actorDe(s.clinicaId),
      SEDE,
      entrada(s, [item(s.amoxicilina)]),
    );
    await expect(
      admin.lote.create({
        data: {
          id: randomUUID(),
          clinicaId: s.clinicaId,
          sedeId: SEDE,
          productoId: s.amoxicilina,
          codigoLote: 'AMX0925',
          fechaVencimiento: new Date('2027-09-30'),
        },
      }),
    ).rejects.toThrow();
    const m = await admin.movimientoInventario.findFirstOrThrow({
      where: { clinicaId: s.clinicaId },
    });
    await expect(
      admin.movimientoInventario.create({ data: { ...m, id: randomUUID() } }),
    ).rejects.toThrow();
    expect(r.lotes).toHaveLength(1);
  });

  it('el kardex es de solo inserción: UPDATE y DELETE los rechaza el disparador; los CHECK de signo y costo también', async () => {
    const s = await sembrar();
    await servicio.registrar(actorDe(s.clinicaId), SEDE, entrada(s, [item(s.amoxicilina)]));
    const m = await admin.movimientoInventario.findFirstOrThrow({
      where: { clinicaId: s.clinicaId },
    });
    await expect(
      admin.movimientoInventario.update({ where: { id: m.id }, data: { referencia: 'cambiada' } }),
    ).rejects.toThrow();
    await expect(admin.movimientoInventario.delete({ where: { id: m.id } })).rejects.toThrow();
    await expect(
      admin.movimientoInventario.create({
        data: { ...m, id: randomUUID(), origenLineaId: randomUUID(), cantidad: '-1' },
      }),
    ).rejects.toThrow();
    await expect(
      admin.movimientoInventario.create({
        data: { ...m, id: randomUUID(), origenLineaId: randomUUID(), tipo: 'AJUSTE_POSITIVO' },
      }),
    ).rejects.toThrow(); // costo solo en entradas
  });

  it('mover rechaza un lote de otra sede, producto o clínica con LOTE_NO_VALIDO sin cambiar la existencia', async () => {
    const s = await sembrar();
    const r = await servicio.registrar(
      actorDe(s.clinicaId),
      SEDE,
      entrada(s, [item(s.amoxicilina)]),
    );
    const origen = (n: string) => ({
      tipo: 'AJUSTE_POSITIVO' as const,
      origenTipo: 'AJUSTE' as const,
      origenId: randomUUID(),
      origenLineaId: randomUUID(),
      referencia: n,
      costoUnitario: null,
      ocurridoEn: AHORA,
      registradoPor: null,
    });
    const loteId = r.lotes[0].loteId;
    await expect(
      movimientos.mover(
        s.clinicaId,
        'b2222222-2222-4222-8222-222222222222',
        s.amoxicilina,
        loteId,
        '1',
        origen('sede'),
      ),
    ).rejects.toBeInstanceOf(LoteNoValidoError);
    await expect(
      movimientos.mover(s.clinicaId, SEDE, s.gasas, loteId, '1', origen('producto')),
    ).rejects.toBeInstanceOf(LoteNoValidoError);
    await expect(
      movimientos.mover(randomUUID(), SEDE, s.amoxicilina, loteId, '1', origen('clinica')),
    ).rejects.toBeInstanceOf(LoteNoValidoError);
    expect(
      (await admin.lote.findUniqueOrThrow({ where: { id: loteId } })).cantidadDisponible.toFixed(2),
    ).toBe('5.00');
  });

  it('una existencia negativa se compensa con una entrada', async () => {
    const s = await sembrar();
    const r = await servicio.registrar(
      actorDe(s.clinicaId),
      SEDE,
      entrada(s, [item(s.amoxicilina, { cantidad: '2' })]),
    );
    await admin.lote.update({
      where: { id: r.lotes[0].loteId },
      data: { cantidadDisponible: '-8' },
    });
    const r2 = await servicio.registrar(
      actorDe(s.clinicaId),
      SEDE,
      entrada(s, [item(s.amoxicilina, { cantidad: '30' })]),
    );
    expect(r2.lotes[0].cantidadDisponible).toBe('22.00');
  });

  it('aislamiento: las consultas llevan clinicaId (el verificador lo exige) y una clínica no ve entradas de otra', async () => {
    const a = await sembrar();
    const b = await sembrar();
    const r = await servicio.registrar(
      actorDe(a.clinicaId),
      SEDE,
      entrada(a, [item(a.amoxicilina)]),
    );
    expect((await servicio.listar(actorDe(b.clinicaId), SEDE, {})).total).toBe(0);
    expect((await servicio.listar(actorDe(a.clinicaId), SEDE, {})).total).toBe(1);
    await expect(servicio.detalle(actorDe(b.clinicaId), r.entradaId)).rejects.toThrow();
    const detalle = await servicio.detalle(actorDe(a.clinicaId), r.entradaId);
    expect(detalle.items[0]).toMatchObject({
      codigoLote: 'AMX0925',
      cantidad: '5.00',
      costoUnitario: '850.50',
      subtotal: '4252.50',
    });
  });

  it('T025 de M4-002: el adaptador real ve los movimientos del producto y solo los de su clínica', async () => {
    const s = await sembrar();
    const adaptador = new PrismaMovimientosProductoAdapter(app);
    expect(await adaptador.tieneMovimientos(s.clinicaId, s.amoxicilina)).toBe(false);
    await servicio.registrar(actorDe(s.clinicaId), SEDE, entrada(s, [item(s.amoxicilina)]));
    expect(await adaptador.tieneMovimientos(s.clinicaId, s.amoxicilina)).toBe(true);
    expect(await adaptador.tieneMovimientos(s.clinicaId, s.gasas)).toBe(false);
    expect(await adaptador.tieneMovimientos(randomUUID(), s.amoxicilina)).toBe(false);
  });

  it('T026 de M4-002: archivar el producto no borra lotes ni kardex (las claves foráneas no tienen cascada)', async () => {
    const s = await sembrar();
    await servicio.registrar(actorDe(s.clinicaId), SEDE, entrada(s, [item(s.amoxicilina)]));
    await admin.producto.update({ where: { id: s.amoxicilina }, data: { estado: 'ARCHIVADO' } });
    expect(await admin.movimientoInventario.count({ where: { productoId: s.amoxicilina } })).toBe(
      1,
    );
    expect(await admin.lote.count({ where: { productoId: s.amoxicilina } })).toBe(1);
    await expect(admin.producto.delete({ where: { id: s.amoxicilina } })).rejects.toThrow();
  });
});
