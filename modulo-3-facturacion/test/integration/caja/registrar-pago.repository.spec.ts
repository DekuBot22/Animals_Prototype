// Feature M3-012
import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import request from 'supertest';
import { CONSUMIDOR_FINAL } from '../../../src/domain/model/facturas/adquiriente-factura';
import {
  PAGO_REPOSITORY,
  type PagoRepositoryPort,
} from '../../../src/domain/ports/out/caja/pago.repository.port';
import {
  SESION_CAJA_REPOSITORY,
  type SesionCajaRepositoryPort,
} from '../../../src/domain/ports/out/caja/sesion-caja.repository.port';
import {
  type ContextoTransaccion,
  TRANSACCION_PORT,
  type TransaccionPort,
} from '../../../src/domain/ports/out/transaccion.port';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { clienteDe } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { PrismaFacturaRepository } from '../../../src/infrastructure/adapters/out/persistence/facturas/prisma-factura.repository';
import { OTRO_CAJERO } from '../../support/caja';
import { EMISOR, FACTURA, relojFijo } from '../../support/configuracion-fiscal';
import { prepararAppFacturas } from '../../support/facturar-cuenta';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { pacientesSimulados } from '../../support/pacientes';
import { SEDE_1, USUARIO_1 } from '../../support/tokens';

// Mantener la primera transacción hasta que la segunda espere por ella.
async function observarEspera(tx: ContextoTransaccion) {
  const limite = Date.now() + 5000;
  do {
    const [fila] = await clienteDe(tx).$queryRaw<{ esperando: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_locks
        WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS esperando`;
    if (fila.esperando) return true;
    await esperar(20);
  } while (Date.now() < limite);
  return false;
}

describeConBaseDeDatos('Registrar pago con PostgreSQL', () => {
  let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
  let prisma: PrismaService, pagos: PagoRepositoryPort, transaccion: TransaccionPort;
  let clinicaId: string, otra: string, facturaId: string, sesion: string;
  const http = () => request(t.app.getHttpServer());
  const cabecera = (u = USUARIO_1, c = clinicaId) => ({
    Authorization: t.token(c, 'CAJERO', [SEDE_1], u),
    'X-Sede-Id': SEDE_1,
  });
  const cajas = '/api/cajas/sesiones';
  const abrir = async (u = USUARIO_1, c = clinicaId) =>
    (await http().post(cajas).set(cabecera(u, c)).send({ baseInicial: '100000' }).expect(201)).body
      .sesionCajaId;
  const cerrar = (id = sesion, u = USUARIO_1) =>
    http()
      .post(cajas + '/' + id + '/cierre')
      .set(cabecera(u))
      .send({ efectivoContado: '345000', version: 1 });
  const ruta = () => '/api/facturas/' + facturaId + '/pagos';
  const pagar = (c = clinicaId) =>
    http()
      .post(ruta())
      .set(cabecera(USUARIO_1, c))
      .send({ medio: 'EFECTIVO', valor: '250000', recibido: '260000' });
  const devolver = (id: string, u = USUARIO_1, c = clinicaId) =>
    http()
      .post('/api/pagos/' + id + '/devolucion')
      .set(cabecera(u, c))
      .send({ motivo: 'Cobro equivocado' });
  const resumen = async () =>
    (
      await prisma.$queryRaw<
        { saldo: string; version: number; neto: string; valido: boolean; sinSesion: number }[]
      >`
 SELECT f.saldo::text AS saldo,f.version,
 COALESCE(sum(CASE WHEN p.tipo='PAGO' THEN p.valor ELSE -p.valor END),0)::text AS neto,
 f.saldo>=0 AND COALESCE(sum(CASE WHEN p.tipo='PAGO' THEN p.valor ELSE -p.valor END),0)<=f.total AS valido,
 count(p.id) FILTER (WHERE s.id IS NULL)::int AS "sinSesion"
 FROM factura f LEFT JOIN pago p ON p.factura_id=f.id AND p.clinica_id=f.clinica_id
 LEFT JOIN sesion_caja s ON s.id=p.sesion_caja_id AND s.clinica_id=p.clinica_id
 WHERE f.clinica_id=${clinicaId}::uuid AND f.id=${facturaId}::uuid GROUP BY f.id`
    )[0];
  beforeAll(async () => {
    t = await prepararAppFacturas({
      databaseUrl: TEST_DATABASE_URL,
      pacientes: pacientesSimulados(),
    });
    await t.iniciar();
    prisma = t.app.get(PrismaService);
    pagos = t.app.get(PAGO_REPOSITORY);
    transaccion = t.app.get(TRANSACCION_PORT);
  }, 90000);
  afterAll(async () => {
    await t?.cerrar();
  }, 60000);
  beforeEach(async () => {
    clinicaId = randomUUID();
    otra = randomUUID();
    const resolucion = await prisma.resolucionNumeracion.create({
      data: {
        ...FACTURA,
        clinicaId,
        fechaResolucion: new Date(FACTURA.fechaResolucion),
        vigenteDesde: new Date(FACTURA.vigenteDesde),
        vigenteHasta: new Date(FACTURA.vigenteHasta),
        ultimoNumero: 1n,
        creadoPor: USUARIO_1,
        actualizadoPor: USUARIO_1,
        creadoEn: relojFijo(),
        actualizadoEn: relojFijo(),
      },
    });
    const factura = new PrismaFacturaRepository(prisma);
    facturaId = (
      await transaccion.ejecutar((tx) =>
        factura.insertar(
          {
            clinicaId,
            sedeId: SEDE_1,
            numero: 'FE-1',
            resolucionId: resolucion.id,
            consecutivo: 1,
            origen: 'CUENTA',
            emisor: EMISOR,
            adquiriente: CONSUMIDOR_FINAL,
            emitidaPor: USUARIO_1,
            subtotal: '250000.00',
            total: '250000.00',
            totalImpuestos: '0.00',
            totalRecargos: '0.00',
          },
          tx,
        ),
      )
    ).facturaId;
    sesion = await abrir();
  }, 30000);
  afterEach(async () => {
    jest.restoreAllMocks();
    for (const id of [clinicaId, otra]) {
      await prisma.$executeRaw`DELETE FROM pago WHERE clinica_id=${id}::uuid`;
      await prisma.factura.deleteMany({ where: { clinicaId: id } });
      await prisma.sesionCaja.deleteMany({ where: { clinicaId: id } });
      await prisma.resolucionNumeracion.deleteMany({ where: { clinicaId: id } });
    }
  }, 30000);
  it('NFR-001 y SC-001 dos cobros del saldo completo', async () => {
    let segundo: Promise<request.Response> | undefined;
    let huboEspera = false;
    const leer = pagos.bloquearFactura.bind(pagos);
    jest.spyOn(pagos, 'bloquearFactura').mockImplementationOnce(async (...args) => {
      const f = await leer(...args);
      segundo = pagar().then((r) => r);
      huboEspera = await observarEspera(args[2]);
      return f;
    });
    const primero = await pagar();
    const respuesta = await segundo;
    expect(primero.status).toBe(201);
    expect(respuesta?.status).toBe(409);
    expect(respuesta?.body.codigoError).toBe('PAGO_EXCEDE_SALDO');
    expect(huboEspera).toBe(true);
    expect(await resumen()).toEqual({
      saldo: '0.00',
      version: 2,
      neto: '250000.00',
      valido: true,
      sinSesion: 0,
    });
  }, 30000);
  it('dos devoluciones simultáneas y SC-002 cada movimiento tiene sesión', async () => {
    const { pagoId } = (await pagar().expect(201)).body;
    const resultados = await Promise.all([devolver(pagoId), devolver(pagoId)]);
    expect(resultados.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(resultados.find((r) => r.status === 409)?.body.codigoError).toBe('PAGO_YA_DEVUELTO');
    expect(await resumen()).toMatchObject({
      saldo: '250000.00',
      neto: '0.00',
      version: 3,
      sinSesion: 0,
      valido: true,
    });
    expect(await pagos.listar(clinicaId, facturaId)).toMatchObject([
      { sesionCajaId: sesion },
      { sesionCajaId: sesion },
    ]);
  });
  it('el índice único protege incluso si se omite la lectura de la devolución', async () => {
    const { pagoId } = (await pagar().expect(201)).body;
    await devolver(pagoId).expect(201);
    jest.spyOn(pagos, 'yaDevuelto').mockResolvedValue(false);
    expect((await devolver(pagoId).expect(409)).body.codigoError).toBe('PAGO_YA_DEVUELTO');
    expect(await pagos.listar(clinicaId, facturaId)).toHaveLength(2);
  });
  it('pago y cierre simultáneos con el cierre ganador', async () => {
    const sesiones = t.app.get<SesionCajaRepositoryPort>(SESION_CAJA_REPOSITORY);
    const guardar = sesiones.cerrar.bind(sesiones);
    let pendiente: Promise<request.Response> | undefined;
    let huboEspera = false;
    jest.spyOn(sesiones, 'cerrar').mockImplementationOnce(async (...args) => {
      await guardar(...args);
      pendiente = pagar().then((r) => r);
      huboEspera = await observarEspera(args[4]);
    });
    const c = await cerrar();
    const p = await pendiente;
    expect(c.status).toBe(200);
    expect(huboEspera).toBe(true);
    expect(p?.status).toBe(409);
    expect(p?.body.codigoError).toBe('CAJA_NO_ABIERTA');
    expect(c.body.efectivoEsperado).toBe('100000.00');
    expect(await pagos.listar(clinicaId, facturaId)).toEqual([]);
    expect(await resumen()).toMatchObject({ saldo: '250000.00', version: 1 });
  }, 30000);
  it('pago y cierre simultáneos con el pago ganador', async () => {
    const bloquear = pagos.bloquearCaja.bind(pagos);
    let pendiente: Promise<request.Response> | undefined;
    let huboEspera = false;
    jest.spyOn(pagos, 'bloquearCaja').mockImplementationOnce(async (...args) => {
      const id = await bloquear(...args);
      pendiente = cerrar().then((r) => r);
      huboEspera = await observarEspera(args[3]);
      return id;
    });
    const p = await pagar();
    const c = await pendiente;
    expect(huboEspera).toBe(true);
    expect(p.status).toBe(201);
    expect(c?.status).toBe(200);
    expect(c?.body.efectivoEsperado).toBe('350000.00');
    expect(await pagos.listar(clinicaId, facturaId)).toHaveLength(1);
  }, 30000);
  it('Cerrar', async () => {
    await pagar().expect(201);
    expect((await cerrar().expect(200)).body).toMatchObject({
      efectivoContado: '345000.00',
      efectivoEsperado: '350000.00',
      diferencia: '-5000.00',
      totalesPorMedio: {
        EFECTIVO: { pagos: '250000.00', devoluciones: '0.00', neto: '250000.00' },
      },
    });
  });
  it('la devolución afecta solo al arqueo de quien la hizo', async () => {
    const { pagoId } = (await pagar().expect(201)).body;
    await cerrar().expect(200);
    const segunda = await abrir(OTRO_CAJERO);
    await devolver(pagoId, OTRO_CAJERO).expect(201);
    expect((await cerrar(segunda, OTRO_CAJERO).expect(200)).body.totalesPorMedio.EFECTIVO).toEqual({
      pagos: '0.00',
      devoluciones: '250000.00',
      neto: '-250000.00',
    });
    expect(
      (
        await prisma.sesionCaja.findFirstOrThrow({ where: { clinicaId, id: sesion } })
      ).efectivoEsperado?.toFixed(2),
    ).toBe('350000.00');
  });
  it('aislamiento entre clínicas en lectura, pago y devolución', async () => {
    const { pagoId } = (await pagar().expect(201)).body;
    await abrir(USUARIO_1, otra);
    expect((await pagar(otra).expect(404)).body.codigoError).toBe('FACTURA_NO_ENCONTRADA');
    expect((await devolver(pagoId, USUARIO_1, otra).expect(404)).body.codigoError).toBe(
      'PAGO_NO_ENCONTRADO',
    );
    await http().get(ruta()).set(cabecera(USUARIO_1, otra)).expect(404);
    expect(await pagos.listar(otra, facturaId)).toEqual([]);
    expect(await resumen()).toMatchObject({ version: 2, sinSesion: 0, neto: '250000.00' });
  });
});
