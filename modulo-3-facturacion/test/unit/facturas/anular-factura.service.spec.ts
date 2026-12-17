// Feature M3-014
import { VersionEnConflictoError } from '../../../src/domain/errors/error-dominio';
import { AnularFacturaService } from '../../../src/application/services/facturas/anular-factura.service';
import {
  NotaCredito,
  leerSolicitudAnulacion,
} from '../../../src/domain/model/facturas/nota-credito';
import type { FacturaParaAnular } from '../../../src/domain/model/facturas/nota-credito';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { pacientesSimulados } from '../../support/pacientes';
import { CLINICA_A, SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

const tx: ContextoTransaccion = { __tipo: 'ContextoTransaccion' };
const FACTURA_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NOTA_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const NUEVA_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const TUTOR = '69f36280-ace6-4287-a115-4104d8a03712';
const factura: FacturaParaAnular = {
  facturaId: FACTURA_ID,
  numero: 'FE-7',
  sedeId: SEDE_2,
  estado: 'EMITIDA',
  version: 3,
  origen: 'CUENTA',
  total: '89400.00',
};
const cuerpo = { motivo: 'ERROR_EN_COBRO', observacion: 'Cobro duplicado', version: 3 };

function armar(cambios: Partial<FacturaParaAnular> = {}) {
  const llamadas: string[] = [];
  const registrar =
    <T>(nombre: string, valor: T) =>
    (...args: unknown[]) => {
      llamadas.push(nombre);
      // Todas las operaciones reciben el mismo `tx` como último argumento.
      expect(args[args.length - 1]).toBe(tx);
      return Promise.resolve(valor);
    };
  const notas = {
    tutorDeFactura: jest.fn().mockResolvedValue(TUTOR),
    bloquearFactura: jest.fn(registrar('factura', { ...factura, ...cambios })),
    tienePagosVigentes: jest.fn(registrar('pagos', false)),
    bloquearCargos: jest.fn(
      registrar('cargos', [
        { cargoId: 'c1', tutorId: TUTOR },
        { cargoId: 'c2', tutorId: TUTOR },
      ]),
    ),
    insertar: jest.fn(registrar('insertar', NOTA_ID)),
    marcarAnulada: jest.fn(registrar('marcarAnulada', true)),
    anularLineas: jest.fn(registrar('anularLineas', undefined)),
    liberarCargos: jest.fn(registrar('liberarCargos', 2)),
    descartarCargos: jest.fn(registrar('descartarCargos', 2)),
    enlazarReemplazo: jest.fn(registrar('enlazarReemplazo', undefined)),
    deFactura: jest.fn(),
    reemplazaA: jest.fn(),
  };
  const tarifas = { verificarPuedeFacturar: jest.fn(registrar('siembra', undefined)) };
  const numeracion = {
    siguiente: jest.fn(registrar('numeracion', { resolucionId: 'r1', prefijo: 'NC', numero: 4 })),
  };
  const emision = {
    emitir: jest.fn(registrar('emision', { facturaId: NUEVA_ID, numero: 'FE-8' })),
  };
  const efecto = { ejecutar: jest.fn(registrar('efecto', undefined)) };
  const pacientes = pacientesSimulados();
  const contexto = {
    clinicaId: () => CLINICA_A,
    obtener: () => ({ usuarioId: USUARIO_1, zonaHoraria: 'America/Bogota', sedeActiva: SEDE_1 }),
  };
  const servicio = new AnularFacturaService(
    contexto as never,
    { ejecutar: (trabajo: (t: ContextoTransaccion) => Promise<unknown>) => trabajo(tx) } as never,
    pacientes,
    notas,
    tarifas,
    numeracion,
    emision as never,
    [efecto as never],
    { ahora: () => new Date('2027-01-02T15:00:00Z') },
  );
  return { servicio, llamadas, notas, tarifas, numeracion, emision, efecto, pacientes };
}

describe('orden de bloqueos y de escritura', () => {
  it('sin refacturar: factura, cargos, numeración de la nota, escritura y efecto; sin siembra', async () => {
    const { servicio, llamadas, tarifas } = armar();
    await servicio.anular(FACTURA_ID, cuerpo);
    expect(llamadas).toEqual([
      'factura',
      'pagos',
      'cargos',
      'numeracion',
      'insertar',
      'marcarAnulada',
      'anularLineas',
      'liberarCargos',
      'efecto',
    ]);
    expect(tarifas.verificarPuedeFacturar).not.toHaveBeenCalled();
  });

  it('refacturando: factura, siembra, cargos y numeración de la nota, y luego la emisión nueva', async () => {
    const { servicio, llamadas, emision, pacientes } = armar();
    const respuesta = await servicio.anular(FACTURA_ID, {
      ...cuerpo,
      refacturar: { adquiriente: { tipo: 'TUTOR' } },
    });
    expect(llamadas).toEqual([
      'factura',
      'pagos',
      'siembra',
      'cargos',
      'numeracion',
      'insertar',
      'marcarAnulada',
      'anularLineas',
      'liberarCargos',
      'emision',
      'enlazarReemplazo',
      'efecto',
    ]);
    expect(respuesta).toEqual({
      notaCreditoId: NOTA_ID,
      numero: 'NC-4',
      facturaReemplazo: { facturaId: NUEVA_ID, numero: 'FE-8' },
    });
    // Los cargos van ordenados como los bloqueó el acceso a datos; la factura nueva sale de la sede
    // de la factura anulada, no de la sede activa.
    expect(emision.emitir).toHaveBeenCalledWith(
      expect.objectContaining({
        sedeId: SEDE_2,
        cargoIds: ['c1', 'c2'],
        tutorId: TUTOR,
        adquiriente: expect.objectContaining({ tipo: 'TUTOR', tutorId: TUTOR }),
      }),
      tx,
    );
    expect(pacientes.obtenerTutor).toHaveBeenCalledWith(TUTOR);
  });

  it('la nota crédito lleva la sede activa, el total de la factura y el consecutivo de su numeración', async () => {
    const { servicio, notas, numeracion } = armar();
    await servicio.anular(FACTURA_ID, cuerpo);
    expect(numeracion.siguiente).toHaveBeenCalledWith(CLINICA_A, 'NOTA_CREDITO', '2027-01-02', tx);
    expect(notas.insertar).toHaveBeenCalledWith(
      expect.objectContaining({
        sedeId: SEDE_1,
        numero: 'NC-4',
        consecutivo: 4,
        total: '89400.00',
        cargosLiberados: true,
        emitidaPor: USUARIO_1,
      }),
      tx,
    );
  });
});

describe('reglas', () => {
  it('con pagos vigentes no escribe nada ni consume numeración', async () => {
    const { servicio, notas, numeracion } = armar();
    notas.tienePagosVigentes.mockResolvedValue(true);
    await expect(servicio.anular(FACTURA_ID, cuerpo)).rejects.toMatchObject({
      codigo: 'FACTURA_CON_PAGOS',
    });
    expect(numeracion.siguiente).not.toHaveBeenCalled();
    expect(notas.insertar).not.toHaveBeenCalled();
  });

  it('una factura anulada se rechaza antes que la versión', async () => {
    const { servicio } = armar({ estado: 'ANULADA' });
    await expect(servicio.anular(FACTURA_ID, { ...cuerpo, version: 99 })).rejects.toMatchObject({
      codigo: 'FACTURA_ANULADA',
    });
  });

  it('una versión distinta da VERSION_EN_CONFLICTO', async () => {
    const { servicio } = armar();
    await expect(servicio.anular(FACTURA_ID, { ...cuerpo, version: 2 })).rejects.toBeInstanceOf(
      VersionEnConflictoError,
    );
  });

  it('una venta de mostrador descarta los cargos aunque se pida liberarlos y no se refactura', async () => {
    const { servicio, notas, tarifas } = armar({ origen: 'VENTA_MOSTRADOR' });
    await servicio.anular(FACTURA_ID, { ...cuerpo, liberarCargos: true });
    expect(notas.liberarCargos).not.toHaveBeenCalled();
    expect(notas.descartarCargos).toHaveBeenCalledWith(
      CLINICA_A,
      ['c1', 'c2'],
      'Anulación de la factura FE-7: Cobro duplicado',
      USUARIO_1,
      tx,
    );
    await expect(
      servicio.anular(FACTURA_ID, { ...cuerpo, refacturar: { adquiriente: { tipo: 'TUTOR' } } }),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
    expect(tarifas.verificarPuedeFacturar).not.toHaveBeenCalled();
  });

  it('si los cargos cambiados no son todos los de la factura, se revierte con VERSION_EN_CONFLICTO', async () => {
    const { servicio, notas } = armar();
    notas.liberarCargos.mockResolvedValue(1);
    await expect(servicio.anular(FACTURA_ID, cuerpo)).rejects.toBeInstanceOf(
      VersionEnConflictoError,
    );
  });

  it('un identificador que no es UUID da FACTURA_NO_ENCONTRADA sin tocar la base', async () => {
    const { servicio, notas } = armar();
    await expect(servicio.anular('nada', cuerpo)).rejects.toMatchObject({
      codigo: 'FACTURA_NO_ENCONTRADA',
    });
    expect(notas.bloquearFactura).not.toHaveBeenCalled();
  });

  it('valida el cuerpo antes de consultar a M1', async () => {
    const { servicio, pacientes } = armar();
    await expect(
      servicio.anular(FACTURA_ID, { ...cuerpo, observacion: 'corta', refacturar: {} }),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
    expect(pacientes.obtenerTutor).not.toHaveBeenCalled();
  });
});

describe('dominio', () => {
  it('liberaCargos y emitir', () => {
    expect(NotaCredito.liberaCargos({ origen: 'CUENTA' }, true)).toBe(true);
    expect(NotaCredito.liberaCargos({ origen: 'CUENTA' }, false)).toBe(false);
    expect(NotaCredito.liberaCargos({ origen: 'VENTA_MOSTRADOR' }, true)).toBe(false);
  });
  it('la solicitud recorta la observación y la cuenta en puntos de código', () => {
    expect(
      leerSolicitudAnulacion({ ...cuerpo, observacion: '  ' + '🐶'.repeat(10) + ' ' }).observacion,
    ).toBe('🐶'.repeat(10));
    expect(() => leerSolicitudAnulacion({ ...cuerpo, observacion: '🐶'.repeat(9) })).toThrow();
  });
});
