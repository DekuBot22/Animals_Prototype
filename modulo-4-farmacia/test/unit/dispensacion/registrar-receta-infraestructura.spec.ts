// Feature M4-008
// Acceso a datos Prisma de las recetas por dispensar con un cliente falso (clínica siempre en el filtro,
// inserción «si no existe», columnas) y la clasificación del consumidor (REVISION_MANUAL solo para el
// conflicto de recetaId; lo demás igual que M4-007). Lo que necesita PostgreSQL real está en test/integration.
import { Prisma } from '@prisma/client';
import { ProcesarEventoService } from '../../../src/application/services/procesar-evento.service';
import { LoteNoValidoError } from '../../../src/domain/errors/lote-no-valido.error';
import { RecetaEnConflictoError } from '../../../src/domain/errors/receta-en-conflicto.error';
import { RecetaNoGuardableError } from '../../../src/domain/errors/receta-no-guardable.error';
import {
  RecetaDispensar,
  leerRecetaEmitida,
} from '../../../src/domain/model/dispensacion/receta-dispensar';
import { ProcesadorConRevisionManual } from '../../../src/infrastructure/adapters/in/messaging/procesador-con-revision-manual';
import { CODIGOS_DE_RECETA_PARA_REVISION_MANUAL } from '../../../src/infrastructure/adapters/in/messaging/dispensacion/receta-emitida.consumer';
import { PrismaRecetaItemPorDispensarRepository } from '../../../src/infrastructure/adapters/out/persistence/dispensacion/prisma-receta-item-por-dispensar.repository';
import { PrismaRecetaPorDispensarRepository } from '../../../src/infrastructure/adapters/out/persistence/dispensacion/prisma-receta-por-dispensar.repository';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { DatosInvalidosError } from '../../../src/domain/errors/error-dominio';
import { EventosProcesadosMemoria, TransaccionMemoria } from '../../support/dobles';
import {
  AMOXICILINA,
  datosDeReceta,
  generadorSecuencial,
  ITEM_1,
  itemDeReceta,
  RECETA_ID,
} from '../../support/receta-emitida';
import { sobreAtencionFinalizada } from '../../support/sobres';

const CLINICA = 'c0000000-0000-4000-8000-00000000000a';
const AHORA = new Date('2026-12-04T15:30:00.000Z');

const receta = () =>
  RecetaDispensar.recibir(
    CLINICA,
    leerRecetaEmitida(
      datosDeReceta({
        items: [
          itemDeReceta(),
          itemDeReceta({ itemId: '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e10', productoId: null }),
        ],
      }),
    ),
    new Set([AMOXICILINA]),
    AHORA,
    generadorSecuencial().nuevoId,
  );

describe('PrismaRecetaPorDispensarRepository', () => {
  it('existe: busca por clínica y recetaId', async () => {
    const findFirst = jest.fn().mockResolvedValue({ id: RECETA_ID });
    const r = new PrismaRecetaPorDispensarRepository({
      recetaPorDispensar: { findFirst },
    } as never);
    expect(await r.existe(CLINICA, RECETA_ID)).toBe(true);
    expect(findFirst).toHaveBeenCalledWith({
      where: { clinicaId: CLINICA, id: RECETA_ID },
      select: { id: true },
    });
    findFirst.mockResolvedValue(null);
    expect(await r.existe(CLINICA, RECETA_ID)).toBe(false);
  });

  it('el filtro por clínica de existe lo acepta el verificador de aislamiento', async () => {
    const verificar = crearVerificadorFiltroClinica(['RecetaPorDispensar']);
    const siguiente = jest.fn().mockResolvedValue(null);
    const findFirst = jest.fn(async (args: unknown) =>
      verificar(
        { model: 'RecetaPorDispensar', action: 'findFirst', args: args as never },
        siguiente,
      ),
    );
    const r = new PrismaRecetaPorDispensarRepository({
      recetaPorDispensar: { findFirst },
    } as never);
    await expect(r.existe(CLINICA, RECETA_ID)).resolves.toBe(false);
    expect(siguiente).toHaveBeenCalledTimes(1);
  });

  it('insertarSiNoExiste: createMany con skipDuplicates (ON CONFLICT DO NOTHING); true si insertó una fila', async () => {
    const createMany = jest.fn().mockResolvedValue({ count: 1 });
    const r = new PrismaRecetaPorDispensarRepository({
      recetaPorDispensar: { createMany },
    } as never);
    expect(await r.insertarSiNoExiste(receta())).toBe(true);
    const arg = createMany.mock.calls[0][0];
    expect(arg.skipDuplicates).toBe(true);
    expect(arg.data).toHaveLength(1);
    expect(arg.data[0]).toMatchObject({
      id: RECETA_ID,
      clinicaId: CLINICA,
      codigo: 'RX-000045',
      estado: 'PENDIENTE',
      tutorTipoDocumento: 'CC',
      venceEn: new Date('2026-12-31T00:00:00.000Z'),
      emitidaEn: new Date('2026-12-02T04:40:00.000Z'),
      recibidaEn: AHORA,
    });
  });

  it('insertarSiNoExiste: false cuando la fila ya existía (count 0), sin lanzar', async () => {
    const createMany = jest.fn().mockResolvedValue({ count: 0 });
    const r = new PrismaRecetaPorDispensarRepository({
      recetaPorDispensar: { createMany },
    } as never);
    expect(await r.insertarSiNoExiste(receta())).toBe(false);
  });

  it('un fallo de la base se traduce a un error sin datos internos', async () => {
    const falla = jest.fn().mockRejectedValue(new Error('conexión caída con secreto'));
    const r = new PrismaRecetaPorDispensarRepository({
      recetaPorDispensar: { findFirst: falla, createMany: falla },
    } as never);
    for (const accion of [
      () => r.existe(CLINICA, RECETA_ID),
      () => r.insertarSiNoExiste(receta()),
    ]) {
      const error = await accion().then(
        () => null,
        (e: Error) => e,
      );
      expect(error).not.toBeNull();
      expect(error!.message).not.toContain('secreto');
    }
  });
});

describe('PrismaRecetaItemPorDispensarRepository', () => {
  it('agregar: guarda cada ítem con clínica, receta, orden, «se compra afuera» y cantidades como texto', async () => {
    const createMany = jest.fn().mockResolvedValue({ count: 2 });
    const r = new PrismaRecetaItemPorDispensarRepository({
      recetaItemPorDispensar: { createMany },
    } as never);
    await r.agregar(receta().items);
    const { data, skipDuplicates } = createMany.mock.calls[0][0];
    expect(skipDuplicates).toBeUndefined();
    expect(data).toHaveLength(2);
    expect(data[0]).toMatchObject({
      id: 'aa800000-0000-4000-8000-000000000001',
      itemId: ITEM_1,
      clinicaId: CLINICA,
      recetaId: RECETA_ID,
      orden: 1,
      productoId: AMOXICILINA,
      seCompraAfuera: false,
      cantidadPrescrita: '14.00',
      cantidadDispensada: '0.00',
      cantidadPendiente: '14.00',
    });
    expect(data[1]).toMatchObject({ orden: 2, productoId: null, seCompraAfuera: true });
    expect(typeof data[0].cantidadPrescrita).toBe('string');
  });

  it('sin ítems no toca la base', async () => {
    const createMany = jest.fn();
    const r = new PrismaRecetaItemPorDispensarRepository({
      recetaItemPorDispensar: { createMany },
    } as never);
    await r.agregar([]);
    expect(createMany).not.toHaveBeenCalled();
  });

  it('una falla transitoria de Prisma se traduce a un error simple sin datos internos', async () => {
    const createMany = jest.fn().mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Timed out con datos', {
        code: 'P1008',
        clientVersion: 'x',
      }),
    );
    const r = new PrismaRecetaItemPorDispensarRepository({
      recetaItemPorDispensar: { createMany },
    } as never);
    const error = await r.agregar(receta().items).then(
      () => null,
      (e: Error) => e,
    );
    expect(error).not.toBeInstanceOf(RecetaNoGuardableError);
    expect(error!.message).toBe(
      'Falló el acceso a datos de ítems de recetas por dispensar (P1008)',
    );
  });
});

const conocido = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError(`${code} con datos internos`, {
    code,
    clientVersion: 'x',
    meta,
  });
const unknownCheck = () =>
  new Prisma.PrismaClientUnknownRequestError(
    'new row for relation "receta_item_por_dispensar" violates check constraint "receta_item_prescrita_chk"',
    { clientVersion: 'x' },
  );

describe('Violaciones permanentes de la base (auditoría, punto 1b)', () => {
  const permanentes: Array<[string, () => Error]> = [
    [
      'P2002 única (itemId u orden repetidos)',
      () => conocido('P2002', { target: ['receta_id', 'item_id'] }),
    ],
    ['P2003 clave foránea', () => conocido('P2003', { field_name: 'producto_id' })],
    ['P2000 valor demasiado largo', () => conocido('P2000', { column_name: 'descripcion' })],
    ['P2004 restricción de la base', () => conocido('P2004')],
    ['violación de CHECK sin código P20xx', unknownCheck],
  ];

  it.each(permanentes)(
    'ítems: %s se lanza como RecetaNoGuardableError (REVISION_MANUAL), sin datos internos',
    async (_n, crear) => {
      const createMany = jest.fn().mockRejectedValue(crear());
      const r = new PrismaRecetaItemPorDispensarRepository({
        recetaItemPorDispensar: { createMany },
      } as never);
      const error = await r.agregar(receta().items).then(
        () => null,
        (e: Error) => e,
      );
      expect(error).toBeInstanceOf(RecetaNoGuardableError);
      expect((error as RecetaNoGuardableError).codigo).toBe('RECETA_NO_GUARDABLE');
      expect(error!.message).not.toContain('datos internos');
      expect(error!.message).not.toContain('receta_item');
    },
  );

  it.each(permanentes)('receta: %s se lanza como RecetaNoGuardableError', async (_n, crear) => {
    const createMany = jest.fn().mockRejectedValue(crear());
    const r = new PrismaRecetaPorDispensarRepository({
      recetaPorDispensar: { createMany },
    } as never);
    await expect(r.insertarSiNoExiste(receta())).rejects.toBeInstanceOf(RecetaNoGuardableError);
  });

  it('la única violación de la idempotencia por recetaId NO es permanente: no se manda a revisión', async () => {
    for (const target of [['id'], ['clinica_id', 'id'].slice(1), 'receta_por_dispensar_pkey']) {
      const createMany = jest.fn().mockRejectedValue(conocido('P2002', { target }));
      const r = new PrismaRecetaPorDispensarRepository({
        recetaPorDispensar: { createMany },
      } as never);
      const error = await r.insertarSiNoExiste(receta()).then(
        () => null,
        (e: Error) => e,
      );
      expect(error).not.toBeNull();
      expect(error).not.toBeInstanceOf(RecetaNoGuardableError);
    }
  });

  it('una falla de conexión no es permanente (se reintenta)', async () => {
    const createMany = jest.fn().mockRejectedValue(new Error('ECONNRESET'));
    const r = new PrismaRecetaItemPorDispensarRepository({
      recetaItemPorDispensar: { createMany },
    } as never);
    await expect(r.agregar(receta().items)).rejects.not.toBeInstanceOf(RecetaNoGuardableError);
  });
});

describe('Clasificación de errores del consumidor de RECETA_EMITIDA', () => {
  function montar() {
    const transaccion = new TransaccionMemoria();
    const eventos = new EventosProcesadosMemoria();
    transaccion.registrar(eventos);
    const procesador = new ProcesadorConRevisionManual(
      new ProcesarEventoService(transaccion, eventos),
      eventos,
      CODIGOS_DE_RECETA_PARA_REVISION_MANUAL,
    );
    return { procesador, eventos };
  }
  const opciones = { cola: 'farmacia.receta-emitida', reintentos: 0 };
  const sobre = () => sobreAtencionFinalizada({ tipoEvento: 'RECETA_EMITIDA' });

  it('van a revisión manual el conflicto de recetaId y la violación permanente de la base', () => {
    expect([...CODIGOS_DE_RECETA_PARA_REVISION_MANUAL].sort()).toEqual([
      'RECETA_EN_CONFLICTO',
      'RECETA_NO_GUARDABLE',
    ]);
  });

  it('RECETA_NO_GUARDABLE: DLQ como REVISION_MANUAL, nunca a reintento, y queda en evento_procesado', async () => {
    const { procesador, eventos } = montar();
    const s = sobre();
    const r = await procesador.procesar(JSON.stringify(s), opciones, async () => {
      throw new RecetaNoGuardableError();
    });
    expect(r).toMatchObject({
      accion: 'DLQ',
      estado: 'REVISION_MANUAL',
      codigoError: 'RECETA_NO_GUARDABLE',
    });
    expect(eventos.estadoDe(s.eventoId)).toBe('REVISION_MANUAL');
  });

  it('RECETA_NO_GUARDABLE ni siquiera con reintentos pendientes va a .retry', async () => {
    const { procesador } = montar();
    const r = await procesador.procesar(
      JSON.stringify(sobre()),
      { cola: 'farmacia.receta-emitida', reintentos: 3 },
      async () => {
        throw new RecetaNoGuardableError();
      },
    );
    expect(r.accion).toBe('DLQ');
  });

  it('RECETA_EN_CONFLICTO: DLQ como REVISION_MANUAL con el código, y queda en evento_procesado', async () => {
    const { procesador, eventos } = montar();
    const s = sobre();
    const r = await procesador.procesar(JSON.stringify(s), opciones, async () => {
      throw new RecetaEnConflictoError();
    });
    expect(r).toMatchObject({
      accion: 'DLQ',
      estado: 'REVISION_MANUAL',
      codigoError: 'RECETA_EN_CONFLICTO',
    });
    expect(eventos.estadoDe(s.eventoId)).toBe('REVISION_MANUAL');
  });

  it('DATOS_INVALIDOS: RECHAZADO + DLQ, no se reclasifica', async () => {
    const { procesador, eventos } = montar();
    const s = sobre();
    const r = await procesador.procesar(JSON.stringify(s), opciones, async () => {
      throw new DatosInvalidosError([{ campo: 'codigo', problema: 'malo' }]);
    });
    expect(r).toMatchObject({ accion: 'DLQ', estado: 'RECHAZADO', codigoError: 'DATOS_INVALIDOS' });
    expect(eventos.estadoDe(s.eventoId)).toBe('RECHAZADO');
  });

  it('un código de M4-007 (LOTE_NO_VALIDO) no se reclasifica en este consumidor', async () => {
    const { procesador } = montar();
    const r = await procesador.procesar(JSON.stringify(sobre()), opciones, async () => {
      throw new LoteNoValidoError();
    });
    expect(r).toMatchObject({ accion: 'DLQ', estado: 'RECHAZADO' });
  });

  it('falla transitoria: a reintento', async () => {
    const { procesador } = montar();
    const r = await procesador.procesar(JSON.stringify(sobre()), opciones, async () => {
      throw new Error('timeout de base de datos');
    });
    expect(r).toMatchObject({ accion: 'REINTENTAR', intento: 1 });
  });
});
