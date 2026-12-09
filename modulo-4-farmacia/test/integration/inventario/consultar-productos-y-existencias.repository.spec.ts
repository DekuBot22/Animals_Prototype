// Feature M4-006
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): la
// consulta de productos y existencias (S-M4-01) con su acceso a datos Prisma. Comprueba lo que el
// doble en memoria no puede: el aislamiento entre clínicas y sedes con el verificador de `clinicaId`
// (T006), que un archivado no sale, los lotes en 0 y negativos al final y el rendimiento de la lista
// con 3.000 productos (NFR-001, p95 < 200 ms). Se omite sin TEST_DATABASE_URL.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ConsultarProductosYExistenciasService } from '../../../src/application/services/inventario/consultar-productos-y-existencias.service';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaProductoRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto.repository';
import { PrismaLotesDeSedeRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-lotes-de-sede.repository';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { codigoProductoDeUuid } from '../../support/codigo-producto-de-uuid';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const USUARIO = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const OTRA_SEDE = 'b2222222-2222-4222-8222-222222222222';
const AHORA = new Date('2026-12-04T15:30:00.000Z');

describeConBaseDeDatos('PostgreSQL: productos y existencias (M4-006)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: ConsultarProductosYExistenciasService;

  const actorDe = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: USUARIO,
    clinicaId,
    nombre: 'Ana',
    roles: ['VETERINARIO'],
    sedes: [SEDE, OTRA_SEDE],
    zonaHoraria: 'America/Bogota',
  });
  const datosProducto = (clinicaId: string, id: string, codigo: string, estado = 'ACTIVO') => ({
    id,
    clinicaId,
    codigo,
    nombre: codigo,
    presentacion: 'Caja',
    categoria: 'MEDICAMENTO',
    unidad: 'TABLETA',
    requiereReceta: false,
    facturableEnAtencion: true,
    manejaLote: true,
    precioBase: '1000',
    categoriaImpuesto: 'EXCLUIDO',
    estado,
    creadoPor: USUARIO,
    actualizadoPor: USUARIO,
  });
  const datosLote = (
    clinicaId: string,
    productoId: string,
    codigoLote: string,
    vence: string,
    cantidad: string,
    sedeId = SEDE,
  ) => ({
    id: randomUUID(),
    clinicaId,
    sedeId,
    productoId,
    codigoLote,
    fechaVencimiento: new Date(`${vence}T00:00:00.000Z`),
    cantidadDisponible: new Prisma.Decimal(cantidad),
    esTecnico: false,
  });

  beforeAll(async () => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);
    servicio = new ConsultarProductosYExistenciasService(
      new PrismaProductoRepository(app),
      new PrismaLotesDeSedeRepository(app),
      { ahora: () => AHORA },
    );
  });
  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  it('T006 aislamiento: un producto, sus lotes y su existencia de otra clínica o de otra sede no se ven', async () => {
    const a = randomUUID();
    const b = randomUUID();
    const pa = randomUUID();
    const pb = randomUUID();
    await admin.producto.createMany({
      data: [
        datosProducto(a, pa, codigoProductoDeUuid('AMX', pa)),
        datosProducto(b, pb, codigoProductoDeUuid('AMX', pb)),
      ],
    });
    await admin.lote.createMany({
      data: [
        datosLote(a, pa, 'LA', '2027-01-31', '10'),
        datosLote(a, pa, 'LA-OTRA-SEDE', '2027-01-31', '500', OTRA_SEDE),
        datosLote(b, pb, 'LB', '2027-01-31', '777'),
      ],
    });
    const lista = await servicio.consultar(actorDe(a), SEDE, {});
    expect(lista.items.map((i) => i.productoId)).toEqual([pa]);
    expect(lista.items[0].existenciaSede).toBe('10.00');
    await expect(servicio.detalle(actorDe(a), SEDE, pb)).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
    expect((await servicio.detalle(actorDe(a), OTRA_SEDE, pa)).existenciaSede).toBe('500.00');
  });

  it('omite archivados y lotes vencidos y ordena en FEFO también los lotes agotados y negativos del final', async () => {
    const c = randomUUID();
    const p = randomUUID();
    const archivado = randomUUID();
    await admin.producto.createMany({
      data: [
        datosProducto(c, p, codigoProductoDeUuid('P', p)),
        datosProducto(c, archivado, codigoProductoDeUuid('X', archivado), 'ARCHIVADO'),
      ],
    });
    await admin.lote.createMany({
      data: [
        datosLote(c, p, 'VIEJO', '2026-12-03', '9'),
        datosLote(c, p, 'NEG', '2026-12-10', '-4'),
        datosLote(c, p, 'CERO', '2026-12-11', '0'),
        datosLote(c, p, 'OK', '2027-03-01', '30'),
      ],
    });
    const lista = await servicio.consultar(actorDe(c), SEDE, {});
    expect(lista.items.map((i) => i.productoId)).toEqual([p]);
    expect(lista.items[0].lotes.map((l) => l.codigoLote)).toEqual(['OK', 'NEG', 'CERO']);
    expect(lista.items[0].existenciaSede).toBe('26.00');
    await expect(servicio.detalle(actorDe(c), SEDE, archivado)).rejects.toBeInstanceOf(
      ProductoNoEncontradoError,
    );
  });

  it('NFR-001: con 3.000 productos la lista responde con p95 < 200 ms', async () => {
    const c = randomUUID();
    const ids = Array.from({ length: 3000 }, () => randomUUID());
    await admin.producto.createMany({
      data: ids.map((id, n) => datosProducto(c, id, `BULK-${String(n).padStart(4, '0')}`)),
    });
    await admin.lote.createMany({
      data: ids.map((id, n) => datosLote(c, id, `L${n}`, '2027-06-30', '5')),
    });
    const tiempos: number[] = [];
    for (let n = 0; n < 40; n += 1) {
      const inicio = process.hrtime.bigint();
      await servicio.consultar(actorDe(c), SEDE, {
        q: 'bulk',
        tamanoPagina: 100,
        pagina: 1 + (n % 5),
      });
      tiempos.push(Number(process.hrtime.bigint() - inicio) / 1e6);
    }
    tiempos.sort((x, y) => x - y);
    expect(tiempos[Math.floor(tiempos.length * 0.95)]).toBeLessThan(200);
  }, 120_000);
});
