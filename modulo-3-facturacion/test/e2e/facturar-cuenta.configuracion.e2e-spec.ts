// Feature M3-010
// Escenarios que necesitan otra configuración fiscal que el archivo principal: cada uno levanta
// su propia aplicación (y restaura el entorno al cerrarla) para no mezclar claves de firma.
import request from 'supertest';
import { cargoDe, prepararAppFacturas, TUTOR_ID } from '../support/facturar-cuenta';
import { pacientesSimulados, tutor } from '../support/pacientes';
import { CLINICA_A, SEDE_1 } from '../support/tokens';

const pacientes = pacientesSimulados();

describe('facturación electrónica activa', () => {
  let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
  beforeAll(async () => {
    t = await prepararAppFacturas({ pacientes });
    await t.configurarClinica(CLINICA_A, { electronica: true });
    await t.iniciar();
  }, 60000);
  afterAll(async () => {
    await t?.cerrar();
  }, 30000);

  it('el tutor sin correo da 409 DATOS_ADQUIRIENTE_INCOMPLETOS y el consumidor final sí se emite', async () => {
    const [a, b] = [0, 1].map(() => t.almacen.agregarCargo(CLINICA_A, cargoDe()));
    pacientes.obtenerTutor.mockResolvedValue({ ...tutor, email: null });
    const enviar = (cuerpo: object) =>
      request(t.app.getHttpServer())
        .post('/api/facturas')
        .set('Authorization', t.token(CLINICA_A, 'CAJERO'))
        .set('X-Sede-Id', SEDE_1)
        .send(cuerpo);
    const { body } = await enviar({ tutorId: TUTOR_ID, cargoIds: [a.cargoId] }).expect(409);
    expect(body.codigoError).toBe('DATOS_ADQUIRIENTE_INCOMPLETOS');
    expect(t.almacen.cargo(a.cargoId).estado).toBe('PENDIENTE');
    expect(t.almacen.facturas).toHaveLength(0);
    await enviar({
      tutorId: TUTOR_ID,
      cargoIds: [b.cargoId],
      adquiriente: { tipo: 'CONSUMIDOR_FINAL' },
    }).expect(201);
  });
});

describe('clínica sin configuración fiscal', () => {
  let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
  beforeAll(async () => {
    t = await prepararAppFacturas({ pacientes });
    await t.iniciar();
  }, 60000);
  afterAll(async () => {
    await t?.cerrar();
  }, 30000);

  it('responde 409 CONFIGURACION_FISCAL_INCOMPLETA al emitir y al abrir una cuenta', async () => {
    const cargo = t.almacen.agregarCargo(CLINICA_A, cargoDe());
    const cabecera = { Authorization: t.token(CLINICA_A, 'CAJERO'), 'X-Sede-Id': SEDE_1 };
    const servidor = () => request(t.app.getHttpServer());
    const { body } = await servidor()
      .post('/api/facturas')
      .set(cabecera)
      .send({ tutorId: TUTOR_ID, cargoIds: [cargo.cargoId] })
      .expect(409);
    expect(body.codigoError).toBe('CONFIGURACION_FISCAL_INCOMPLETA');
    expect(
      (await servidor().get(`/api/cuentas/${TUTOR_ID}`).set(cabecera).expect(409)).body.codigoError,
    ).toBe('CONFIGURACION_FISCAL_INCOMPLETA');
    await servidor().get('/api/cuentas').set(cabecera).expect(409);
    expect(t.almacen.cargo(cargo.cargoId).estado).toBe('PENDIENTE');
  });
});

describe('efecto de emisión que falla', () => {
  let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
  beforeAll(async () => {
    t = await prepararAppFacturas({
      pacientes,
      efectos: [{ ejecutar: jest.fn().mockRejectedValue(new Error('transmisión caída')) }],
    });
    await t.configurarClinica(CLINICA_A);
    await t.iniciar();
  }, 60000);
  afterAll(async () => {
    await t?.cerrar();
  }, 30000);

  it('responde 422 (nunca 5xx) y no deja factura, líneas, cargos facturados ni consecutivo gastado', async () => {
    pacientes.obtenerTutor.mockResolvedValue(tutor);
    const cargo = t.almacen.agregarCargo(CLINICA_A, cargoDe());
    const { body } = await request(t.app.getHttpServer())
      .post('/api/facturas')
      .set('Authorization', t.token(CLINICA_A, 'CAJERO'))
      .set('X-Sede-Id', SEDE_1)
      .send({ tutorId: TUTOR_ID, cargoIds: [cargo.cargoId] })
      .expect(422);
    expect(body.codigoError).toBe('ERROR_INESPERADO');
    expect(t.almacen.facturas).toHaveLength(0);
    expect(t.almacen.lineas).toHaveLength(0);
    expect(t.almacen.cargo(cargo.cargoId).estado).toBe('PENDIENTE');
    const [numeracion] = await t.fiscal.accesoNumeracion.listar(CLINICA_A);
    expect(numeracion.ultimoNumero).toBe(0);
  });
});
