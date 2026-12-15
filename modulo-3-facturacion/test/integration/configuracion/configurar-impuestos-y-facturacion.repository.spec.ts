// Feature M3-001
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { NumeracionService } from '../../../src/application/services/configuracion/numeracion.service';
import {
  RESOLUCION_NUMERACION_REPOSITORY,
  type ResolucionNumeracionRepositoryPort,
} from '../../../src/domain/ports/out/configuracion/resolucion-numeracion.repository.port';
import {
  TRANSACCION_PORT,
  type TransaccionPort,
} from '../../../src/domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { clienteDe } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import {
  conClinica,
  EMISOR,
  FACTURA,
  HOY,
  prepararAppFiscal,
  relojFijo,
  USUARIO_2,
} from '../../support/configuracion-fiscal';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { USUARIO_1 } from '../../support/tokens';

describeConBaseDeDatos('Configuración fiscal con PostgreSQL', () => {
  let fiscal: Awaited<ReturnType<typeof prepararAppFiscal>>;
  let prisma: PrismaService;
  let transaccion: TransaccionPort;
  let clinicaId: string;
  let otraClinica: string;
  let ahora: Date;
  const auth = () => fiscal.token(clinicaId);
  const http = () => request(fiscal.app.getHttpServer());
  const alta = (datos: object = FACTURA, token = auth()) =>
    http().post('/admin/numeraciones').set('Authorization', token).send(datos);
  const listado = (ruta: string, token = auth()) => http().get(ruta).set('Authorization', token);
  const emisor = (datos: object = EMISOR, token = auth()) =>
    http().put('/admin/configuracion-fiscal').set('Authorization', token).send(datos);
  const tarifa = (datos: object, token = auth()) =>
    http().post('/admin/impuestos').set('Authorization', token).send(datos);
  const tomarNumero = () =>
    conClinica(
      fiscal.app.get(ContextoPeticionService),
      () =>
        transaccion.ejecutar((tx) =>
          fiscal.app.get(NumeracionService).siguiente(clinicaId, 'FACTURA', HOY, tx),
        ),
      clinicaId,
    );

  beforeAll(async () => {
    fiscal = await prepararAppFiscal({ ahora: () => ahora }, TEST_DATABASE_URL);
    await fiscal.iniciar();
    prisma = fiscal.app.get(PrismaService);
    transaccion = fiscal.app.get(TRANSACCION_PORT);
  }, 60_000);
  beforeEach(() => {
    clinicaId = randomUUID();
    otraClinica = randomUUID();
    ahora = relojFijo();
  });
  afterEach(async () => {
    if (!prisma) return;
    for (const id of [clinicaId, otraClinica]) {
      await prisma.resolucionNumeracion.deleteMany({ where: { clinicaId: id } });
      await prisma.tarifaImpuesto.deleteMany({ where: { clinicaId: id } });
      await prisma.configuracionFiscal.deleteMany({ where: { clinicaId: id } });
    }
  });
  afterAll(async () => {
    await fiscal?.cerrar();
  }, 60_000);

  it('Acceso a datos y aislamiento de las tres tablas: cada clínica lee y actualiza las suyas', async () => {
    const tokenB = fiscal.token(otraClinica, 'ADMIN_CLINICA', USUARIO_2);
    await emisor().expect(200);
    await listado('/admin/configuracion-fiscal', tokenB).expect(404);
    await emisor({ ...EMISOR, razonSocial: 'Otra Clínica' }, tokenB).expect(200);
    await emisor({ ...EMISOR, version: 1, razonSocial: 'Patitas Oeste' }).expect(200);
    expect(
      (await listado('/admin/configuracion-fiscal', tokenB).expect(200)).body.razonSocial,
    ).toBe('Otra Clínica');

    await tarifa({ categoria: 'GENERAL', vigenteDesde: HOY, porcentaje: '23.50' }).expect(201);
    expect((await listado('/admin/impuestos', tokenB).expect(200)).body.items[0].porcentaje).toBe(
      '19.00',
    );
    expect((await listado('/admin/impuestos').expect(200)).body.items[0].porcentaje).toBe('23.50');

    const { body: original } = await alta().expect(201);
    await alta(FACTURA, tokenB).expect(201);
    await alta({ ...FACTURA, prefijo: 'FC' }).expect(201);
    expect((await listado('/admin/numeraciones', tokenB).expect(200)).body.items).toEqual([
      expect.objectContaining({ prefijo: 'FE', activa: true, ultimoNumero: null }),
    ]);
    expect((await listado('/admin/numeraciones').expect(200)).body.items).toContainEqual(
      expect.objectContaining({ resolucionId: original.resolucionId, activa: false }),
    );

    await expect(tomarNumero()).resolves.toMatchObject({ prefijo: 'FC', numero: 1 });
    expect(
      (await listado('/admin/numeraciones', tokenB).expect(200)).body.items[0].ultimoNumero,
    ).toBeNull();
  });

  it('Auditoría: cambiar un porcentaje en la misma fecha actualiza la fila y conserva su creación', async () => {
    const horaDeBase = async () => {
      const [{ hora }] = await prisma.$queryRaw<
        Array<{ hora: Date }>
      >`SELECT clock_timestamp() AS hora`;
      return hora.getTime();
    };
    const antesDeCrear = await horaDeBase();
    await listado('/admin/impuestos', fiscal.token(clinicaId, 'CAJERO')).expect(200);
    const donde = { clinicaId, categoria: 'GENERAL' };
    const inicial = await prisma.tarifaImpuesto.findFirstOrThrow({ where: donde });
    expect(inicial).toMatchObject({
      creadoPor: USUARIO_1,
      actualizadoPor: USUARIO_1,
      actualizadoEn: inicial.creadoEn,
    });
    expect(inicial.creadoEn.getTime()).toBeGreaterThanOrEqual(antesDeCrear);
    expect(inicial.creadoEn.getTime()).toBeLessThanOrEqual(await horaDeBase());
    ahora = new Date('2027-01-01T04:35:00.000Z');
    const token = fiscal.token(clinicaId, 'ADMIN_CLINICA', USUARIO_2);
    const antesDeActualizar = await horaDeBase();
    await tarifa({ categoria: 'GENERAL', vigenteDesde: HOY, porcentaje: '21' }, token).expect(201);
    const final = await prisma.tarifaImpuesto.findFirstOrThrow({ where: donde });
    expect(final).toMatchObject({
      id: inicial.id,
      creadoPor: USUARIO_1,
      creadoEn: inicial.creadoEn,
      actualizadoPor: USUARIO_2,
    });
    expect(final.actualizadoEn.getTime()).toBeGreaterThanOrEqual(antesDeActualizar);
    expect(final.actualizadoEn.getTime()).toBeLessThanOrEqual(await horaDeBase());
    expect(final.porcentaje.toFixed(2)).toBe('21.00');
    expect(await prisma.tarifaImpuesto.count({ where: donde })).toBe(1);
  });

  it('NFR-001: veinte transacciones simultáneas dan los números 1 a 20 sin repeticiones ni saltos', async () => {
    await alta().expect(201);
    const resultados = await Promise.all(Array.from({ length: 20 }, tomarNumero));
    expect(resultados.map(({ numero }) => numero).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
  }, 30_000);

  it('NFR-001: una transacción revertida no consume su número', async () => {
    await alta().expect(201);
    const servicio = fiscal.app.get(NumeracionService);
    await expect(
      conClinica(
        fiscal.app.get(ContextoPeticionService),
        () =>
          transaccion.ejecutar(async (tx) => {
            expect((await servicio.siguiente(clinicaId, 'FACTURA', HOY, tx)).numero).toBe(1);
            throw new Error('Revertir emisión');
          }),
        clinicaId,
      ),
    ).rejects.toThrow('Revertir emisión');
    await expect(tomarNumero()).resolves.toMatchObject({ numero: 1 });
    await expect(tomarNumero()).resolves.toMatchObject({ numero: 2 });
  });

  it('FOR UPDATE: bloquearActiva espera el bloqueo de la fila en otra transacción', async () => {
    await alta().expect(201);
    const acceso = fiscal.app.get<ResolucionNumeracionRepositoryPort>(
      RESOLUCION_NUMERACION_REPOSITORY,
    );
    // La primera transacción mantiene la fila bloqueada hasta que se comprueba la segunda.
    await transaccion.ejecutar(async (primera) => {
      await clienteDe(primera).$queryRaw`
        SELECT id FROM resolucion_numeracion WHERE clinica_id = ${clinicaId}::uuid AND activa FOR UPDATE
      `;
      await expect(
        transaccion.ejecutar(async (segunda) => {
          await clienteDe(segunda).$executeRaw`SET LOCAL lock_timeout = '200ms'`;
          return acceso.bloquearActiva(clinicaId, 'FACTURA', segunda);
        }),
      ).rejects.toMatchObject({ code: 'P2010', meta: { code: '55P03' } });
    });
  });

  it('Altas simultáneas: dos registros del mismo tipo terminan con una sola activa', async () => {
    await Promise.all([alta().expect(201), alta({ ...FACTURA, prefijo: 'FB' }).expect(201)]);
    const { body } = await listado('/admin/numeraciones').expect(200);
    expect(body.items).toHaveLength(2);
    expect(body.items.filter((item: { activa: boolean }) => item.activa)).toHaveLength(1);
  });

  it('SC-002: dos altas simultáneas de distintos tipos con prefijo y rango solapados dan 201 y 400', async () => {
    const respuestas = await Promise.all([
      alta(),
      alta({ tipoDocumento: 'NOTA_CREDITO', prefijo: 'FE', rangoDesde: 5000, rangoHasta: 6000 }),
    ]);
    expect(respuestas.map(({ status }) => status).sort()).toEqual([201, 400]);
    expect(respuestas.find(({ status }) => status === 400)?.body.codigoError).toBe(
      'RESOLUCION_INVALIDA',
    );
    const { body } = await listado('/admin/numeraciones').expect(200);
    expect(body.items).toEqual([
      expect.objectContaining({
        resolucionId: respuestas.find(({ status }) => status === 201)?.body.resolucionId,
        activa: true,
      }),
    ]);
  });

  it('Siembra simultánea: las dos peticiones reciben las mismas dos tarifas', async () => {
    const [una, dos] = await Promise.all([
      listado('/admin/impuestos').expect(200),
      listado('/admin/impuestos', fiscal.token(clinicaId, 'CAJERO', USUARIO_2)).expect(200),
    ]);
    expect(una.body).toEqual(dos.body);
    expect(una.body.items).toHaveLength(2);
    expect(await prisma.tarifaImpuesto.count({ where: { clinicaId } })).toBe(2);
  });

  it('Emisor simultáneo: una creación devuelve 200 y la otra 409', async () => {
    const respuestas = await Promise.all([
      emisor(),
      emisor({ ...EMISOR, razonSocial: 'Otro intento' }),
    ]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(respuestas.find((r) => r.status === 409)?.body.codigoError).toBe('VERSION_EN_CONFLICTO');
    expect((await listado('/admin/configuracion-fiscal').expect(200)).body).toEqual(
      respuestas.find((r) => r.status === 200)?.body,
    );
  });
});
