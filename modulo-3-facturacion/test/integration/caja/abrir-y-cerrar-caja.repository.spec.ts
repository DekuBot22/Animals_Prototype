// Feature M3-011
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { OTRO_CAJERO, prepararCaja } from '../../support/caja';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

describeConBaseDeDatos('Abrir y cerrar caja con PostgreSQL', () => {
  let t: Awaited<ReturnType<typeof prepararCaja>>;
  let prisma: PrismaService;
  let clinica: string, otra: string;
  const ruta = '/api/cajas/sesiones';
  const http = () => request(t.app.getHttpServer());
  const abrir = (sede = SEDE_1, usuario = USUARIO_1, id = clinica) =>
    http()
      .post(ruta)
      .set('Authorization', t.token('CAJERO', usuario, id))
      .set('X-Sede-Id', sede)
      .send({ baseInicial: '100.10' });
  const cerrar = (sesion: string, id = clinica) =>
    http()
      .post(ruta + '/' + sesion + '/cierre')
      .set('Authorization', t.token('CAJERO', USUARIO_1, id))
      .send({ version: 1, efectivoContado: '90.20', observaciones: ' Conteo ' });
  const actual = (id = clinica) =>
    http()
      .get(ruta + '/actual')
      .set('Authorization', t.token('CAJERO', USUARIO_1, id));
  const listar = (id = clinica) =>
    http()
      .get(ruta)
      .set('Authorization', t.token('ADMIN_CLINICA', USUARIO_1, id));
  beforeAll(async () => {
    t = await prepararCaja({ databaseUrl: TEST_DATABASE_URL });
    prisma = t.app.get(PrismaService);
  }, 90000);
  afterAll(async () => {
    await t?.cerrar();
  }, 90000);
  beforeEach(() => {
    clinica = randomUUID();
    otra = randomUUID();
  });
  afterEach(async () => {
    if (prisma)
      await prisma.$executeRaw`DELETE FROM sesion_caja WHERE clinica_id IN (${clinica}::uuid,${otra}::uuid)`;
  });
  it('NFR-001: dos aperturas simultáneas del mismo cajero en sedes distintas dejan una sola fila abierta', async () => {
    const respuestas = await Promise.all([abrir(), abrir(SEDE_2)]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(respuestas.find((r) => r.status === 409)?.body.codigoError).toBe('CAJA_YA_ABIERTA');
    const filas =
      await prisma.$queryRaw`SELECT estado FROM sesion_caja WHERE clinica_id=${clinica}::uuid AND cajero_id=${USUARIO_1}::uuid`;
    expect(filas).toEqual([{ estado: 'ABIERTA' }]);
  }, 30000);
  it('Dos cierres simultáneos dejan un único arqueo y SESION_CAJA_CERRADA', async () => {
    const {
      body: { sesionCajaId: id },
    } = await abrir().expect(201);
    const respuestas = await Promise.all([cerrar(id), cerrar(id)]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(respuestas.find((r) => r.status === 409)?.body.codigoError).toBe('SESION_CAJA_CERRADA');
    const arqueo = respuestas.find((r) => r.status === 200)?.body;
    expect(arqueo).toMatchObject({
      efectivoEsperado: '100.10',
      efectivoContado: '90.20',
      diferencia: '-9.90',
      totalesPorMedio: { EFECTIVO: { neto: '0.00' } },
    });
    expect((await listar().expect(200)).body.items).toMatchObject([
      {
        ...arqueo,
        version: 2,
        estado: 'CERRADA',
        cerradaEn: expect.any(String),
        observaciones: 'Conteo',
      },
    ]);
    const [medicion] = await prisma.$queryRaw<{ cerradas: number; completas: number }[]>`
      SELECT count(*)::int AS cerradas,
        count(*) FILTER (WHERE cerrada_en IS NOT NULL AND efectivo_contado IS NOT NULL
          AND efectivo_esperado IS NOT NULL AND diferencia IS NOT NULL
          AND totales_por_medio IS NOT NULL)::int AS completas
      FROM sesion_caja WHERE clinica_id=${clinica}::uuid AND estado='CERRADA'`;
    expect(medicion).toEqual({ cerradas: 1, completas: 1 });
    await abrir().expect(201);
  }, 30000);
  it('SC-001: el CHECK rechaza cerrar sin arqueo y deja la sesión abierta', async () => {
    const {
      body: { sesionCajaId: id },
    } = await abrir().expect(201);
    await expect(
      prisma.$executeRaw`UPDATE sesion_caja SET estado='CERRADA',cerrada_en=now() WHERE clinica_id=${clinica}::uuid AND id=${id}::uuid`,
    ).rejects.toThrow(/sesion_caja_arqueo/);
    expect((await actual().expect(200)).body.sesionCajaId).toBe(id);
  });
  it('Aislamiento por clínica en apertura, actual, cierre y arqueos', async () => {
    const a = (await abrir().expect(201)).body.sesionCajaId;
    await actual(otra).expect(409);
    expect((await listar(otra).expect(200)).body.total).toBe(0);
    const b = (await abrir(SEDE_1, USUARIO_1, otra).expect(201)).body.sesionCajaId;
    expect((await actual(otra).expect(200)).body.sesionCajaId).toBe(b);
    expect((await cerrar(a, otra).expect(404)).body.codigoError).toBe('SESION_CAJA_NO_ENCONTRADA');
    expect((await actual().expect(200)).body.sesionCajaId).toBe(a);
    await cerrar(a).expect(200);
    expect((await listar(otra).expect(200)).body.items).toMatchObject([
      { sesionCajaId: b, estado: 'ABIERTA' },
    ]);
    expect((await listar().expect(200)).body.items).toMatchObject([
      { sesionCajaId: a, estado: 'CERRADA' },
    ]);
  });
  it('Arqueos filtrados por fechas locales inclusivas, sede y cajero, en orden y paginados', async () => {
    const fijar = async (id: string, hora: string) =>
      prisma.$executeRaw`UPDATE sesion_caja SET abierta_en=${hora}::timestamptz WHERE clinica_id=${clinica}::uuid AND id=${id}::uuid`;
    const anterior = (await abrir().expect(201)).body.sesionCajaId;
    await cerrar(anterior).expect(200);
    await fijar(anterior, '2026-12-31T04:59:59Z');
    const a = (await abrir().expect(201)).body.sesionCajaId;
    await cerrar(a).expect(200);
    await fijar(a, '2026-12-31T05:00:00Z');
    const b = (await abrir(SEDE_2).expect(201)).body.sesionCajaId;
    await fijar(b, '2027-01-01T04:59:59.999Z');
    const c = (await abrir(SEDE_2, OTRO_CAJERO).expect(201)).body.sesionCajaId;
    await fijar(c, '2027-01-01T05:00:00Z');
    const buscar = async (filtro: object) => (await listar().query(filtro).expect(200)).body;
    const dia = { desde: '2026-12-31', hasta: '2026-12-31' };
    expect((await buscar(dia)).items).toMatchObject([{ sesionCajaId: b }, { sesionCajaId: a }]);
    expect((await buscar({ ...dia, sedeId: SEDE_2, cajeroId: USUARIO_1 })).items).toMatchObject([
      { sesionCajaId: b },
    ]);
    expect((await buscar({ cajeroId: OTRO_CAJERO })).items).toMatchObject([{ sesionCajaId: c }]);
    expect(await buscar({ tamanoPagina: 1, pagina: 2 })).toMatchObject({
      total: 4,
      items: [{ sesionCajaId: b }],
    });
  });
});
