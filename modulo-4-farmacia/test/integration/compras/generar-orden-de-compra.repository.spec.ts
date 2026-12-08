// Feature M4-012
// Usa una base de pruebas PostgreSQL con las migraciones aplicadas.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { GenerarOrdenDeCompraService } from '../../../src/application/services/compras/generar-orden-de-compra.service';
import { RegistrarEntradaDeMercanciaService } from '../../../src/application/services/inventario/registrar-entrada-de-mercancia.service';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaProductoRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto.repository';
import { PrismaProveedorRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-proveedor.repository';
import { PrismaOrdenCompraItemRepository } from '../../../src/infrastructure/adapters/out/persistence/compras/prisma-orden-compra-item.repository';
import { PrismaOrdenCompraRepository } from '../../../src/infrastructure/adapters/out/persistence/compras/prisma-orden-compra.repository';
import { ConsecutivoService } from '../../../src/infrastructure/adapters/out/persistence/consecutivo.service';
import { PrismaAlertasRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-alertas.repository';
import { PrismaEntradaItemRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-entrada-item.repository';
import { PrismaEntradaMercanciaRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-entrada-mercancia.repository';
import { PrismaLoteRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-lote.repository';
import { PrismaMovimientoInventarioRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-movimiento-inventario.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { GeneradorIdCrypto } from '../../../src/infrastructure/adapters/out/sistema/generador-id-crypto';
import { CorreoProveedorMemoria } from '../../support/compras-memoria';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

describeConBaseDeDatos('PostgreSQL: órdenes de compra (M4-012)', () => {
  let db: PrismaClient;
  let verificado: PrismaClient;
  let servicio: GenerarOrdenDeCompraService;
  let items: PrismaOrdenCompraItemRepository;

  const actor = (clinicaId: string, sedes = [SEDE_1]): UsuarioAutenticado => ({
    clinicaId,
    sedes,
    usuarioId: USUARIO_1,
    nombre: 'Ana',
    roles: ['ADMIN_CLINICA'],
    zonaHoraria: 'America/Bogota',
  });

  async function sembrar() {
    const clinicaId = randomUUID();
    const proveedorId = randomUUID();
    const productoId = randomUUID();
    const auditoria = { creadoPor: USUARIO_1, actualizadoPor: USUARIO_1 };
    await db.proveedor.create({
      data: {
        id: proveedorId,
        clinicaId,
        nit: '900123456',
        digitoVerificacion: '8',
        razonSocial: 'Caribe',
        email: 'pedidos@proveedor.example',
        ...auditoria,
      },
    });
    await db.producto.create({
      data: {
        id: productoId,
        clinicaId,
        codigo: 'GASAS',
        nombre: 'Gasas',
        presentacion: 'Caja',
        categoria: 'INSUMO',
        unidad: 'UNIDAD',
        requiereReceta: false,
        facturableEnAtencion: false,
        manejaLote: false,
        precioBase: '10',
        categoriaImpuesto: 'EXCLUIDO',
        proveedorPreferidoId: proveedorId,
        ...auditoria,
      },
    });
    return {
      clinicaId,
      proveedorId,
      productoId,
      admin: actor(clinicaId),
      borrador: {
        sedeId: SEDE_1,
        proveedorId,
        direccionEntrega: 'Calle 3',
        items: [{ productoId, cantidad: '10' }],
      },
      recepcion: (cantidad: string) => ({
        documentoProveedor: 'FV-001',
        items: [{ productoId, cantidad, costoUnitario: '8' }],
      }),
    };
  }

  beforeAll(() => {
    const config = { datasources: { db: { url: TEST_DATABASE_URL } } };
    db = new PrismaClient(config);
    verificado = new PrismaClient(config);
    verificado.$use(
      crearVerificadorFiltroClinica(
        Prisma.dmmf.datamodel.models
          .filter((modelo) => modelo.fields.some((f) => f.name === 'clinicaId'))
          .map((m) => m.name),
      ) as unknown as Prisma.Middleware,
    );
    const tx = new TransaccionPrisma(verificado);
    const ids = new GeneradorIdCrypto();
    const reloj = { ahora: () => new Date('2026-12-04T15:30:00.000Z') };
    const proveedores = new PrismaProveedorRepository(verificado);
    const productos = new PrismaProductoRepository(verificado);
    const entradas = new RegistrarEntradaDeMercanciaService(
      proveedores,
      productos,
      new PrismaLoteRepository(verificado),
      new PrismaMovimientoInventarioRepository(verificado),
      new PrismaEntradaMercanciaRepository(verificado),
      new PrismaEntradaItemRepository(verificado),
      ids,
      reloj,
      tx,
    );
    items = new PrismaOrdenCompraItemRepository();
    servicio = new GenerarOrdenDeCompraService(
      new PrismaOrdenCompraRepository(verificado),
      items,
      proveedores,
      productos,
      new PrismaAlertasRepository(verificado),
      entradas,
      new CorreoProveedorMemoria(),
      new ConsecutivoService(),
      ids,
      reloj,
      tx,
      jest.fn(),
    );
  });

  afterAll(async () => {
    await Promise.all([db.$disconnect(), verificado.$disconnect()]);
  });

  it('reúsa la agregación de existencias y aísla las órdenes por clínica y sede', async () => {
    const e = await sembrar();
    const otra = await sembrar();
    await db.productoSede.create({
      data: {
        clinicaId: e.clinicaId,
        sedeId: SEDE_1,
        productoId: e.productoId,
        stockMinimo: '10.50',
      },
    });
    expect(await servicio.sugerir(e.admin, e.proveedorId, SEDE_1)).toMatchObject({
      items: [{ productoId: e.productoId, existencia: '0.00', cantidadSugerida: '21.00' }],
    });
    const { ordenId } = await servicio.crear(e.admin, e.borrador);
    await servicio.crear(otra.admin, otra.borrador);
    expect(await servicio.listar(e.admin, {})).toMatchObject({ total: 1, items: [{ ordenId }] });
    expect(await servicio.listar(actor(e.clinicaId, [SEDE_2]), {})).toMatchObject({ total: 0 });
    await expect(servicio.editar(otra.admin, ordenId, otra.borrador, 1)).rejects.toMatchObject({
      codigo: 'ORDEN_NO_ENCONTRADA',
    });
    await expect(servicio.enviar(actor(e.clinicaId, [SEDE_2]), ordenId, 1)).rejects.toMatchObject({
      codigo: 'ORDEN_NO_ENCONTRADA',
    });
    expect(await servicio.enviar(e.admin, ordenId, 1)).toMatchObject({ numero: 'OC-000001' });
  });

  it('recepciones simultáneas acumulan ambas cantidades, guardan las entradas y cierran la orden', async () => {
    const e = await sembrar();
    const { ordenId } = await servicio.crear(e.admin, e.borrador);
    await servicio.enviar(e.admin, ordenId, 1);
    const resultados = await Promise.all([
      servicio.recibir(e.admin, SEDE_1, ordenId, e.recepcion('4')),
      servicio.recibir(e.admin, SEDE_1, ordenId, e.recepcion('6')),
    ]);
    expect(resultados.map((resultado) => resultado.estadoOrden).sort()).toEqual([
      'RECIBIDA',
      'RECIBIDA_PARCIAL',
    ]);
    expect(await servicio.listar(e.admin, {})).toMatchObject({
      items: [{ ordenId, estado: 'RECIBIDA', items: [{ cantidadRecibida: '10.00' }] }],
    });
    expect(
      await db.entradaMercancia.count({
        where: { clinicaId: e.clinicaId, ordenCompraId: ordenId },
      }),
    ).toBe(2);
    expect(await db.movimientoInventario.count({ where: { clinicaId: e.clinicaId } })).toBe(2);
  });

  it('un fallo al actualizar cantidades revierte la entrada, el lote y el kardex de M4-003', async () => {
    const e = await sembrar();
    const { ordenId } = await servicio.crear(e.admin, e.borrador);
    await servicio.enviar(e.admin, ordenId, 1);
    const fallo = jest
      .spyOn(items, 'acumular')
      .mockRejectedValueOnce(new Error('fallo simulado de escritura'));
    try {
      await expect(servicio.recibir(e.admin, SEDE_1, ordenId, e.recepcion('4'))).rejects.toThrow(
        'fallo simulado',
      );
    } finally {
      fallo.mockRestore();
    }
    const donde = { where: { clinicaId: e.clinicaId } };
    expect(await db.entradaMercancia.count(donde)).toBe(0);
    expect(await db.lote.count(donde)).toBe(0);
    expect(await db.movimientoInventario.count(donde)).toBe(0);
    expect(await servicio.listar(e.admin, {})).toMatchObject({
      items: [{ estado: 'ENVIADA', items: [{ cantidadRecibida: '0.00' }] }],
    });
  });
});
