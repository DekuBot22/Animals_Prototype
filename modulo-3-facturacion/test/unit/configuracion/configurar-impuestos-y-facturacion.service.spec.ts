// Feature M3-001
import { ConfigurarImpuestosYFacturacionService } from '../../../src/application/services/configuracion/configurar-impuestos-y-facturacion.service';
import { NumeracionService } from '../../../src/application/services/configuracion/numeracion.service';
import { TarifasImpuestoService } from '../../../src/application/services/configuracion/tarifas-impuesto.service';
import { Nit } from '../../../src/domain/model/configuracion/nit';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { PrismaResolucionNumeracionRepository } from '../../../src/infrastructure/adapters/out/persistence/configuracion/prisma-resolucion-numeracion.repository';
import type { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  conClinica,
  datosFiscalesEnMemoria,
  EMISOR,
  FACTURA,
  HOY,
  relojFijo,
} from '../../support/configuracion-fiscal';
import { CLINICA_A } from '../../support/tokens';

const preparar = () => {
  const {
    accesoEmisor,
    accesoTarifa,
    accesoNumeracion,
    transaccion,
    tarifas: filasTarifa,
  } = datosFiscalesEnMemoria();
  const contexto = new ContextoPeticionService();
  const reloj = { ahora: relojFijo };
  const admin = new ConfigurarImpuestosYFacturacionService(
    contexto,
    accesoEmisor,
    accesoTarifa,
    accesoNumeracion,
    transaccion,
    reloj,
  );
  const tarifas = new TarifasImpuestoService(
    contexto,
    accesoEmisor,
    accesoTarifa,
    accesoNumeracion,
    transaccion,
    reloj,
  );
  const numeracion = new NumeracionService(accesoNumeracion, contexto);
  return {
    admin,
    tarifas,
    numeracion,
    transaccion,
    contexto,
    accesoEmisor,
    accesoTarifa,
    accesoNumeracion,
    filasTarifa,
  };
};

describe('NIT módulo 11 de la DIAN', () => {
  it.each([
    ['800197268', '4'],
    ['890903938', '8'],
    ['899999068', '1'],
    ['860034313', '7'],
    ['1', '8'],
  ])('valida %s-%s y rechaza un dígito distinto', (numero, digito) => {
    expect(new Nit(numero, digito).digitoVerificacion).toBe(digito);
    expect(() => new Nit(numero, String((Number(digito) + 1) % 10))).toThrow(
      'El NIT o su dígito de verificación no son válidos.',
    );
  });
  it.each([
    ['', '4'],
    ['800.197.268', '4'],
    ['1234567890123456', '4'],
    ['000000000000001', '8'],
    ['800197268', '44'],
  ])('rechaza la forma %s-%s', (numero, digito) => {
    expect(() => new Nit(numero, digito)).toThrow(
      expect.objectContaining({ codigo: 'NIT_INVALIDO' }),
    );
  });
});

it('SC-001: exige emisor, Factura vigente con disponibilidad y ambas tarifas', async () => {
  const { admin, tarifas, numeracion, transaccion, contexto, accesoTarifa } = preparar();
  const verificar = () => tarifas.verificarPuedeFacturar(CLINICA_A);
  await conClinica(contexto, async () => {
    await expect(verificar()).rejects.toMatchObject({ codigo: 'CONFIGURACION_FISCAL_INCOMPLETA' });
    await expect(tarifas.porcentaje(CLINICA_A, 'GENERAL', HOY)).rejects.toMatchObject({
      codigo: 'CONFIGURACION_FISCAL_INCOMPLETA',
    });
    await admin.guardarEmisor(EMISOR);
    await expect(verificar()).rejects.toMatchObject({ codigo: 'CONFIGURACION_FISCAL_INCOMPLETA' });
    await admin.registrarNumeracion({ ...FACTURA, rangoHasta: 1 });
    const vigente = accesoTarifa.vigente.bind(accesoTarifa);
    const lectura = jest
      .spyOn(accesoTarifa, 'vigente')
      .mockImplementation((...args) =>
        args[1] === 'REDUCIDA' ? Promise.resolve(null) : vigente(...args),
      );
    await expect(verificar()).rejects.toMatchObject({ codigo: 'CONFIGURACION_FISCAL_INCOMPLETA' });
    lectura.mockRestore();
    await expect(verificar()).resolves.toBeUndefined();
    await transaccion.ejecutar((tx) => numeracion.siguiente(CLINICA_A, 'FACTURA', HOY, tx));
    await expect(verificar()).rejects.toMatchObject({ codigo: 'CONFIGURACION_FISCAL_INCOMPLETA' });
  });
});

it('SC-001: al activar facturación electrónica exige clave técnica en la numeración activa de Factura', async () => {
  const { admin, tarifas, contexto } = preparar();
  await conClinica(contexto, async () => {
    await admin.guardarEmisor(EMISOR);
    await admin.registrarNumeracion(FACTURA);
    await expect(tarifas.verificarPuedeFacturar(CLINICA_A)).resolves.toBeUndefined();
    await admin.guardarEmisor({ ...EMISOR, facturacionElectronicaActiva: true }, 1);
    await expect(tarifas.verificarPuedeFacturar(CLINICA_A)).rejects.toMatchObject({
      codigo: 'CONFIGURACION_FISCAL_INCOMPLETA',
    });
    await admin.registrarNumeracion({ ...FACTURA, prefijo: 'FB', claveTecnica: 'CLAVE-DE-PRUEBA' });
    await expect(tarifas.verificarPuedeFacturar(CLINICA_A)).resolves.toBeUndefined();
  });
});

it.each(['del llamador', 'propia'] as const)(
  'porcentaje y verificarPuedeFacturar usan transacción %s; porcentaje siembra al primer uso',
  async (modo) => {
    const {
      admin,
      tarifas,
      contexto,
      transaccion,
      accesoEmisor,
      accesoTarifa,
      accesoNumeracion,
      filasTarifa,
    } = preparar();
    await conClinica(contexto, async () => {
      await admin.guardarEmisor(EMISOR);
      await admin.registrarNumeracion(FACTURA);
      const abrir = jest.spyOn(transaccion, 'ejecutar');
      const sembrar = jest.spyOn(accesoTarifa, 'sembrar');
      const emisor = jest.spyOn(accesoEmisor, 'buscar');
      const vigente = jest.spyOn(accesoTarifa, 'vigente');
      const activa = jest.spyOn(accesoNumeracion, 'activa');
      const delLlamador: ContextoTransaccion | undefined =
        modo === 'del llamador' ? { __tipo: 'ContextoTransaccion' } : undefined;
      expect(filasTarifa.has(CLINICA_A)).toBe(false);
      expect((await tarifas.porcentaje(CLINICA_A, 'GENERAL', HOY, delLlamador)).toFixed(2)).toBe(
        '19.00',
      );
      expect(filasTarifa.get(CLINICA_A)).toEqual([
        { categoria: 'GENERAL', porcentaje: '19.00', vigenteDesde: HOY },
        { categoria: 'REDUCIDA', porcentaje: '5.00', vigenteDesde: HOY },
      ]);
      await expect(tarifas.verificarPuedeFacturar(CLINICA_A, delLlamador)).resolves.toBeUndefined();
      expect(abrir).toHaveBeenCalledTimes(delLlamador ? 0 : 2);
      expect(sembrar).toHaveBeenCalledTimes(2);
      const [, , txPorcentaje] = sembrar.mock.calls[0];
      const [, , txVerificacion] = sembrar.mock.calls[1];
      if (delLlamador) {
        expect(txPorcentaje).toBe(delLlamador);
        expect(txVerificacion).toBe(delLlamador);
      } else {
        expect(txPorcentaje).toBeDefined();
        expect(txVerificacion).toBeDefined();
        expect(txPorcentaje).not.toBe(txVerificacion);
      }
      expect(emisor.mock.calls[0][1]).toBe(txPorcentaje);
      expect(emisor.mock.calls[1][1]).toBe(txVerificacion);
      expect(vigente.mock.calls[0][3]).toBe(txPorcentaje);
      expect(vigente.mock.calls[1][3]).toBe(txVerificacion);
      expect(vigente.mock.calls[2][3]).toBe(txVerificacion);
      expect(activa.mock.calls[0][2]).toBe(txVerificacion);
    });
  },
);

it('bloquearActiva devuelve SIN_RESOLUCION_VIGENTE al agotar tres intentos', async () => {
  const reemplazada = [{ id: 'reemplazada', activa: false }];
  const consultar = jest
    .fn()
    .mockResolvedValue([])
    .mockResolvedValueOnce(reemplazada)
    .mockResolvedValueOnce(reemplazada)
    .mockResolvedValueOnce(reemplazada);
  const tx = { __tipo: 'ContextoTransaccion' as const, $queryRaw: consultar };
  const acceso = new PrismaResolucionNumeracionRepository({} as PrismaService);
  await expect(acceso.bloquearActiva(CLINICA_A, 'FACTURA', tx)).rejects.toMatchObject({
    codigo: 'SIN_RESOLUCION_VIGENTE',
  });
  expect(consultar).toHaveBeenCalledTimes(3);
});

it('SC-002: rechaza rangos solapados del mismo prefijo incluso con numeraciones inactivas de otro tipo', async () => {
  const { admin, contexto } = preparar();
  await conClinica(contexto, async () => {
    const { resolucionId } = await admin.registrarNumeracion(FACTURA);
    const rechazo = { codigo: 'RESOLUCION_INVALIDA', http: 400 };
    await expect(admin.registrarNumeracion({ ...FACTURA, rangoDesde: 2 })).rejects.toMatchObject(
      rechazo,
    );
    const { items } = await admin.listarNumeraciones();
    expect(items).toEqual([expect.objectContaining({ resolucionId, activa: true })]);
    await admin.registrarNumeracion({ ...FACTURA, prefijo: 'FB' });
    const nota = {
      tipoDocumento: 'NOTA_CREDITO',
      prefijo: 'FE',
      rangoDesde: 5000,
      rangoHasta: 6000,
    } as const;
    await expect(admin.registrarNumeracion(nota)).rejects.toMatchObject(rechazo);
    await expect(admin.registrarNumeracion({ ...nota, rangoDesde: 5001 })).resolves.toHaveProperty(
      'resolucionId',
    );
  });
});

it('siguiente rechaza numeración ausente, fuera de vigencia o agotada y acepta ambos extremos de vigencia', async () => {
  const { admin, numeracion, transaccion, contexto } = preparar();
  const siguiente = (fecha: string) =>
    transaccion.ejecutar((tx) => numeracion.siguiente(CLINICA_A, 'FACTURA', fecha, tx));
  const sinResolucion = { codigo: 'SIN_RESOLUCION_VIGENTE', http: 409 };
  await conClinica(contexto, async () => {
    await expect(siguiente(HOY)).rejects.toMatchObject(sinResolucion);
    await admin.registrarNumeracion({
      ...FACTURA,
      rangoDesde: 7,
      rangoHasta: 8,
      vigenteDesde: HOY,
      vigenteHasta: '2027-01-02',
    });
    await expect(siguiente('2026-12-30')).rejects.toMatchObject(sinResolucion);
    await expect(siguiente('2027-01-03')).rejects.toMatchObject(sinResolucion);
    await expect(siguiente(HOY)).resolves.toMatchObject({ prefijo: 'FE', numero: 7 });
    await expect(siguiente('2027-01-02')).resolves.toMatchObject({ prefijo: 'FE', numero: 8 });
    await expect(siguiente(HOY)).rejects.toMatchObject(sinResolucion);
  });
});

it('Nota crédito admite límites de fecha independientes y el rango máximo seguro', async () => {
  const { admin, numeracion, transaccion, contexto } = preparar();
  const siguiente = (fecha: string) =>
    transaccion.ejecutar((tx) => numeracion.siguiente(CLINICA_A, 'NOTA_CREDITO', fecha, tx));
  await conClinica(contexto, async () => {
    await admin.registrarNumeracion({
      tipoDocumento: 'NOTA_CREDITO',
      prefijo: 'NC',
      rangoDesde: Number.MAX_SAFE_INTEGER,
      rangoHasta: Number.MAX_SAFE_INTEGER,
      vigenteDesde: HOY,
    });
    await expect(siguiente('2026-12-30')).rejects.toMatchObject({
      codigo: 'SIN_RESOLUCION_VIGENTE',
    });
    await expect(siguiente(HOY)).resolves.toMatchObject({
      numero: Number.MAX_SAFE_INTEGER,
    });
    await admin.registrarNumeracion({
      tipoDocumento: 'NOTA_CREDITO',
      prefijo: 'NC',
      rangoDesde: 5,
      rangoHasta: 7,
    });
    await expect(siguiente(HOY)).resolves.toMatchObject({ prefijo: 'NC', numero: 5 });
  });
});
