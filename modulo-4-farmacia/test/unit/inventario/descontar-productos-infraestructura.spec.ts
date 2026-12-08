// Feature M4-010
// Acceso a datos Prisma de las salidas por venta con un cliente falso (clínica siempre en el filtro,
// clave natural de la línea, lotes candidatos), la traducción de violaciones permanentes de `mover` y el
// procesador que reclasifica a REVISION_MANUAL. Lo que necesita PostgreSQL real está en test/integration.
import { Prisma } from '@prisma/client';
import { ProcesarEventoService } from '../../../src/application/services/procesar-evento.service';
import { LoteNoValidoError } from '../../../src/domain/errors/lote-no-valido.error';
import { MovimientoNoRegistrableError } from '../../../src/domain/errors/movimiento-no-registrable.error';
import { ProductoNoEncontradoError } from '../../../src/domain/errors/producto-no-encontrado.error';
import {
  CODIGOS_DE_VENTA_PARA_REVISION_MANUAL,
  VentaMostradorRegistradaConsumer,
} from '../../../src/infrastructure/adapters/in/messaging/inventario/venta-mostrador-registrada.consumer';
import { ProcesadorConRevisionManual } from '../../../src/infrastructure/adapters/in/messaging/procesador-con-revision-manual';
import { PrismaMovimientoInventarioRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-movimiento-inventario.repository';
import { PrismaMovimientoVentaRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-movimiento-venta.repository';
import { PrismaSalidaVentaRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-salida-venta.repository';
import {
  esConflictoDeLineaDeOrigen,
  traducirErrorDeMovimiento,
} from '../../../src/infrastructure/adapters/out/persistence/inventario/traduccion-errores-movimiento';
import { MODULO } from '../../../src/infrastructure/config/modulo.config';
import { EventosProcesadosMemoria, TransaccionMemoria } from '../../support/dobles';
import { sobreAtencionFinalizada } from '../../support/sobres';

const CLINICA = 'c0000000-0000-4000-8000-00000000000a';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const PRODUCTO = 'e0000000-0000-4000-8000-000000000001';
const LOTE = 'aa000000-0000-4000-8000-000000000001';
const LINEA = '11000000-0000-4000-8000-000000000001';

describe('PrismaSalidaVentaRepository', () => {
  it('existeSalidaDeLinea: busca por clínica, origen VENTA_MOSTRADOR y línea (sin lote: una línea puede tener varios)', async () => {
    const findFirst = jest.fn().mockResolvedValue({ id: 'x' });
    const r = new PrismaSalidaVentaRepository({ movimientoInventario: { findFirst } } as never);
    expect(await r.existeSalidaDeLinea(CLINICA, LINEA)).toBe(true);
    expect(findFirst).toHaveBeenCalledWith({
      where: { clinicaId: CLINICA, origenTipo: 'VENTA_MOSTRADOR', origenLineaId: LINEA },
      select: { id: true },
    });
    findFirst.mockResolvedValue(null);
    expect(await r.existeSalidaDeLinea(CLINICA, LINEA)).toBe(false);
  });

  it('listarLotesVigentesConExistencia: clínica, sede y producto, sin técnico, con existencia > 0 y que vencen hoy o después', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        id: LOTE,
        clinicaId: CLINICA,
        sedeId: SEDE,
        productoId: PRODUCTO,
        codigoLote: 'L2309A',
        fechaVencimiento: new Date('2027-09-30T00:00:00Z'),
        cantidadDisponible: new Prisma.Decimal('4.5'),
        esTecnico: false,
        creadoEn: new Date('2026-12-01T00:00:00Z'),
      },
    ]);
    const r = new PrismaSalidaVentaRepository({ lote: { findMany } } as never);
    const lotes = await r.listarLotesVigentesConExistencia(CLINICA, SEDE, PRODUCTO, '2026-12-04');
    expect(findMany).toHaveBeenCalledWith({
      where: {
        clinicaId: CLINICA,
        sedeId: SEDE,
        productoId: PRODUCTO,
        esTecnico: false,
        cantidadDisponible: { gt: 0 },
        fechaVencimiento: { gte: new Date('2026-12-04T00:00:00.000Z') },
      },
      orderBy: [{ fechaVencimiento: 'asc' }, { codigoLote: 'asc' }],
    });
    expect(lotes).toHaveLength(1);
    expect(lotes[0]).toMatchObject({
      id: LOTE,
      fechaVencimiento: '2027-09-30',
      cantidadDisponible: '4.50',
    });
  });

  it('un fallo de la base se traduce a un error sin datos internos', async () => {
    const falla = jest.fn().mockRejectedValue(new Error('conexión caída con secreto'));
    const r = new PrismaSalidaVentaRepository({
      movimientoInventario: { findFirst: falla },
      lote: { findMany: falla },
    } as never);
    for (const accion of [
      () => r.existeSalidaDeLinea(CLINICA, LINEA),
      () => r.listarLotesVigentesConExistencia(CLINICA, SEDE, PRODUCTO, '2026-12-04'),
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

const conocido = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError(`${code} con datos internos`, {
    code,
    clientVersion: 'x',
    meta,
  });
const unknownCheck = () =>
  new Prisma.PrismaClientUnknownRequestError(
    'new row for relation "movimiento_inventario" violates check constraint "movimiento_inventario_signo_chk"',
    { clientVersion: 'x' },
  );

describe('Violaciones permanentes al escribir el movimiento (mismo criterio que M4-008)', () => {
  const origen = {
    tipo: 'SALIDA_VENTA' as const,
    origenTipo: 'VENTA_MOSTRADOR' as const,
    origenId: 'f5000000-0000-4000-8000-000000000001',
    origenLineaId: LINEA,
    referencia: 'Venta de mostrador',
    costoUnitario: null,
    ocurridoEn: new Date('2026-12-04T15:20:00Z'),
    registradoPor: null,
  };
  const repo = (create: jest.Mock, update?: jest.Mock) =>
    new PrismaMovimientoVentaRepository({
      lote: {
        update:
          update ?? jest.fn().mockResolvedValue({ cantidadDisponible: new Prisma.Decimal('8') }),
      },
      movimientoInventario: { create },
    } as never);

  const permanentes: Array<[string, () => Error]> = [
    ['P2002 única de otra restricción', () => conocido('P2002', { target: ['id'] })],
    ['P2003 clave foránea', () => conocido('P2003', { field_name: 'lote_id' })],
    ['P2000 valor demasiado largo', () => conocido('P2000', { column_name: 'referencia' })],
    ['P2004 restricción de la base', () => conocido('P2004')],
    ['violación de CHECK sin código P20xx', unknownCheck],
  ];

  it.each(permanentes)(
    '%s al guardar el movimiento: MovimientoNoRegistrableError, sin datos internos',
    async (_n, crear) => {
      const r = repo(jest.fn().mockRejectedValue(crear()));
      const error = await r.mover(CLINICA, SEDE, PRODUCTO, LOTE, '-2.00', origen).then(
        () => null,
        (e: Error) => e,
      );
      expect(error).toBeInstanceOf(MovimientoNoRegistrableError);
      expect((error as MovimientoNoRegistrableError).codigo).toBe('MOVIMIENTO_NO_REGISTRABLE');
      expect(error!.message).not.toContain('datos internos');
      expect(error!.message).not.toContain('movimiento_inventario');
    },
  );

  it('también al actualizar la existencia del lote (valor fuera de rango)', async () => {
    const r = repo(jest.fn(), jest.fn().mockRejectedValue(conocido('P2000')));
    await expect(r.mover(CLINICA, SEDE, PRODUCTO, LOTE, '-2.00', origen)).rejects.toBeInstanceOf(
      MovimientoNoRegistrableError,
    );
  });

  it('la violación de uq_movimiento_origen_linea NO es permanente: es una carrera entre avisos de la misma línea y el reintento la resuelve', async () => {
    for (const target of [
      ['clinica_id', 'origen_tipo', 'origen_linea_id', 'lote_id'],
      'uq_movimiento_origen_linea',
    ]) {
      const error = conocido('P2002', { target });
      expect(esConflictoDeLineaDeOrigen(error)).toBe(true);
      const r = repo(jest.fn().mockRejectedValue(error));
      const resultado = await r.mover(CLINICA, SEDE, PRODUCTO, LOTE, '-2.00', origen).then(
        () => null,
        (e: Error) => e,
      );
      expect(resultado).not.toBeInstanceOf(MovimientoNoRegistrableError);
      expect(resultado!.message).toBe(
        'Falló el acceso a datos de movimientos de inventario (P2002)',
      );
    }
  });

  it('el `mover` compartido de M4-003 no cambió: la misma violación permanente sigue siendo un error simple', async () => {
    const compartido = new PrismaMovimientoInventarioRepository({
      lote: {
        update: jest.fn().mockResolvedValue({ cantidadDisponible: new Prisma.Decimal('8') }),
      },
      movimientoInventario: { create: jest.fn().mockRejectedValue(conocido('P2003')) },
    } as never);
    const error = await compartido.mover(CLINICA, SEDE, PRODUCTO, LOTE, '-2.00', origen).then(
      () => null,
      (e: Error) => e,
    );
    expect(error).not.toBeInstanceOf(MovimientoNoRegistrableError);
    expect(error!.message).toBe('Falló el acceso a datos de movimientos de inventario (P2003)');
  });

  it('una falla transitoria (tiempo de espera, conexión) sigue siendo un error simple que se reintenta', () => {
    for (const error of [conocido('P1008'), conocido('P2034'), new Error('timeout')]) {
      expect(traducirErrorDeMovimiento(error, 'movimientos')).not.toBeInstanceOf(
        MovimientoNoRegistrableError,
      );
    }
  });

  it('un lote que no es de la clínica, sede y producto sigue siendo LOTE_NO_VALIDO (P2025)', async () => {
    const r = repo(jest.fn(), jest.fn().mockRejectedValue(conocido('P2025')));
    await expect(r.mover(CLINICA, SEDE, PRODUCTO, LOTE, '-2.00', origen)).rejects.toBeInstanceOf(
      LoteNoValidoError,
    );
  });
});

describe('VentaMostradorRegistradaConsumer y su procesador', () => {
  function montar() {
    const transaccion = new TransaccionMemoria();
    const eventos = new EventosProcesadosMemoria();
    transaccion.registrar(eventos);
    const procesador = new ProcesadorConRevisionManual(
      new ProcesarEventoService(transaccion, eventos),
      eventos,
      CODIGOS_DE_VENTA_PARA_REVISION_MANUAL,
    );
    return { procesador, eventos };
  }
  const opciones = { cola: 'farmacia.venta-mostrador-registrada', reintentos: 0 };
  const sobre = () => sobreAtencionFinalizada({ tipoEvento: 'VENTA_MOSTRADOR_REGISTRADA' });

  it('la cola y la routing key salen de modulo.config.ts, con M4-010 como feature', () => {
    expect(
      MODULO.colasConsumidas.find((c) => c.tipoEvento === 'VENTA_MOSTRADOR_REGISTRADA'),
    ).toMatchObject({
      feature: 'M4-010',
      cola: 'farmacia.venta-mostrador-registrada',
      routingKey: 'facturacion.venta-mostrador.registrada',
    });
    expect(VentaMostradorRegistradaConsumer.name).toBe('VentaMostradorRegistradaConsumer');
  });

  it('van a revisión manual exactamente: producto o lote desconocido y movimiento que la base rechaza de forma permanente', () => {
    expect([...CODIGOS_DE_VENTA_PARA_REVISION_MANUAL].sort()).toEqual([
      'LOTE_NO_VALIDO',
      'LOTE_OBLIGATORIO',
      'MOVIMIENTO_NO_REGISTRABLE',
      'PRODUCTO_NO_ENCONTRADO',
    ]);
  });

  it.each([
    ['PRODUCTO_NO_ENCONTRADO', () => new ProductoNoEncontradoError()],
    ['MOVIMIENTO_NO_REGISTRABLE', () => new MovimientoNoRegistrableError()],
  ])(
    '%s: DLQ como REVISION_MANUAL (nunca a reintento) y queda en evento_procesado',
    async (codigo, crear) => {
      const { procesador, eventos } = montar();
      const s = sobre();
      const r = await procesador.procesar(JSON.stringify(s), opciones, async () => {
        throw crear();
      });
      expect(r).toMatchObject({ accion: 'DLQ', estado: 'REVISION_MANUAL', codigoError: codigo });
      expect(eventos.estadoDe(s.eventoId)).toBe('REVISION_MANUAL');
    },
  );

  it('un REVISION_MANUAL se puede reprocesar: al reenviarlo con el efecto corregido queda PROCESADO', async () => {
    const { procesador, eventos } = montar();
    const s = sobre();
    await procesador.procesar(JSON.stringify(s), opciones, async () => {
      throw new MovimientoNoRegistrableError();
    });
    const efecto = jest.fn().mockResolvedValue(undefined);
    const r = await procesador.procesar(JSON.stringify(s), opciones, efecto);
    expect(r).toMatchObject({ accion: 'ACK', estado: 'PROCESADO', duplicado: false });
    expect(eventos.estadoDe(s.eventoId)).toBe('PROCESADO');
  });

  it('una falla transitoria sigue yendo a reintento', async () => {
    const { procesador } = montar();
    const r = await procesador.procesar(JSON.stringify(sobre()), opciones, async () => {
      throw new Error('timeout de base de datos');
    });
    expect(r).toMatchObject({ accion: 'REINTENTAR', intento: 1 });
  });
});
