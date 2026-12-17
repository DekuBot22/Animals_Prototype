// Feature M3-014
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DependenciaNoDisponibleError } from '../../src/domain/errors/error-dominio';
import { TutorNoEncontradoError } from '../../src/domain/errors/tutor-no-encontrado.error';
import {
  TRANSMITIR_FACTURA_ELECTRONICA,
  type TransmitirFacturaElectronicaUseCase,
} from '../../src/domain/ports/in/facturas/transmitir-factura-electronica.use-case';
import { FallaComunicacion } from '../../src/domain/ports/out/facturas/proveedor-factura-electronica.port';
import { SimuladorProveedorFe } from '../../src/infrastructure/adapters/out/facturas/simulador-proveedor-fe';
import { relojFijo } from '../support/configuracion-fiscal';
import {
  cargoDe,
  prepararAppFacturas,
  productoExcluido,
  TUTOR_ID,
} from '../support/facturar-cuenta';
import { farmaciaSimulada } from '../support/farmacia';
import { pacientesSimulados, tutor } from '../support/pacientes';
import { SEDE_1, SEDE_2 } from '../support/tokens';
import { bolsa, pedido } from '../support/venta-mostrador';

const pacientes = pacientesSimulados();
const farmacia = farmaciaSimulada();
const simulador = new SimuladorProveedorFe();
const proveedor = { enviar: jest.fn(simulador.enviar.bind(simulador)) };
const correo = { enviar: jest.fn() };
let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
let proceso: TransmitirFacturaElectronicaUseCase;
let clinica: string;
let ahora: Date;
const http = () => request(t.app.getHttpServer());
const cabeceras = (rol: string, sede: string | null = SEDE_1) => ({
  Authorization: t.token(clinica, rol, [SEDE_1, SEDE_2]),
  ...(sede ? { 'X-Sede-Id': sede } : {}),
});
const cajero = () => cabeceras('CAJERO');
const admin = () => cabeceras('ADMIN_CLINICA');

const motivo = 'Se cobró una consulta que no se hizo.';
const nit = {
  tipo: 'OTRO',
  tipoDocumento: 'NIT',
  numeroDocumento: '900123456',
  nombre: 'Veterinaria Amiga SAS',
  email: 'compras@amiga.example',
};

async function configurar(opciones: { electronica?: boolean; notaCredito?: boolean } = {}) {
  await t.configurarClinica(clinica, { notaCredito: true, ...opciones });
}
/** Una factura de dos cargos (consulta de 60.000 y producto excluido de 18.000): total 89.400. */
async function facturar() {
  const cargos = [cargoDe(), productoExcluido()].map((c) => t.almacen.agregarCargo(clinica, c));
  const cargoIds = cargos.map((c) => c.cargoId);
  const { body } = await http()
    .post('/api/facturas')
    .set(cajero())
    .send({ tutorId: TUTOR_ID, cargoIds })
    .expect(201);
  return { facturaId: body.facturaId as string, numero: body.numero as string, cargoIds };
}
const detalle = async (id: string, rol = 'ADMIN_CLINICA') =>
  (
    await http()
      .get('/api/facturas/' + id)
      .set(cabeceras(rol, null))
      .expect(200)
  ).body;
const anular = (id: string, cuerpo: object = {}, h: Record<string, string> = admin()) =>
  http()
    .post('/api/facturas/' + id + '/anulacion')
    .set(h)
    .send({ motivo: 'ERROR_EN_COBRO', observacion: motivo, version: 1, ...cuerpo });
const abrirCaja = () =>
  http().post('/api/cajas/sesiones').set(cajero()).send({ baseInicial: '0' }).expect(201);
const pagar = (id: string) =>
  http()
    .post('/api/facturas/' + id + '/pagos')
    .set(cajero())
    .send({ medio: 'EFECTIVO', valor: '89400', recibido: '100000' });
const devolver = (pagoId: string) =>
  http()
    .post('/api/pagos/' + pagoId + '/devolucion')
    .set(cajero())
    .send({ motivo: 'Se cobró dos veces' });
const cargosDe = (ids: string[]) => ids.map((id) => t.almacen.cargo(id));
const notas = () => t.almacen.notas.filter((n) => n.clinicaId === clinica);
const lineasVigentes = () => t.almacen.lineas.filter((l) => l.clinicaId === clinica && !l.anulada);
const consecutivos = async () =>
  Object.fromEntries(
    (await t.fiscal.accesoNumeracion.listar(clinica)).map((n) => [n.tipoDocumento, n.ultimoNumero]),
  );

beforeAll(async () => {
  t = await prepararAppFacturas({
    pacientes,
    farmacia,
    proveedor,
    correo,
    reloj: { ahora: () => ahora },
  });
  await t.iniciar();
  proceso = t.app.get(TRANSMITIR_FACTURA_ELECTRONICA);
}, 60000);
afterAll(async () => {
  await t?.cerrar();
}, 30000);
beforeEach(() => {
  ahora = relojFijo();
  clinica = randomUUID();
  t.transmisiones.filas.length = 0;
  jest.clearAllMocks();
  proveedor.enviar.mockImplementation(simulador.enviar.bind(simulador));
  pacientes.obtenerTutor.mockResolvedValue(tutor);
  farmacia.obtenerProducto.mockResolvedValue(bolsa);
});

describe('Anular', () => {
  it('Anular: emite NC-1, la factura queda ANULADA con saldo 0 y sus cargos vuelven a PENDIENTE', async () => {
    await configurar();
    const { facturaId, numero, cargoIds } = await facturar();
    const respuesta = await anular(facturaId).expect(201);
    expect(respuesta.body).toEqual({ notaCreditoId: expect.any(String), numero: 'NC-1' });

    const factura = await detalle(facturaId);
    expect(factura).toMatchObject({
      numero,
      estado: 'ANULADA',
      saldo: '0.00',
      total: '89400.00',
      version: 2,
      notaCredito: {
        notaCreditoId: respuesta.body.notaCreditoId,
        numero: 'NC-1',
        facturaReemplazoId: null,
      },
      reemplazaA: null,
    });
    for (const cargo of cargosDe(cargoIds)) {
      expect(cargo).toMatchObject({ estado: 'PENDIENTE', facturaId: null });
    }
    expect(notas()).toEqual([
      expect.objectContaining({
        numero: 'NC-1',
        facturaId,
        motivo: 'ERROR_EN_COBRO',
        observacion: motivo,
        total: '89400.00',
        cargosLiberados: true,
        sedeId: SEDE_1,
        facturaReemplazoId: null,
      }),
    ]);
    // La factura no se borra y sus líneas quedan anuladas: el cargo puede facturarse de nuevo.
    expect(t.almacen.lineas.filter((l) => l.facturaId === facturaId)).toHaveLength(2);
    expect(lineasVigentes()).toHaveLength(0);
    expect(await consecutivos()).toEqual({ FACTURA: 1, NOTA_CREDITO: 1 });
    // Los cargos liberados se facturan de nuevo.
    const otra = await http()
      .post('/api/facturas')
      .set(cajero())
      .send({ tutorId: TUTOR_ID, cargoIds })
      .expect(201);
    expect(otra.body.numero).toBe('FE-2');
  });

  it('Con pagos: se rechaza con el aviso y no cambia nada; devuelto el pago, se puede anular', async () => {
    await configurar();
    const { facturaId, cargoIds } = await facturar();
    await abrirCaja();
    const { body: pago } = await pagar(facturaId).expect(201);
    const { body } = await anular(facturaId, { version: 2 }).expect(409);
    expect(body).toMatchObject({
      codigoError: 'FACTURA_CON_PAGOS',
      mensaje: 'La factura tiene pagos vigentes; regístrelos como devueltos antes de anularla.',
    });
    expect(await detalle(facturaId)).toMatchObject({ estado: 'EMITIDA', version: 2 });
    expect(notas()).toHaveLength(0);
    expect(cargosDe(cargoIds).map((c) => c.estado)).toEqual(['FACTURADO', 'FACTURADO']);
    expect(await consecutivos()).toEqual({ FACTURA: 1, NOTA_CREDITO: 0 });

    await devolver(pago.pagoId).expect(201);
    const { version } = await detalle(facturaId);
    await anular(facturaId, { version }).expect(201);
    expect(await detalle(facturaId)).toMatchObject({ estado: 'ANULADA', saldo: '0.00' });
  });

  it('Devolución tras anular: un nuevo intento de devolver el mismo pago da PAGO_YA_DEVUELTO', async () => {
    await configurar();
    const { facturaId } = await facturar();
    await abrirCaja();
    const { body: pago } = await pagar(facturaId).expect(201);
    await devolver(pago.pagoId).expect(201);
    const { version } = await detalle(facturaId);
    await anular(facturaId, { version }).expect(201);
    expect((await devolver(pago.pagoId).expect(409)).body.codigoError).toBe('PAGO_YA_DEVUELTO');
    expect((await pagar(facturaId).expect(409)).body.codigoError).toBe('FACTURA_ANULADA');
  });

  it('Ya anulada: se rechaza con el aviso sea cual sea la versión', async () => {
    await configurar();
    const { facturaId } = await facturar();
    await anular(facturaId).expect(201);
    for (const version of [1, 2, 99]) {
      expect((await anular(facturaId, { version }).expect(409)).body).toMatchObject({
        codigoError: 'FACTURA_ANULADA',
        mensaje: 'La factura está anulada.',
      });
    }
    expect(notas()).toHaveLength(1);
    expect(await consecutivos()).toEqual({ FACTURA: 1, NOTA_CREDITO: 1 });
  });

  it('Sin liberar: los cargos quedan DESCARTADO y la nota crédito lo registra', async () => {
    await configurar();
    const { facturaId, numero, cargoIds } = await facturar();
    await anular(facturaId, { liberarCargos: false, motivo: 'OTRO' }).expect(201);
    for (const cargo of cargosDe(cargoIds)) {
      expect(cargo).toMatchObject({
        estado: 'DESCARTADO',
        facturaId: null,
        descartadoPor: expect.any(String),
        motivoDescarte: `Anulación de la factura ${numero}: ${motivo}`,
      });
    }
    expect(notas()[0]).toMatchObject({ motivo: 'OTRO', cargosLiberados: false });
  });

  it('Refacturar: a una empresa con NIT, con los mismos cargos, enlazada a la nota crédito', async () => {
    await configurar();
    const { facturaId, cargoIds } = await facturar();
    const { body } = await anular(facturaId, { refacturar: { adquiriente: nit } }).expect(201);
    expect(body).toEqual({
      notaCreditoId: expect.any(String),
      numero: 'NC-1',
      facturaReemplazo: { facturaId: expect.any(String), numero: 'FE-2' },
    });
    const nueva = await detalle(body.facturaReemplazo.facturaId);
    expect(nueva).toMatchObject({
      numero: 'FE-2',
      estado: 'EMITIDA',
      total: '89400.00',
      adquiriente: { tipo: 'OTRO', tipoDocumento: 'NIT', numeroDocumento: '900123456' },
      reemplazaA: { facturaId, numero: 'FE-1' },
      notaCredito: null,
    });
    expect(nueva.lineas.map((l: { cargoId: string }) => l.cargoId).sort()).toEqual(
      [...cargoIds].sort(),
    );
    expect(await detalle(facturaId)).toMatchObject({
      estado: 'ANULADA',
      notaCredito: { numero: 'NC-1', facturaReemplazoId: nueva.facturaId },
    });
    for (const cargo of cargosDe(cargoIds)) {
      expect(cargo).toMatchObject({ estado: 'FACTURADO', facturaId: nueva.facturaId });
    }
    // SC-002: cada cargo queda en una sola factura vigente.
    expect(
      lineasVigentes()
        .map((l) => l.cargoId)
        .sort(),
    ).toEqual([...cargoIds].sort());
    expect(await consecutivos()).toEqual({ FACTURA: 2, NOTA_CREDITO: 1 });
  });

  it('Refacturar al tutor consulta a M1 antes de la transacción y copia sus datos', async () => {
    await configurar();
    const { facturaId } = await facturar();
    pacientes.obtenerTutor.mockClear();
    pacientes.obtenerTutor.mockResolvedValue({ ...tutor, nombre: 'Ana María Gómez' });
    const { body } = await anular(facturaId, { refacturar: {} }).expect(201);
    expect(pacientes.obtenerTutor).toHaveBeenCalledWith(TUTOR_ID);
    expect((await detalle(body.facturaReemplazo.facturaId)).adquiriente).toMatchObject({
      tipo: 'TUTOR',
      tutorId: TUTOR_ID,
      nombre: 'Ana María Gómez',
    });
  });

  it('Refacturar recalcula los impuestos con la tarifa vigente el día de la factura nueva', async () => {
    await configurar();
    const { facturaId } = await facturar();
    expect(await detalle(facturaId)).toMatchObject({ totalImpuestos: '11400.00' });
    await t.fiscal.accesoTarifa.guardar(
      { clinicaId: clinica, usuarioId: '44444444-4444-4444-8444-444444444444' },
      { categoria: 'GENERAL', porcentaje: '5.00', vigenteDesde: '2027-01-02' },
      { __tipo: 'ContextoTransaccion' },
    );
    ahora = new Date('2027-01-03T15:00:00Z');
    const { body } = await anular(facturaId, { refacturar: { adquiriente: nit } }).expect(201);
    const nueva = await detalle(body.facturaReemplazo.facturaId);
    expect(nueva).toMatchObject({ totalImpuestos: '3000.00', total: '81000.00' });
    expect(await detalle(facturaId)).toMatchObject({ totalImpuestos: '11400.00' });
    // La nota crédito sigue siendo por el total de la factura anulada.
    expect(notas()[0].total).toBe('89400.00');
  });

  it('Venta de mostrador: cargos DESCARTADO aunque se pida liberarlos, no se refactura y no toca farmacia', async () => {
    await configurar();
    await abrirCaja();
    const venta = (
      await http().post('/api/ventas-mostrador').set(cajero()).send(pedido).expect(201)
    ).body;
    const facturaId = venta.factura.facturaId as string;
    // Se consulta cada vez: una transacción que se revierte reemplaza las filas del almacén.
    const cargosVenta = () => t.almacen.cargos.filter((c) => c.clinicaId === clinica);
    expect(cargosVenta().length).toBeGreaterThan(0);
    const avisos = t.ventas.outbox.filas.length;
    jest.clearAllMocks();

    const rechazo = await anular(facturaId, { refacturar: { adquiriente: nit } }).expect(400);
    expect(rechazo.body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'refacturar', problema: 'Una venta de mostrador no se refactura.' }],
    });
    expect(notas()).toHaveLength(0);
    expect(cargosVenta().every((c) => c.estado === 'FACTURADO')).toBe(true);
    // Rechazado por una regla del dominio, no consultó a M1 ni dejó nada a medias.
    expect(pacientes.obtenerTutor).not.toHaveBeenCalled();

    await anular(facturaId, { liberarCargos: true }).expect(201);
    expect(cargosVenta().map((c) => c.estado)).toEqual(cargosVenta().map(() => 'DESCARTADO'));
    expect(notas()[0]).toMatchObject({ cargosLiberados: false, total: venta.factura.total });
    expect(await detalle(facturaId)).toMatchObject({ estado: 'ANULADA', saldo: '0.00' });
    // Los productos no vuelven solos al inventario: ni evento ni consulta a farmacia.
    expect(t.ventas.outbox.filas).toHaveLength(avisos);
    expect(farmacia.obtenerProducto).not.toHaveBeenCalled();
    expect(farmacia.buscarProductos).not.toHaveBeenCalled();
  });
});

describe('Validación y errores', () => {
  it.each([
    ['motivo', { motivo: 'PORQUE_SI' }],
    ['motivo', { motivo: undefined }],
    ['observacion', { observacion: 'corta' }],
    ['observacion', { observacion: '          ' }],
    ['observacion', { observacion: 'x'.repeat(501) }],
    ['observacion', { observacion: 7 }],
    ['liberarCargos', { liberarCargos: 'si' }],
    ['liberarCargos', { liberarCargos: null }],
    ['version', { version: 0 }],
    ['version', { version: '1' }],
    ['version', { version: 1.5 }],
    ['version', { version: undefined }],
    ['refacturar', { refacturar: 'otra' }],
    ['refacturar.adquiriente.tipo', { refacturar: { adquiriente: { tipo: 'EMPRESA' } } }],
    [
      'refacturar.adquiriente.email',
      { refacturar: { adquiriente: { ...nit, email: 'sin-arroba' } } },
    ],
    ['liberarCargos', { liberarCargos: false, refacturar: { adquiriente: nit } }],
  ])('400 DATOS_INVALIDOS por el campo %s', async (campo, cambio) => {
    await configurar();
    const { facturaId } = await facturar();
    const { body } = await anular(facturaId, cambio).expect(400);
    expect(body.codigoError).toBe('DATOS_INVALIDOS');
    expect(body.detalles).toContainEqual(expect.objectContaining({ campo }));
    expect(notas()).toHaveLength(0);
    expect(await detalle(facturaId)).toMatchObject({ estado: 'EMITIDA', version: 1 });
  });

  it('el motivo de la combinación inválida y los 10 puntos de código de la observación', async () => {
    await configurar();
    const { facturaId } = await facturar();
    const { body } = await anular(facturaId, {
      liberarCargos: false,
      refacturar: { adquiriente: nit },
    }).expect(400);
    expect(body.detalles).toEqual([
      { campo: 'liberarCargos', problema: 'Para refacturar se liberan los cargos.' },
    ]);
    // 10 emojis son 10 puntos de código (20 unidades UTF-16): es válida.
    await anular(facturaId, { observacion: '🐶'.repeat(10) }).expect(201);
  });

  it('un campo desconocido en el cuerpo da 400', async () => {
    await configurar();
    const { facturaId } = await facturar();
    const { body } = await anular(facturaId, { total: '1.00' }).expect(400);
    expect(body.codigoError).toBe('DATOS_INVALIDOS');
  });

  it('NFR-001: un fallo al refacturar no deja nota crédito, ni la factura anulada, ni cambios en los cargos', async () => {
    await configurar({ electronica: true });
    const { facturaId, cargoIds } = await facturar();
    const antes = await consecutivos();
    const filasAntes = t.transmisiones.filas.length;
    // Con facturación electrónica, otro adquiriente sin correo no se puede facturar.
    const { email: _correo, ...sinCorreo } = nit;
    const { body } = await anular(facturaId, { refacturar: { adquiriente: sinCorreo } }).expect(
      409,
    );
    expect(body.codigoError).toBe('DATOS_ADQUIRIENTE_INCOMPLETOS');
    expect(notas()).toHaveLength(0);
    expect(await detalle(facturaId)).toMatchObject({
      estado: 'EMITIDA',
      version: 1,
      saldo: '89400.00',
    });
    expect(cargosDe(cargoIds).map((c) => [c.estado, c.facturaId])).toEqual([
      ['FACTURADO', facturaId],
      ['FACTURADO', facturaId],
    ]);
    expect(lineasVigentes()).toHaveLength(2);
    expect(await consecutivos()).toEqual(antes);
    expect(t.almacen.facturas.filter((f) => f.clinicaId === clinica)).toHaveLength(1);
    expect(t.transmisiones.filas).toHaveLength(filasAntes);
  });

  it('SIN_RESOLUCION_VIGENTE: sin numeración de notas crédito no se anula nada', async () => {
    await configurar({ notaCredito: false });
    const { facturaId } = await facturar();
    const { body } = await anular(facturaId).expect(409);
    expect(body.codigoError).toBe('SIN_RESOLUCION_VIGENTE');
    expect(await detalle(facturaId)).toMatchObject({ estado: 'EMITIDA', version: 1 });
    expect(lineasVigentes()).toHaveLength(2);
  });

  it('VERSION_EN_CONFLICTO: otra persona modificó la factura', async () => {
    await configurar();
    const { facturaId } = await facturar();
    await abrirCaja();
    const { body: pago } = await pagar(facturaId).expect(201);
    await devolver(pago.pagoId).expect(201);
    // La versión 1 es la que vio quien abrió la pantalla antes del pago y la devolución.
    expect((await anular(facturaId, { version: 1 }).expect(409)).body.codigoError).toBe(
      'VERSION_EN_CONFLICTO',
    );
    expect(notas()).toHaveLength(0);
  });

  it('FACTURA_NO_ENCONTRADA: identificador inválido, inexistente o de otra clínica', async () => {
    await configurar();
    const { facturaId } = await facturar();
    for (const id of ['no-es-uuid', randomUUID()]) {
      expect((await anular(id).expect(404)).body.codigoError).toBe('FACTURA_NO_ENCONTRADA');
    }
    clinica = randomUUID();
    await configurar();
    expect((await anular(facturaId).expect(404)).body.codigoError).toBe('FACTURA_NO_ENCONTRADA');
    expect(notas()).toHaveLength(0);
  });

  it('TUTOR_NO_ENCONTRADO y PACIENTES_NO_DISPONIBLE al refacturar al tutor: no cambia nada', async () => {
    await configurar();
    const { facturaId } = await facturar();
    pacientes.obtenerTutor.mockRejectedValueOnce(new TutorNoEncontradoError());
    expect((await anular(facturaId, { refacturar: {} }).expect(404)).body.codigoError).toBe(
      'TUTOR_NO_ENCONTRADO',
    );
    pacientes.obtenerTutor.mockRejectedValueOnce(
      new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE'),
    );
    expect((await anular(facturaId, { refacturar: {} }).expect(424)).body.codigoError).toBe(
      'PACIENTES_NO_DISPONIBLE',
    );
    expect(notas()).toHaveLength(0);
    expect(await detalle(facturaId)).toMatchObject({ estado: 'EMITIDA', version: 1 });
  });

  it('DATOS_ADQUIRIENTE_INCOMPLETOS: otro adquiriente sin documento ni nombre', async () => {
    await configurar();
    const { facturaId } = await facturar();
    const { body } = await anular(facturaId, {
      refacturar: { adquiriente: { tipo: 'OTRO', tipoDocumento: 'NIT' } },
    }).expect(409);
    expect(body.codigoError).toBe('DATOS_ADQUIRIENTE_INCOMPLETOS');
    expect(notas()).toHaveLength(0);
  });
});

describe('Roles y sede', () => {
  it('solo el administrador con una sede activa de sus sedes anula', async () => {
    await configurar();
    const { facturaId } = await facturar();
    for (const rol of ['CAJERO', 'VETERINARIO', 'RECEPCIONISTA']) {
      expect((await anular(facturaId, {}, cabeceras(rol)).expect(403)).body.codigoError).toBe(
        'PROHIBIDO',
      );
    }
    expect(
      (await anular(facturaId, {}, cabeceras('ADMIN_CLINICA', null)).expect(403)).body.codigoError,
    ).toBe('SEDE_NO_PERMITIDA');
    const ajena = randomUUID();
    expect(
      (await anular(facturaId, {}, cabeceras('ADMIN_CLINICA', ajena)).expect(403)).body.codigoError,
    ).toBe('SEDE_NO_PERMITIDA');
    await http()
      .post('/api/facturas/' + facturaId + '/anulacion')
      .send({})
      .expect(401);
    expect(notas()).toHaveLength(0);
    // Con la segunda sede, que también es suya, la nota crédito queda en esa sede.
    await anular(facturaId, {}, cabeceras('ADMIN_CLINICA', SEDE_2)).expect(201);
    expect(notas()[0].sedeId).toBe(SEDE_2);
  });

  it('el detalle de una factura anulada sigue siendo legible por el cajero', async () => {
    await configurar();
    const { facturaId } = await facturar();
    await anular(facturaId).expect(201);
    expect(await detalle(facturaId, 'CAJERO')).toMatchObject({
      estado: 'ANULADA',
      notaCredito: { numero: 'NC-1' },
    });
  });
});

describe('Transmisión de la nota crédito (FR-005)', () => {
  it('con la facturación activa queda PENDIENTE con su CUDE y el proceso la acepta y avisa al adquiriente', async () => {
    await configurar({ electronica: true });
    const { facturaId } = await facturar();
    const { body } = await anular(facturaId).expect(201);
    const [nota] = notas();
    expect(nota).toMatchObject({
      estadoDian: 'PENDIENTE',
      cude: expect.stringMatching(/^[a-f0-9]{96}$/),
    });
    const fila = t.transmisiones.filas.find((f) => f.tipoDocumento === 'NOTA_CREDITO')!;
    expect(fila).toMatchObject({
      documentoId: body.notaCreditoId,
      numero: 'NC-1',
      estado: 'PENDIENTE',
    });
    expect(fila.contenido).toMatchObject({
      cufe: nota.cude,
      numero: 'NC-1',
      facturaAnulada: 'FE-1',
      total: '89400.00',
      adquiriente: { numeroDocumento: '0010823', email: tutor.email },
    });
    // La factura anulada conserva su propia transmisión y su CUFE.
    const cufeFactura = t.almacen.facturas.find((f) => f.facturaId === facturaId)!.cufe;
    expect(cufeFactura).not.toBe(nota.cude);

    await proceso.procesar();
    expect(nota.estadoDian).toBe('ACEPTADA');
    expect(
      t.transmisiones.filas
        .filter((f) => f.estado === 'ACEPTADA')
        .map((f) => f.tipoDocumento)
        .sort(),
    ).toEqual(['FACTURA', 'NOTA_CREDITO']);
    expect(correo.enviar).toHaveBeenCalledWith(
      tutor.email,
      expect.objectContaining({ numero: 'NC-1', facturaAnulada: 'FE-1', cufe: nota.cude }),
    );
    const { body: panel } = await http()
      .get('/api/transmisiones')
      .set(cabeceras('ADMIN_CLINICA', null))
      .expect(200);
    expect(panel.items).toContainEqual(
      expect.objectContaining({
        tipoDocumento: 'NOTA_CREDITO',
        numero: 'NC-1',
        estado: 'ACEPTADA',
      }),
    );
  });

  it('un rechazo o una falla del proveedor se copian a la nota crédito, y el reintento la devuelve a PENDIENTE', async () => {
    await configurar({ electronica: true });
    const { facturaId } = await facturar();
    await anular(facturaId).expect(201);
    const [nota] = notas();
    proveedor.enviar.mockRejectedValue(new FallaComunicacion());
    for (const minutos of [1, 2, 4, 8, 16, 0]) {
      await proceso.procesar();
      ahora = new Date(ahora.getTime() + (minutos || 1) * 60000 + 300000);
    }
    expect(nota.estadoDian).toBe('FALLIDA');
    const fila = t.transmisiones.filas.find((f) => f.tipoDocumento === 'NOTA_CREDITO')!;
    expect(fila.estado).toBe('FALLIDA');
    await http()
      .post('/api/transmisiones/' + fila.transmisionId + '/reintentar')
      .set(cabeceras('ADMIN_CLINICA', null))
      .expect(202);
    expect(nota.estadoDian).toBe('PENDIENTE');
    proveedor.enviar.mockImplementation(simulador.enviar.bind(simulador));
    await proceso.procesar();
    expect(nota.estadoDian).toBe('ACEPTADA');
  });

  it('con la facturación inactiva no se transmite nada', async () => {
    await configurar({ electronica: false });
    const { facturaId } = await facturar();
    await anular(facturaId).expect(201);
    expect(t.transmisiones.filas).toHaveLength(0);
    expect(notas()[0]).toMatchObject({ cude: null, estadoDian: null });
    await proceso.procesar();
    expect(proveedor.enviar).not.toHaveBeenCalled();
  });

  it('refacturar con la facturación activa transmite la nota crédito y la factura nueva', async () => {
    await configurar({ electronica: true });
    const { facturaId } = await facturar();
    const { body } = await anular(facturaId, { refacturar: { adquiriente: nit } }).expect(201);
    expect(t.transmisiones.filas.map((f) => f.numero).sort()).toEqual(['FE-1', 'FE-2', 'NC-1']);
    expect((await detalle(body.facturaReemplazo.facturaId)).estadoDian).toBe('PENDIENTE');
  });
});

it('OpenAPI documenta la anulación con su rol y sus errores', async () => {
  const { body } = await http().get('/docs-json').expect(200);
  const op = body.paths['/api/facturas/{facturaId}/anulacion'].post;
  expect(op.description).toContain('ADMIN_CLINICA');
  for (const estado of ['201', '400', '404', '409', '424']) {
    expect(op.responses[estado]).toBeDefined();
  }
  expect(op.parameters).toContainEqual(expect.objectContaining({ name: 'X-Sede-Id' }));
});
