// Feature M4-007
// Acceso a datos Prisma de las salidas por atención con un cliente falso (clínica siempre en el filtro,
// clave natural de la línea, lote técnico) y el procesador que reclasifica a REVISION_MANUAL. Lo que
// necesita PostgreSQL real está en test/integration.
import { Prisma } from '@prisma/client';
import { LoteNoValidoError } from '../../../src/domain/errors/lote-no-valido.error';
import { ProcesarEventoService } from '../../../src/application/services/procesar-evento.service';
import { PrismaSalidaAtencionRepository } from '../../../src/infrastructure/adapters/out/persistence/inventario/prisma-salida-atencion.repository';
import {
  CODIGOS_PARA_REVISION_MANUAL,
  ProcesadorConRevisionManual,
} from '../../../src/infrastructure/adapters/in/messaging/procesador-con-revision-manual';
import { EventosProcesadosMemoria, TransaccionMemoria } from '../../support/dobles';
import { sobreAtencionFinalizada } from '../../support/sobres';

const CLINICA = 'c0000000-0000-4000-8000-00000000000a';
const SEDE = 'a1111111-1111-4111-8111-111111111111';
const PRODUCTO = 'e0000000-0000-4000-8000-000000000001';
const LINEA = '11000000-0000-4000-8000-000000000001';

describe('PrismaSalidaAtencionRepository', () => {
  it('existeSalidaDeLinea: busca por clínica, origen ATENCION y línea', async () => {
    const findFirst = jest.fn().mockResolvedValue({ id: 'x' });
    const r = new PrismaSalidaAtencionRepository({ movimientoInventario: { findFirst } } as never);
    expect(await r.existeSalidaDeLinea(CLINICA, LINEA)).toBe(true);
    expect(findFirst).toHaveBeenCalledWith({
      where: { clinicaId: CLINICA, origenTipo: 'ATENCION', origenLineaId: LINEA },
      select: { id: true },
    });
    findFirst.mockResolvedValue(null);
    expect(await r.existeSalidaDeLinea(CLINICA, LINEA)).toBe(false);
  });

  it('buscarLoteTecnico: filtra por clínica, sede, producto y el código SIN-LOTE; devuelve el lote con su saldo como texto', async () => {
    const findFirst = jest.fn().mockResolvedValue({
      id: 'aa000000-0000-4000-8000-000000000001',
      clinicaId: CLINICA,
      sedeId: SEDE,
      productoId: PRODUCTO,
      codigoLote: 'SIN-LOTE',
      fechaVencimiento: null,
      cantidadDisponible: new Prisma.Decimal('-2'),
      esTecnico: true,
      creadoEn: new Date('2026-12-01T00:00:00Z'),
    });
    const r = new PrismaSalidaAtencionRepository({ lote: { findFirst } } as never);
    const lote = await r.buscarLoteTecnico(CLINICA, SEDE, PRODUCTO);
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        clinicaId: CLINICA,
        sedeId: SEDE,
        productoId: PRODUCTO,
        esTecnico: true,
        codigoLote: 'SIN-LOTE',
      },
    });
    expect(lote).toMatchObject({ esTecnico: true, cantidadDisponible: '-2.00' });
    findFirst.mockResolvedValue(null);
    expect(await r.buscarLoteTecnico(CLINICA, SEDE, PRODUCTO)).toBeNull();
  });

  it('un fallo de la base se traduce a un error sin datos internos', async () => {
    const findFirst = jest.fn().mockRejectedValue(new Error('conexión caída con secreto'));
    const r = new PrismaSalidaAtencionRepository({
      movimientoInventario: { findFirst },
      lote: { findFirst },
    } as never);
    for (const accion of [
      () => r.existeSalidaDeLinea(CLINICA, LINEA),
      () => r.buscarLoteTecnico(CLINICA, SEDE, PRODUCTO),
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

describe('ProcesadorConRevisionManual', () => {
  function montar() {
    const transaccion = new TransaccionMemoria();
    const eventos = new EventosProcesadosMemoria();
    transaccion.registrar(eventos);
    const procesador = new ProcesadorConRevisionManual(
      new ProcesarEventoService(transaccion, eventos),
      eventos,
    );
    return { procesador, eventos };
  }
  const opciones = { cola: 'farmacia.atencion-finalizada', reintentos: 0 };

  it('los códigos de referencia desconocida son exactamente los que el plan manda a revisión manual', () => {
    expect([...CODIGOS_PARA_REVISION_MANUAL].sort()).toEqual([
      'LOTE_NO_VALIDO',
      'LOTE_OBLIGATORIO',
      'PRODUCTO_NO_ENCONTRADO',
    ]);
  });

  it('LOTE_NO_VALIDO: DLQ como REVISION_MANUAL con el código de error, y queda en evento_procesado', async () => {
    const { procesador, eventos } = montar();
    const sobre = sobreAtencionFinalizada({ tipoEvento: 'ATENCION_FINALIZADA' });
    const r = await procesador.procesar(JSON.stringify(sobre), opciones, async () => {
      throw new LoteNoValidoError();
    });
    expect(r).toMatchObject({
      accion: 'DLQ',
      estado: 'REVISION_MANUAL',
      codigoError: 'LOTE_NO_VALIDO',
    });
    expect(eventos.estadoDe(sobre.eventoId)).toBe('REVISION_MANUAL');
  });

  it('un REVISION_MANUAL se puede reprocesar: al reenviarlo con el efecto corregido queda PROCESADO', async () => {
    const { procesador, eventos } = montar();
    const sobre = sobreAtencionFinalizada();
    await procesador.procesar(JSON.stringify(sobre), opciones, async () => {
      throw new LoteNoValidoError();
    });
    const efecto = jest.fn().mockResolvedValue(undefined);
    const r = await procesador.procesar(JSON.stringify(sobre), opciones, efecto);
    expect(r).toMatchObject({ accion: 'ACK', estado: 'PROCESADO', duplicado: false });
    expect(efecto).toHaveBeenCalledTimes(1);
    expect(eventos.estadoDe(sobre.eventoId)).toBe('PROCESADO');
  });

  it('un sobre inválido sigue siendo RECHAZADO (no se reclasifica)', async () => {
    const { procesador } = montar();
    const { clinicaId: _omitida, ...sinClinica } = sobreAtencionFinalizada();
    const r = await procesador.procesar(JSON.stringify(sinClinica), opciones, jest.fn());
    expect(r).toMatchObject({ accion: 'DLQ', estado: 'RECHAZADO', codigoError: 'SOBRE_INVALIDO' });
  });

  it('una falla transitoria sigue yendo a reintento', async () => {
    const { procesador } = montar();
    const r = await procesador.procesar(
      JSON.stringify(sobreAtencionFinalizada()),
      opciones,
      async () => {
        throw new Error('timeout de base de datos');
      },
    );
    expect(r).toMatchObject({ accion: 'REINTENTAR', intento: 1 });
  });
});
