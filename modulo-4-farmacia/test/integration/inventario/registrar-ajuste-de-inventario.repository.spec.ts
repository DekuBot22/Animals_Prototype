// Feature M4-005
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// caso de uso de ajustes con su acceso a datos Prisma. Comprueba lo que el doble en memoria no puede:
// el candado de fila del lote con ajustes simultáneos (FR-003, NFR-001), los CHECK y el disparador de
// solo inserción de `ajuste_inventario`, el todo o nada y el aislamiento entre clínicas con el
// verificador de `clinicaId`. Se omite sin TEST_DATABASE_URL.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { RegistrarAjusteDeInventarioService } from '../../../src/application/services/inventario/registrar-ajuste-de-inventario.service';
import { AjusteExcedeExistenciaError } from '../../../src/domain/errors/ajuste-excede-existencia.error';
import { LoteNoEncontradoError } from '../../../src/domain/errors/lote-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaProductoRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-producto.repository';
import { PrismaAjusteInventarioRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-ajuste-inventario.repository';
import { PrismaMovimientoInventarioRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-movimiento-inventario.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { GeneradorIdCrypto } from '../../../src/infrastructure/adapters/out/sistema/generador-id-crypto';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const USUARIO = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const AHORA = new Date('2026-12-04T15:30:00.000Z');

describeConBaseDeDatos('PostgreSQL: ajustes de inventario (M4-005)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: RegistrarAjusteDeInventarioService;

  const actorDe = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: USUARIO,
    clinicaId,
    nombre: 'Ana',
    roles: ['AUX_FARMACIA'],
    sedes: [SEDE],
    zonaHoraria: 'America/Bogota',
  });

  /** Siembra con el cliente sin restricciones un producto y un lote con la existencia dada. */
  async function sembrar(cantidad: string) {
    const clinicaId = randomUUID();
    const productoId = randomUUID();
    const loteId = randomUUID();
    await admin.producto.create({
      data: {
        id: productoId,
        clinicaId,
        codigo: 'AMX-250',
        nombre: 'Amoxicilina',
        presentacion: 'Caja',
        categoria: 'MEDICAMENTO',
        unidad: 'UNIDAD',
        requiereReceta: false,
        facturableEnAtencion: true,
        manejaLote: true,
        precioBase: '1000',
        categoriaImpuesto: 'EXCLUIDO',
        creadoPor: USUARIO,
        actualizadoPor: USUARIO,
      },
    });
    await admin.lote.create({
      data: {
        id: loteId,
        clinicaId,
        sedeId: SEDE,
        productoId,
        codigoLote: 'AMX0925',
        fechaVencimiento: new Date('2027-09-30'),
        cantidadDisponible: cantidad,
        esTecnico: false,
        creadoEn: AHORA,
      },
    });
    return { clinicaId, productoId, loteId };
  }
  const pedido = (s: { productoId: string; loteId: string }, cambios: object = {}) => ({
    productoId: s.productoId,
    loteId: s.loteId,
    tipo: 'NEGATIVO',
    cantidad: '2',
    motivo: 'DANO',
    ...cambios,
  });
  const saldo = async (loteId: string) =>
    (await admin.lote.findUniqueOrThrow({ where: { id: loteId } })).cantidadDisponible.toFixed(2);

  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);
    servicio = new RegistrarAjusteDeInventarioService(
      new PrismaProductoRepository(app),
      new PrismaAjusteInventarioRepository(app),
      new PrismaMovimientoInventarioRepository(app),
      new GeneradorIdCrypto(),
      { ahora: () => AHORA },
      new TransaccionPrisma(app as never),
    );
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  it('un ajuste guarda el ajuste, el movimiento del kardex y el saldo del lote juntos (Escenario «Daño»)', async () => {
    const s = await sembrar('10.00');
    const r = await servicio.registrar(actorDe(s.clinicaId), SEDE, pedido(s));
    expect(r).toMatchObject({ tipo: 'NEGATIVO', cantidad: '2.00', saldoLote: '8.00' });
    expect(await saldo(s.loteId)).toBe('8.00');
    const m = await admin.movimientoInventario.findMany({ where: { clinicaId: s.clinicaId } });
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({
      tipo: 'AJUSTE_NEGATIVO',
      origenTipo: 'AJUSTE',
      origenId: r.ajusteId,
    });
    expect(m[0].cantidad.toFixed(2)).toBe('-2.00');
    expect(m[0].saldoLote.toFixed(2)).toBe('8.00');
    const a = await admin.ajusteInventario.findUniqueOrThrow({ where: { id: r.ajusteId } });
    expect(a).toMatchObject({ motivo: 'DANO', registradoPor: USUARIO, tipo: 'NEGATIVO' });
  });

  it('FR-003 / NFR-001: ajustes negativos simultáneos del mismo lote se serializan y nunca lo dejan por debajo de cero', async () => {
    const s = await sembrar('6.00');
    const r = await Promise.allSettled(
      Array.from({ length: 5 }, () => servicio.registrar(actorDe(s.clinicaId), SEDE, pedido(s))),
    );
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(3);
    const rechazos = r.filter((x): x is PromiseRejectedResult => x.status === 'rejected');
    expect(rechazos).toHaveLength(2);
    for (const x of rechazos) expect(x.reason).toBeInstanceOf(AjusteExcedeExistenciaError);
    expect(await saldo(s.loteId)).toBe('0.00');
    expect(await admin.ajusteInventario.count({ where: { loteId: s.loteId } })).toBe(3);
  });

  it('Escenario «Conteo»: contar 8 con 10 en el sistema registra un ajuste negativo de 2 con la cantidad contada', async () => {
    const s = await sembrar('10.00');
    const r = await servicio.registrar(actorDe(s.clinicaId), SEDE, {
      productoId: s.productoId,
      loteId: s.loteId,
      cantidadContada: '8',
      motivo: 'CONTEO_FISICO',
    });
    expect(r).toMatchObject({ tipo: 'NEGATIVO', cantidad: '2.00', saldoLote: '8.00' });
    const a = await admin.ajusteInventario.findUniqueOrThrow({ where: { id: r.ajusteId } });
    expect(a.cantidadContada?.toFixed(2)).toBe('8.00');
  });

  it('Escenario «Excede»: un ajuste negativo que excede se rechaza y no deja ajuste, movimiento ni cambio de saldo', async () => {
    const s = await sembrar('2.00');
    await expect(
      servicio.registrar(actorDe(s.clinicaId), SEDE, pedido(s, { cantidad: '5' })),
    ).rejects.toBeInstanceOf(AjusteExcedeExistenciaError);
    expect(await saldo(s.loteId)).toBe('2.00');
    expect(await admin.ajusteInventario.count({ where: { clinicaId: s.clinicaId } })).toBe(0);
    expect(await admin.movimientoInventario.count({ where: { clinicaId: s.clinicaId } })).toBe(0);
  });

  it('un lote negativo se corrige con un ajuste positivo (Escenario «Corrige negativo»)', async () => {
    const s = await sembrar('-3.00');
    const r = await servicio.registrar(
      actorDe(s.clinicaId),
      SEDE,
      pedido(s, { tipo: 'POSITIVO', cantidad: '3', motivo: 'CORRECCION' }),
    );
    expect(r.saldoLote).toBe('0.00');
    expect(await saldo(s.loteId)).toBe('0.00');
  });

  it('aislamiento: el lote de otra clínica o de otra sede es LOTE_NO_ENCONTRADO y no se toca', async () => {
    const a = await sembrar('10.00');
    const b = await sembrar('10.00');
    await expect(
      servicio.registrar(
        actorDe(a.clinicaId),
        SEDE,
        pedido({ productoId: a.productoId, loteId: b.loteId }),
      ),
    ).rejects.toBeInstanceOf(LoteNoEncontradoError);
    await expect(
      servicio.registrar(
        { ...actorDe(a.clinicaId), sedes: ['b2222222-2222-4222-8222-222222222222'] },
        'b2222222-2222-4222-8222-222222222222',
        pedido(a),
      ),
    ).rejects.toBeInstanceOf(LoteNoEncontradoError);
    expect(await saldo(b.loteId)).toBe('10.00');
    expect(await saldo(a.loteId)).toBe('10.00');
  });

  it('todo o nada: si el kardex rechaza el movimiento, el ajuste y el saldo se deshacen', async () => {
    const s = await sembrar('10.00');
    const roto = new RegistrarAjusteDeInventarioService(
      new PrismaProductoRepository(app),
      new PrismaAjusteInventarioRepository(app),
      {
        mover: async () => {
          throw new Error('kardex caído');
        },
      },
      new GeneradorIdCrypto(),
      { ahora: () => AHORA },
      new TransaccionPrisma(app as never),
    );
    await expect(roto.registrar(actorDe(s.clinicaId), SEDE, pedido(s))).rejects.toThrow(
      'kardex caído',
    );
    expect(await saldo(s.loteId)).toBe('10.00');
    expect(await admin.ajusteInventario.count({ where: { clinicaId: s.clinicaId } })).toBe(0);
  });

  it('caso límite «no se edita ni se borra»: UPDATE y DELETE los rechaza el disparador; los CHECK de cantidad, motivo OTRO y conteo también', async () => {
    const s = await sembrar('10.00');
    const r = await servicio.registrar(actorDe(s.clinicaId), SEDE, pedido(s));
    await expect(
      admin.$executeRaw`UPDATE ajuste_inventario SET observacion = 'x' WHERE id = ${r.ajusteId}::uuid`,
    ).rejects.toThrow(/ajuste_inventario es de solo inserción/);
    await expect(
      admin.$executeRaw`DELETE FROM ajuste_inventario WHERE id = ${r.ajusteId}::uuid`,
    ).rejects.toThrow(/ajuste_inventario es de solo inserción/);
    const fila = (cambios: object) => ({
      id: randomUUID(),
      clinicaId: s.clinicaId,
      sedeId: SEDE,
      productoId: s.productoId,
      loteId: s.loteId,
      tipo: 'NEGATIVO',
      cantidad: '1',
      motivo: 'DANO',
      registradoPor: USUARIO,
      registradoEn: AHORA,
      ...cambios,
    });
    for (const mala of [
      { cantidad: '0' },
      { tipo: 'MEDIO' },
      { motivo: 'INVENTADO' },
      { motivo: 'OTRO' },
      { motivo: 'OTRO', observacion: '   ' },
      { cantidadContada: '3' },
      { motivo: 'CONTEO_FISICO', cantidadContada: '-1' },
    ]) {
      await expect(admin.ajusteInventario.create({ data: fila(mala) })).rejects.toThrow();
    }
    await expect(
      admin.ajusteInventario.create({ data: fila({ motivo: 'OTRO', observacion: 'Muestra' }) }),
    ).resolves.toBeDefined();
  });

  it('Lote en 0: listarLotesDeProducto trae el lote en 0 y un conteo lo corrige; no trae lotes de otra clínica ni de otra sede', async () => {
    const s = await sembrar('0.00');
    const otra = await sembrar('3.00');
    const repo = new PrismaAjusteInventarioRepository(app);
    const lotes = await repo.listarLotesDeProducto(s.clinicaId, SEDE, s.productoId);
    expect(lotes.map((l) => [l.id, l.cantidadDisponible])).toEqual([[s.loteId, '0.00']]);
    expect(await repo.listarLotesDeProducto(s.clinicaId, SEDE, otra.productoId)).toEqual([]);
    expect(
      await repo.listarLotesDeProducto(
        s.clinicaId,
        'b2222222-2222-4222-8222-222222222222',
        s.productoId,
      ),
    ).toEqual([]);
    const r = await servicio.registrar(actorDe(s.clinicaId), SEDE, {
      productoId: s.productoId,
      loteId: s.loteId,
      cantidadContada: '4',
      motivo: 'CONTEO_FISICO',
    });
    expect(r).toMatchObject({ tipo: 'POSITIVO', cantidad: '4.00', saldoLote: '4.00' });
  });
});
