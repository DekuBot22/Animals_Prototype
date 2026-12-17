// Feature M3-013
// Feature M3-014
import { createHash } from 'node:crypto';
import { TransmitirFacturaElectronicaService } from '../../../src/application/services/facturas/transmitir-factura-electronica.service';
import { CalculadoraCufe } from '../../../src/domain/model/facturas/calculadora-cufe';
import { CONSUMIDOR_FINAL } from '../../../src/domain/model/facturas/adquiriente-factura';
import type {
  ContenidoDocumento,
  DatosParaTransmision,
  Reclamada,
  Transmision,
} from '../../../src/domain/model/facturas/transmision';
import { FallaComunicacion } from '../../../src/domain/ports/out/facturas/proveedor-factura-electronica.port';
import type { TransmisionDocumentoRepositoryPort } from '../../../src/domain/ports/out/facturas/transmision-documento.repository.port';
import type { TransaccionPort } from '../../../src/domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { EfectoTransmision } from '../../../src/infrastructure/adapters/out/facturas/efecto-transmision';
import { SimuladorProveedorFe } from '../../../src/infrastructure/adapters/out/facturas/simulador-proveedor-fe';
import { SmtpCorreoFactura } from '../../../src/infrastructure/adapters/out/correo/smtp-correo-factura';
import { PrismaTransmisionDocumentoRepository } from '../../../src/infrastructure/adapters/out/persistence/facturas/prisma-transmision-documento.repository';
import type { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { configurarTransmision } from '../../../src/infrastructure/config/entorno';
import { EMISOR, relojFijo, conClinica } from '../../support/configuracion-fiscal';
import { tx } from '../../support/facturar-cuenta';
import { crearClienteSqlFalso } from '../../support/sql-falso';
import { CLINICA_A } from '../../support/tokens';

const datos: DatosParaTransmision = {
  numero: 'FE-17',
  numeroFiscal: 'FE17',
  emitidaEn: relojFijo(),
  claveTecnica: 'clave-de-prueba',
  subtotal: '60000',
  totalRecargos: '5000.0',
  totalImpuestos: '12350',
  total: '77350',
  emisor: EMISOR,
  adquiriente: { ...CONSUMIDOR_FINAL, numeroDocumento: '0010823', email: 'ana@example.test' },
  lineas: [],
};
const propio =
  'b70b5a4aa2694fe5181fd501857b3b9a9788a50b795bb3887cfb68d9edd806e33472a91e24a5c7cb6152db522f2cc371';
const { claveTecnica: _clave, ...publicos } = datos;
const contenido: ContenidoDocumento = {
  ...publicos,
  ambiente: 'PRUEBAS',
  emitidaEn: '2026-12-31T23:30:00-05:00',
  cufe: propio,
};
// La nota crédito lleva su número y su fecha, y los valores y el adquiriente de la factura anulada.
const datosNota: DatosParaTransmision = {
  ...datos,
  numero: 'NC-3',
  numeroFiscal: 'NC3',
  emitidaEn: new Date('2027-01-01T05:10:00.000Z'),
  claveTecnica: null,
  facturaAnulada: 'FE-17',
};
const contexto = new ContextoPeticionService();
const documento = { tipo: 'FACTURA' as const, clinicaId: CLINICA_A, documentoId: 'f' };
it('CUFE del anexo técnico', () => {
  expect(
    CalculadoraCufe.calcular({
      numeroFiscal: '323200000129',
      emitidaEn: '2019-01-16T10:53:10-05:00',
      subtotal: '1500000.00',
      totalRecargos: '0',
      totalImpuestos: '285000.00',
      total: '1785000.00',
      nit: '700085371',
      numeroDocumento: '800199436',
      claveTecnica: '693ff6f2a553c3646a063436fd4dd9ded0311471',
      ambiente: 'PRODUCCION',
    }),
  ).toBe(
    '8bb918b19ba22a694f1da11c643b5e9de39adf60311cf179179e9b33381030bcd4c3c3f156c506ed5908f9276f5bd9b4',
  );
});
function efecto(activa: boolean, clave: string | null = datos.claveTecnica, pin = '12345') {
  const buscar = jest
    .fn()
    .mockResolvedValue({ ...EMISOR, version: 1, facturacionElectronicaActiva: activa });
  const acceso = {
    datosFactura: jest.fn().mockResolvedValue({ ...datos, claveTecnica: clave }),
    crear: jest.fn(),
    datosNotaCredito: jest.fn().mockResolvedValue(datosNota),
    crearNotaCredito: jest.fn(),
  };
  const instancia = new EfectoTransmision(contexto, { buscar }, acceso, pin);
  return {
    buscar,
    acceso,
    ejecutar: () => conClinica(contexto, () => instancia.ejecutar(documento, tx)),
    instancia,
  };
}
it('Activa con CUFE propio en PRUEBAS, recargo, hora local y sin revelar la clave', async () => {
  const { ejecutar, buscar, acceso } = efecto(true);
  await ejecutar();
  expect(buscar).toHaveBeenCalledWith(CLINICA_A, tx);
  expect(acceso.datosFactura).toHaveBeenCalledWith(CLINICA_A, 'f', tx);
  expect(acceso.crear).toHaveBeenCalledWith(CLINICA_A, 'f', contenido, tx);
});
it('Inactiva sin transmisión', async () => {
  const { ejecutar, acceso } = efecto(false);
  await ejecutar();
  expect(acceso.crear).not.toHaveBeenCalled();
});
it('Activa sin clave técnica', async () => {
  const { ejecutar, acceso } = efecto(true, null);
  await expect(ejecutar()).rejects.toMatchObject({
    codigo: 'CONFIGURACION_FISCAL_INCOMPLETA',
    http: 409,
  });
  expect(acceso.crear).not.toHaveBeenCalled();
});
// Fórmula del CUFE armada a mano, sin pasar por la calculadora: número, fecha, hora, valores,
// documento del adquiriente, PIN y ambiente (2 = pruebas).
const cudeEsperado = (pin: string) =>
  createHash('sha384')
    .update(
      [
        'NC3',
        '2027-01-01',
        '00:10:00-05:00',
        '65000.00',
        '01',
        '12350.00',
        '04',
        '0.00',
        '03',
        '0.00',
        '77350.00',
        EMISOR.nit,
        '0010823',
        pin,
        '2',
      ].join(''),
    )
    .digest('hex');
const documentoNota = { tipo: 'NOTA_CREDITO' as const, clinicaId: CLINICA_A, documentoId: 'n' };
it('Nota crédito activa: CUDE con la fórmula del CUFE, los datos de la factura anulada y el PIN', async () => {
  const { instancia, buscar, acceso } = efecto(true);
  await conClinica(contexto, () => instancia.ejecutar(documentoNota, tx));
  expect(buscar).toHaveBeenCalledWith(CLINICA_A, tx);
  expect(acceso.datosNotaCredito).toHaveBeenCalledWith(CLINICA_A, 'n', tx);
  expect(acceso.datosFactura).not.toHaveBeenCalled();
  expect(acceso.crear).not.toHaveBeenCalled();
  const { claveTecnica: _clave, emitidaEn: _emitida, ...publicosNota } = datosNota;
  expect(acceso.crearNotaCredito).toHaveBeenCalledWith(
    CLINICA_A,
    'n',
    {
      ...publicosNota,
      ambiente: 'PRUEBAS',
      emitidaEn: '2027-01-01T00:10:00-05:00',
      cufe: cudeEsperado('12345'),
    },
    tx,
  );
});
it('El CUDE usa el PIN configurado y no coincide con el CUFE de la factura', async () => {
  const { instancia, acceso } = efecto(true, 'clave-de-prueba', 'PIN-DEL-SOFTWARE');
  await conClinica(contexto, () => instancia.ejecutar(documentoNota, tx));
  const cude = acceso.crearNotaCredito.mock.calls[0][2].cufe;
  expect(cude).toBe(cudeEsperado('PIN-DEL-SOFTWARE'));
  expect(cude).not.toBe(cudeEsperado('12345'));
  expect(cude).not.toBe(propio);
});
it('Nota crédito inactiva sin transmisión', async () => {
  const { instancia, acceso } = efecto(false);
  await conClinica(contexto, () => instancia.ejecutar(documentoNota, tx));
  expect(acceso.datosNotaCredito).not.toHaveBeenCalled();
  expect(acceso.crearNotaCredito).not.toHaveBeenCalled();
});
it('La nota crédito no exige clave técnica y sin configuración fiscal da un error de dominio', async () => {
  const { instancia, acceso } = efecto(true, null);
  await conClinica(contexto, () => instancia.ejecutar(documentoNota, tx));
  expect(acceso.crearNotaCredito).toHaveBeenCalledTimes(1);
  const sinConfiguracion = new EfectoTransmision(
    contexto,
    { buscar: jest.fn().mockResolvedValue(null) },
    acceso,
  );
  await expect(
    conClinica(contexto, () => sinConfiguracion.ejecutar(documentoNota, tx)),
  ).rejects.toMatchObject({ codigo: 'CONFIGURACION_FISCAL_INCOMPLETA', http: 409 });
});
function proceso() {
  const fila: Reclamada = {
    ...documento,
    tipoDocumento: 'FACTURA',
    transmisionId: 't',
    intentos: 0,
    contenido: structuredClone(contenido),
  };
  const orden: string[] = [];
  const enviar = jest.fn().mockImplementation(async () => {
    orden.push('proveedor');
    return { resultado: 'ACEPTADA', mensajes: ['Validada'] };
  });
  const correo = jest.fn().mockImplementation(async () => {
    orden.push('correo');
  });
  const advertir = jest.fn();
  const guardar = jest.fn(async (_fila: Reclamada, r: Transmision) => {
    orden.push('guardar');
    fila.intentos = r.intentos;
    return true;
  });
  const acceso: TransmisionDocumentoRepositoryPort = {
    guardar,
    reclamar: async () => [fila],
    datosFactura: jest.fn(),
    crear: jest.fn(),
    datosNotaCredito: jest.fn(),
    crearNotaCredito: jest.fn(),
    listar: jest.fn(),
    consultar: jest.fn(),
    reintentar: jest.fn(),
  };
  const transaccion: TransaccionPort = {
    async ejecutar(trabajo) {
      orden.push('inicio');
      const resultado = await trabajo(tx);
      orden.push('confirmación');
      return resultado;
    },
  };
  const servicio = new TransmitirFacturaElectronicaService(
    contexto,
    acceso,
    transaccion,
    { enviar },
    { enviar: correo },
    advertir,
  );
  return { ejecutar: () => servicio.procesar(), orden, enviar, correo, advertir, guardar, fila };
}
it('Sin conexión termina FALLIDA en el sexto envío', async () => {
  const p = proceso();
  p.enviar.mockRejectedValue(new FallaComunicacion());
  for (const espera of [1, 2, 4, 8, 16, null]) {
    await p.ejecutar();
    const i = p.enviar.mock.calls.length;
    expect(p.guardar.mock.calls[i - 1][1]).toMatchObject({
      estado: espera ? 'PENDIENTE' : 'FALLIDA',
      intentos: Math.min(i, 5),
      esperaMinutos: espera,
      mensajes: [new FallaComunicacion().message],
    });
  }
  expect(p.enviar).toHaveBeenCalledTimes(6);
  expect(p.correo).not.toHaveBeenCalled();
});
it('Un error inesperado del proveedor suma un reintento y termina FALLIDA en el sexto envío', async () => {
  const p = proceso();
  p.enviar.mockRejectedValue(new Error('Respuesta ilegible para ana@example.test'));
  for (const espera of [1, 2, 4, 8, 16, null]) {
    await p.ejecutar();
    const i = p.enviar.mock.calls.length;
    expect(p.guardar.mock.calls[i - 1][1]).toMatchObject({
      estado: espera ? 'PENDIENTE' : 'FALLIDA',
      intentos: Math.min(i, 5),
      esperaMinutos: espera,
      mensajes: ['Error del proveedor.'],
    });
  }
  expect(p.enviar).toHaveBeenCalledTimes(6);
  expect(p.correo).not.toHaveBeenCalled();
  // Un aviso por envío, con el id de la transmisión y sin datos del adquiriente ni del error.
  expect(p.advertir).toHaveBeenCalledTimes(6);
  for (const [mensaje] of p.advertir.mock.calls) {
    expect(mensaje).toContain('transmisión t.');
    expect(mensaje).not.toContain('ana@example.test');
  }
});
it('interrumpe la espera del proveedor a los diez segundos', async () => {
  jest.useFakeTimers();
  try {
    const p = proceso();
    p.enviar.mockReturnValue(new Promise(() => {}));
    const envio = p.ejecutar();
    await jest.advanceTimersByTimeAsync(9999);
    expect(p.guardar).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    await envio;
    expect(p.guardar.mock.calls[0][1].esperaMinutos).toBe(1);
  } finally {
    jest.useRealTimers();
  }
});
it('Aceptada con correo después de confirmar', async () => {
  const p = proceso();
  await p.ejecutar();
  expect(p.orden).toEqual(['proveedor', 'inicio', 'guardar', 'confirmación', 'correo']);
  expect(p.guardar.mock.calls[0][1]).toMatchObject({ estado: 'ACEPTADA', mensajes: ['Validada'] });
});
it('Rechazada conserva mensajes y omite el correo', async () => {
  const p = proceso();
  p.enviar.mockResolvedValue({ resultado: 'RECHAZADA', mensajes: ['Dato inválido'] });
  await p.ejecutar();
  expect(p.guardar.mock.calls[0][1]).toMatchObject({
    estado: 'RECHAZADA',
    mensajes: ['Dato inválido'],
  });
  expect(p.correo).not.toHaveBeenCalled();
});
it('sin dirección no envía correo', async () => {
  const p = proceso();
  p.fila.contenido.adquiriente.email = null;
  await p.ejecutar();
  expect(p.correo).not.toHaveBeenCalled();
});
it('si otra instancia ya confirmó no repite el correo', async () => {
  const p = proceso();
  p.guardar.mockResolvedValue(false);
  await p.ejecutar();
  expect(p.correo).not.toHaveBeenCalled();
});
it('fallo SMTP solo registra una advertencia y conserva ACEPTADA', async () => {
  const p = proceso();
  p.correo.mockRejectedValue(new Error('SMTP'));
  await p.ejecutar();
  expect(p.advertir).toHaveBeenCalledTimes(1);
  expect(p.guardar).toHaveBeenCalledTimes(1);
  expect(p.guardar.mock.calls[0][1].estado).toBe('ACEPTADA');
});
it('simulador con sufijos configurables y predeterminados', async () => {
  const sim = new SimuladorProveedorFe('23', '24');
  expect((await sim.enviar(contenido)).resultado).toBe('RECHAZADA');
  expect((await new SimuladorProveedorFe().enviar(contenido)).resultado).toBe('ACEPTADA');
  const conNumero = (numeroDocumento: string) => ({
    ...contenido,
    adquiriente: { ...contenido.adquiriente, numeroDocumento },
  });
  await expect(sim.enviar(conNumero('124'))).rejects.toBeInstanceOf(FallaComunicacion);
  await expect(new SimuladorProveedorFe().enviar(conNumero('1999'))).rejects.toBeInstanceOf(
    FallaComunicacion,
  );
  expect((await new SimuladorProveedorFe().enviar(conNumero('1000'))).mensajes).toEqual([
    'Documento del adquiriente no válido',
  ]);
});
it('reclama hasta 50 pendientes vencidas con bloqueo y plazo en una sola sentencia', async () => {
  const { cliente, llamadas } = crearClienteSqlFalso();
  await new PrismaTransmisionDocumentoRepository(cliente as unknown as PrismaService).reclamar();
  expect(llamadas).toHaveLength(1);
  expect(llamadas[0].sql).toContain("SET proximo_intento_en = now() + interval '5 minutes'");
  expect(llamadas[0].sql).toContain("WHERE estado = 'PENDIENTE' AND proximo_intento_en <= now()");
  expect(llamadas[0].sql).toContain(
    'ORDER BY proximo_intento_en, id LIMIT 50 FOR UPDATE SKIP LOCKED',
  );
});
it('reintento SQL condicionado por clínica y estado FALLIDA', async () => {
  const { tx, llamadas } = crearClienteSqlFalso();
  const repo = new PrismaTransmisionDocumentoRepository({} as PrismaService);
  expect(await repo.reintentar(CLINICA_A, 'id', tx)).toBe(false);
  expect(llamadas[0].sql).toMatch(/WHERE clinica_id = .* AND id = .* AND estado = 'FALLIDA'/);
  expect(llamadas[0].valores).toContain(CLINICA_A);
});
it('configuración local y validación de SMTP y del proceso', () => {
  expect(configurarTransmision({})).toMatchObject({
    activa: true,
    remitente: 'facturacion@example.test',
  });
  expect(configurarTransmision({ TRANSMISION_FE_ACTIVA: 'false' }).activa).toBe(false);
  expect(configurarTransmision({}).pinSoftware).toBe('12345');
  expect(configurarTransmision({ FE_PIN_SOFTWARE: ' PIN-REAL ' }).pinSoftware).toBe('PIN-REAL');
  expect(() => configurarTransmision({ SMTP_URL: 'http://correo' })).toThrow('SMTP_URL');
  expect(() => configurarTransmision({ TRANSMISION_FE_ACTIVA: 'sí' })).toThrow(
    'TRANSMISION_FE_ACTIVA',
  );
});
it('SMTP entrega texto y HTML con caracteres escapados', async () => {
  const sendMail = jest.fn();
  await new SmtpCorreoFactura({ sendMail }, 'facturacion@example.test').enviar('ana@example.test', {
    ...contenido,
    adquiriente: { ...contenido.adquiriente, nombre: 'Ana <G>' },
  });
  const { text, html } = sendMail.mock.calls[0][0];
  for (const valor of [
    propio,
    contenido.numero,
    contenido.emitidaEn,
    EMISOR.razonSocial,
    contenido.total,
  ]) {
    expect(text).toContain(valor);
    expect(html).toContain(valor);
  }
  expect(text).toContain('Ana <G>');
  expect(html).toContain('Ana &lt;G&gt;');
});
it('El correo de una nota crédito dice a qué factura anula y lleva el CUDE', async () => {
  const sendMail = jest.fn();
  await new SmtpCorreoFactura({ sendMail }, 'facturacion@example.test').enviar('ana@example.test', {
    ...contenido,
    numero: 'NC-3',
    facturaAnulada: 'FE-17',
  });
  const { subject, text, html } = sendMail.mock.calls[0][0];
  expect(subject).toBe('Nota crédito NC-3');
  for (const valor of ['Anula la factura FE-17', 'CUDE ' + propio]) {
    expect(text).toContain(valor);
    expect(html).toContain(valor);
  }
  expect(text).not.toContain('CUFE');
});
