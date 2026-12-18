// Feature M3-004
import { RegistrarCargosDeLaAtencionService } from '../../../src/application/services/cargos/registrar-cargos-de-la-atencion.service';
import { RecargosService } from '../../../src/application/services/configuracion/recargos.service';
import { SobreEventoInvalidoError } from '../../../src/domain/errors/error-dominio';
import type { Cargo } from '../../../src/domain/model/cargos/cargo';
import { validarRegla } from '../../../src/domain/model/configuracion/regla-recargo';
import { aDecimal } from '../../../src/domain/model/shared/decimal-texto';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { leerAtencion } from '../../../src/infrastructure/adapters/in/messaging/cargos/leer-atencion';
import { avisoAtencion } from '../../support/atencion-finalizada';
import { TransaccionMemoria } from '../../support/dobles';
import { NOCHE, recargosEnMemoria } from '../../support/recargos';

const tx: ContextoTransaccion = { __tipo: 'ContextoTransaccion' };
const otraLinea = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const nocturno = { tipo: 'NOCTURNO' as const, porcentaje: aDecimal('30') };

describe('Validación de la atención', () => {
  it.each([
    ['moduloOrigen', 'AGENDA'],
    ['version', 2],
    ['datos.atencionId', 'x'],
    ['datos.sedeId', null],
    ['datos.tipo', 'OTRA'],
    ['datos.hospitalizacionId', 'x'],
    // `hospitalizacionId` ausente ya no se rechaza: es opcional en el contrato (test/unit/cargos/leer-atencion.spec.ts).
    ['datos.mascota', null],
    ['datos.tutor', []],
    ['datos.mascota.mascotaId', 'x'],
    ['datos.tutor.tutorId', 123],
    ['datos.mascota.nombre', '  '],
    ['datos.tutor.nombre', null],
    ['datos.tutor.numeroDocumento', '  '],
    ['datos.tutor.tipoDocumento', 'TI'],
    ['datos.iniciadaEn', '2026-12-01T22:55:00'],
    ['datos.iniciadaEn', '2026-02-30T22:55:00Z'],
    ['datos.servicios', []],
    ['datos.servicios', {}],
    ['datos.insumos', null],
    ['datos.servicios.0', null],
    ['datos.insumos.0', false],
    ['datos.servicios.0.codigo', ' '],
    ['datos.servicios.0.categoriaServicio', 'OTRA'],
    // Carácter nulo en cada campo de texto: PostgreSQL no lo guarda.
    ['datos.mascota.nombre', 'Lu\u0000na'],
    ['datos.tutor.nombre', '\u0000'],
    ['datos.tutor.numeroDocumento', '1082\u0000345678'],
    ['datos.servicios.0.codigo', 'URG\u0000-001'],
    ['datos.insumos.0.facturable', 'true'],
    ['datos.insumos.0.facturable', 1],
    ['datos.insumos.0.facturable', undefined],
  ] as const)('rechaza %s con %p', (ruta, valor) => {
    const aviso = avisoAtencion();
    const campos = ruta.split('.');
    const ultimo = campos.pop()!;
    let objeto: Record<string, unknown> = aviso;
    for (const campo of campos) objeto = objeto[campo] as Record<string, unknown>;
    objeto[ultimo] = valor;
    expect(() => leerAtencion(aviso)).toThrow(SobreEventoInvalidoError);
  });

  describe.each(['servicios', 'insumos'] as const)('%s', (coleccion) => {
    it.each([
      ['lineaId', 'x'],
      ['nombre', '  '],
      ['nombre', 'Consulta\u0000'],
      ['categoriaImpuesto', 'OTRO'],
      ['cantidad', 1],
      ['cantidad', '0'],
      ['cantidad', '-1'],
      ['cantidad', '1.001'],
      ['cantidad', '100000000'],
      ['cantidad', '1e2'],
      ['precioBase', 0],
      ['precioBase', '-0.01'],
      ['precioBase', '0.005'],
      ['precioBase', '10000000000'],
    ] as const)('rechaza %s con %p', (campo, valor) => {
      const aviso = avisoAtencion();
      Object.assign(aviso.datos[coleccion][0], { [campo]: valor });
      expect(() => leerAtencion(aviso)).toThrow(SobreEventoInvalidoError);
    });
  });
  it('Evolución exige hospitalización y las demás atenciones la excluyen', () => {
    const aviso = avisoAtencion();
    aviso.datos.tipo = 'EVOLUCION';
    expect(() => leerAtencion(aviso)).toThrow(SobreEventoInvalidoError);
    aviso.datos.hospitalizacionId = otraLinea;
    expect(leerAtencion(aviso).hospitalizacionId).toBe(otraLinea);
    aviso.datos.tipo = 'CONTROL';
    expect(() => leerAtencion(aviso)).toThrow(SobreEventoInvalidoError);
  });
  it('rechaza líneas repetidas incluso entre colecciones y en insumos incluidos', () => {
    const aviso = avisoAtencion();
    const { servicios, insumos } = aviso.datos;
    servicios.push({ ...servicios[0] });
    expect(() => leerAtencion(aviso)).toThrow(SobreEventoInvalidoError);
    servicios.pop();
    insumos[0].facturable = false;
    servicios[0].lineaId = otraLinea;
    insumos[0].lineaId = otraLinea.toUpperCase();
    expect(() => leerAtencion(aviso)).toThrow(SobreEventoInvalidoError);
  });
  it('conserva textos, acepta los límites y omite los campos ajenos al cobro', () => {
    const aviso = avisoAtencion();
    Object.assign(aviso.datos, { citaId: 0, finalizadaEn: null, veterinario: null });
    Object.assign(aviso.datos.mascota, { nombre: ' Luna ', especieCodigo: null, tamano: 1 });
    Object.assign(aviso.datos.servicios[0], {
      servicioId: null,
      codigo: ' URG ',
      cantidad: '99999999.99',
      precioBase: '9999999999.99',
    });
    Object.assign(aviso.datos.insumos[0], {
      productoId: 0,
      loteId: 0,
      codigoLote: 0,
      unidad: 0,
      precioBase: '0',
    });
    const atencion = leerAtencion(aviso);
    expect(atencion.mascota.nombre).toBe(' Luna ');
    expect(atencion.servicios[0].codigo).toBe(' URG ');
    expect(atencion.insumos[0].precioBase).toBe('0');
    aviso.datos.insumos = [];
    expect(leerAtencion(aviso).insumos).toEqual([]);
  });
});

describe('Registrar cargos de la atención', () => {
  function preparar() {
    const insertar = jest.fn(async (_cargos: readonly Cargo[], _tx: ContextoTransaccion) => {});
    const recargo = jest.fn().mockResolvedValue(nocturno);
    const servicio = new RegistrarCargosDeLaAtencionService({ insertar }, { recargo });
    return { insertar, recargo, servicio, atencion: leerAtencion(avisoAtencion()) };
  }
  it.each([
    ['1', '95000.00', '28500.00'],
    ['2', '95000.00', '57000.00'],
    ['1', '0.15', '0.05'],
  ])(
    'Recargo de la línea con cantidad %s y precio %s da %s (ROUND_HALF_UP)',
    async (cantidad, precioBase, valor) => {
      const { insertar, servicio, atencion } = preparar();
      Object.assign(atencion.servicios[0], { cantidad, precioBase });
      await servicio.registrar(atencion, tx);
      expect(insertar.mock.calls[0][0][0]).toMatchObject({
        cantidad,
        precioUnitario: precioBase,
        recargoTipo: 'NOCTURNO',
        recargoPorcentaje: '30.00',
        recargoValor: valor,
      });
    },
  );
  it('el insumo no lleva recargo y se comparte la transacción del inbox', async () => {
    const { insertar, recargo, servicio, atencion } = preparar();
    await servicio.registrar(atencion, tx);
    expect(recargo).toHaveBeenCalledTimes(1);
    expect(recargo).toHaveBeenCalledWith(
      atencion.clinicaId,
      'URGENCIA',
      new Date('2026-12-02T03:55:00Z'),
      'America/Bogota',
      tx,
    );
    expect(insertar).toHaveBeenCalledTimes(1);
    expect(insertar.mock.calls[0][1]).toBe(tx);
    expect(insertar.mock.calls[0][0][1]).toMatchObject({
      tipo: 'PRODUCTO',
      categoriaServicio: null,
      recargoTipo: null,
      recargoPorcentaje: null,
      recargoValor: null,
    });
  });
  it('Insumo no facturable no genera cargo', async () => {
    const { insertar, servicio, atencion } = preparar();
    atencion.insumos[0].facturable = false;
    await servicio.registrar(atencion, tx);
    expect(insertar.mock.calls[0][0]).toEqual([expect.objectContaining({ tipo: 'SERVICIO' })]);
  });
  it('Evolución agrupa todas las líneas y las ordena por origen_linea en un lote', async () => {
    const { insertar, recargo, servicio, atencion } = preparar();
    atencion.hospitalizacionId = otraLinea;
    atencion.servicios.unshift({ ...atencion.servicios[0], lineaId: otraLinea });
    await servicio.registrar(atencion, tx);
    const filas = insertar.mock.calls[0][0];
    expect(filas.map((f) => f.origenLinea)).toEqual([
      atencion.servicios[1].lineaId,
      atencion.insumos[0].lineaId,
      otraLinea,
    ]);
    expect(filas.every((f) => f.hospitalizacionId === otraLinea)).toBe(true);
    expect(recargo).toHaveBeenCalledTimes(1);
  });
  it('T017 usa la zona del sobre para el mismo instante y la categoría de cada servicio', async () => {
    const { insertar, atencion } = preparar();
    const { reglas, calendario } = recargosEnMemoria();
    await reglas.crear(
      { clinicaId: atencion.clinicaId, usuarioId: otraLinea },
      validarRegla('NOCTURNO', NOCHE),
      tx,
    );
    const servicio = new RegistrarCargosDeLaAtencionService(
      { insertar },
      new RecargosService(reglas, calendario, new TransaccionMemoria()),
    );
    atencion.servicios.push({
      ...atencion.servicios[0],
      lineaId: otraLinea,
      categoriaServicio: 'CIRUGIA',
    });
    await servicio.registrar(atencion, tx);
    await servicio.registrar({ ...atencion, zonaHoraria: 'Asia/Tokyo' }, tx);
    expect(insertar.mock.calls.map(([filas]) => filas.map((f) => f.recargoValor))).toEqual([
      ['28500.00', null, null],
      [null, null, null],
    ]);
  });
  describe('Importe máximo de la línea (numeric(12,2))', () => {
    const cien = { tipo: 'NOCTURNO' as const, porcentaje: aDecimal('100') };
    const cincuenta = { tipo: 'NOCTURNO' as const, porcentaje: aDecimal('50') };
    it.each([
      ['servicio de 6000000000.00 × 2 con 100 % de recargo', 'servicios', '6000000000.00', cien],
      ['servicio de 6000000000.00 × 2 sin recargo', 'servicios', '6000000000.00', null],
      ['insumo de 6000000000.00 × 2', 'insumos', '6000000000.00', null],
      ['servicio de 5000000000.00 × 1 con 100 % de recargo', 'servicios', '5000000000.00', cien],
    ] as const)('rechaza el %s antes de insertar', async (_caso, coleccion, precio, recargoDe) => {
      const { insertar, recargo, servicio, atencion } = preparar();
      recargo.mockResolvedValue(recargoDe);
      const cantidad = precio === '5000000000.00' ? '1' : '2';
      Object.assign(atencion[coleccion][0], { cantidad, precioBase: precio });
      const lineaId = atencion[coleccion][0].lineaId;
      const error = await servicio.registrar(atencion, tx).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(SobreEventoInvalidoError);
      expect((error as Error).message).toBe(
        `La línea ${lineaId} excede el importe máximo permitido.`,
      );
      expect(insertar).not.toHaveBeenCalled();
    });
    it('una línea que se desborda deja sin cargos a las demás del mismo aviso', async () => {
      const { insertar, servicio, atencion } = preparar();
      Object.assign(atencion.insumos[0], { cantidad: '2', precioBase: '6000000000.00' });
      await expect(servicio.registrar(atencion, tx)).rejects.toThrow(SobreEventoInvalidoError);
      expect(insertar).not.toHaveBeenCalled();
    });
    it.each([
      ['servicio sin recargo', 'servicios', '9999999999.99', '1', null, null],
      ['insumo', 'insumos', '9999999999.99', '1', null, null],
      ['insumo con cantidad 3', 'insumos', '3333333333.33', '3', null, null],
      [
        'servicio con 50 % de recargo',
        'servicios',
        '6666666666.66',
        '1',
        cincuenta,
        '3333333333.33',
      ],
    ] as const)(
      'acepta el límite exacto de 9999999999.99 en el %s',
      async (_caso, coleccion, precio, cantidad, recargoDe, valor) => {
        const { insertar, recargo, servicio, atencion } = preparar();
        recargo.mockResolvedValue(recargoDe);
        Object.assign(atencion[coleccion][0], { cantidad, precioBase: precio });
        await servicio.registrar(atencion, tx);
        const filas = insertar.mock.calls[0][0];
        expect(filas).toHaveLength(2);
        const fila = filas.find((f) => f.origenLinea === atencion[coleccion][0].lineaId);
        expect(fila).toMatchObject({ precioUnitario: precio, recargoValor: valor });
      },
    );
  });
  it('propaga un fallo transitorio sin guardar cargos parciales', async () => {
    const { insertar, recargo, servicio, atencion } = preparar();
    recargo.mockRejectedValueOnce(new Error('Sin conexión'));
    await expect(servicio.registrar(atencion, tx)).rejects.toThrow('Sin conexión');
    expect(insertar).not.toHaveBeenCalled();
  });
});
