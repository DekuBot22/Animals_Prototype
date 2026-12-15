// Feature M3-003
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { RecargosService } from '../../../src/application/services/configuracion/recargos.service';
import type { Festivo } from '../../../src/domain/model/configuracion/festivo';
import {
  CALENDARIO_FESTIVOS_PORT,
  type CalendarioFestivosPort,
} from '../../../src/domain/ports/out/configuracion/calendario-festivos.port';
import {
  FESTIVO_REPOSITORY,
  type FestivoRepositoryPort,
} from '../../../src/domain/ports/out/configuracion/festivo.repository.port';
import {
  TRANSACCION_PORT,
  type TransaccionPort,
} from '../../../src/domain/ports/out/transaccion.port';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { prepararAppFiscal } from '../../support/configuracion-fiscal';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { FESTIVO } from '../../support/recargos';
import { USUARIO_1 } from '../../support/tokens';

describeConBaseDeDatos('Festivos con PostgreSQL', () => {
  let fiscal: Awaited<ReturnType<typeof prepararAppFiscal>>;
  let prisma: PrismaService;
  let calendario: CalendarioFestivosPort;
  let clinicaId: string;
  let otra: string;
  const ruta = '/admin/festivos';
  const datos = { fecha: '2027-12-25', nombre: 'Receso local' };
  const http = () => request(fiscal.app.getHttpServer());
  const cargar = (anio = 2027) =>
    http()
      .post(ruta + '/cargar-colombia')
      .set('Authorization', fiscal.token(clinicaId))
      .send({ anio });
  const agregar = (id = clinicaId) =>
    http().post(ruta).set('Authorization', fiscal.token(id)).send(datos);
  const quitar = (id: string, clinica = clinicaId) =>
    http()
      .delete(ruta + '/' + id)
      .set('Authorization', fiscal.token(clinica));
  const listar = (id = clinicaId, anio = 2027) =>
    http().get(ruta).set('Authorization', fiscal.token(id)).query({ anio });
  beforeAll(async () => {
    fiscal = await prepararAppFiscal(undefined, TEST_DATABASE_URL);
    await fiscal.iniciar();
    prisma = fiscal.app.get(PrismaService);
    calendario = fiscal.app.get(CALENDARIO_FESTIVOS_PORT);
  }, 60000);
  afterAll(async () => {
    await fiscal?.cerrar();
  }, 60000);
  beforeEach(() => {
    clinicaId = randomUUID();
    otra = randomUUID();
  });
  afterEach(async () => {
    if (!prisma) return;
    const where = { clinicaId: { in: [clinicaId, otra] } };
    await prisma.festivo.deleteMany({ where });
    await prisma.reglaRecargo.deleteMany({ where });
  });
  it('Aislamiento por clínica y año, conserva el manual y audita con hora de PostgreSQL', async () => {
    const hora = async () =>
      (
        await prisma.$queryRaw<Array<{ ahora: Date }>>`SELECT clock_timestamp() AS ahora`
      )[0].ahora.getTime();
    const antes = await hora();
    const { body } = await agregar().expect(201);
    await cargar().expect(200, { creados: 17, existentes: 1 });
    const despues = await hora();
    const filas = await prisma.festivo.findMany({ where: { clinicaId } });
    expect(filas).toHaveLength(18);
    for (const fila of filas) {
      expect(fila.creadoPor).toBe(USUARIO_1);
      expect(fila.creadoEn.getTime()).toBeGreaterThanOrEqual(antes);
      expect(fila.creadoEn.getTime()).toBeLessThanOrEqual(despues);
    }
    await listar(otra).expect(200, { items: [] });
    await listar(clinicaId, 2026).expect(200, { items: [] });
    expect(await calendario.esFestivo(otra, datos.fecha)).toBe(false);
    await quitar(body.id, otra).expect(404);
    await agregar(otra).expect(201);
    const items: Festivo[] = (await listar().expect(200)).body.items;
    expect(items.at(-1)).toEqual({ ...datos, id: body.id, origen: 'MANUAL' });
    expect(items.map((f) => f.fecha)).toEqual(items.map((f) => f.fecha).sort());
    await quitar(body.id).expect(204);
    expect(await calendario.esFestivo(otra, datos.fecha)).toBe(true);
    expect(await calendario.esFestivo(clinicaId, datos.fecha)).toBe(false);
    await cargar().expect(200, { creados: 1, existentes: 17 });
  });
  it('Dos cargas simultáneas crean 18 filas en total', async () => {
    const respuestas = await Promise.all([cargar().expect(200), cargar().expect(200)]);
    for (const { body } of respuestas) expect(body.creados + body.existentes).toBe(18);
    expect(respuestas[0].body.creados + respuestas[1].body.creados).toBe(18);
    expect((await listar().expect(200)).body.items).toHaveLength(18);
  });
  it('Dos altas simultáneas devuelven 201 y 409', async () => {
    const respuestas = await Promise.all([agregar(), agregar()]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(respuestas.find((r) => r.status === 409)?.body.codigoError).toBe('FESTIVO_DUPLICADO');
    await listar().expect(200, { items: [respuestas.find((r) => r.status === 201)?.body] });
  });
  it('Dos borrados simultáneos devuelven 204 y 404', async () => {
    const { body } = await agregar().expect(201);
    const respuestas = await Promise.all([quitar(body.id), quitar(body.id)]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([204, 404]);
    expect(respuestas.find((r) => r.status === 404)?.body.codigoError).toBe(
      'FESTIVO_NO_ENCONTRADO',
    );
    await listar().expect(200, { items: [] });
  });
  it('esFestivo lee la escritura sin confirmar en la transacción recibida', async () => {
    const txs = fiscal.app.get<TransaccionPort>(TRANSACCION_PORT);
    const acceso = fiscal.app.get<FestivoRepositoryPort>(FESTIVO_REPOSITORY);
    const cancelar = new Error('Revertir la prueba');
    await expect(
      txs.ejecutar(async (tx) => {
        await acceso.agregar({ clinicaId, usuarioId: USUARIO_1 }, datos, tx);
        expect(await calendario.esFestivo(clinicaId, datos.fecha, tx)).toBe(true);
        expect(await calendario.esFestivo(otra, datos.fecha, tx)).toBe(false);
        throw cancelar;
      }),
    ).rejects.toBe(cancelar);
    expect(await calendario.esFestivo(clinicaId, datos.fecha)).toBe(false);
  });
  it('Prueba independiente de 2027 con RecargosService antes y después de quitar Navidad', async () => {
    await cargar().expect(200, { creados: 18, existentes: 0 });
    const items: Festivo[] = (await listar().expect(200)).body.items;
    expect(items).toHaveLength(18);
    await http()
      .put('/admin/recargos/FESTIVO')
      .set('Authorization', fiscal.token(clinicaId))
      .send(FESTIVO)
      .expect(200);
    const calcular = () =>
      fiscal.app
        .get(RecargosService)
        .recargo(clinicaId, 'URGENCIA', new Date('2027-12-26T04:30:00Z'), 'America/Bogota');
    const anterior = await calcular();
    expect(anterior?.tipo).toBe('FESTIVO');
    await quitar(items.find((f) => f.fecha === datos.fecha)!.id).expect(204);
    expect(await calcular()).toBeNull();
    expect(anterior?.porcentaje.toFixed(2)).toBe('25.00');
  });
  it('Dos celebraciones en el mismo lunes de 2025 respetan el índice único', async () => {
    await cargar(2025).expect(200, { creados: 17, existentes: 1 });
    await cargar(2025).expect(200, { creados: 0, existentes: 18 });
    expect((await listar(clinicaId, 2025).expect(200)).body.items).toHaveLength(17);
  });
});
