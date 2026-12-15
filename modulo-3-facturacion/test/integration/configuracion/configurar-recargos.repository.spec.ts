// Feature M3-002
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { RecargosService } from '../../../src/application/services/configuracion/recargos.service';
import { validarRegla } from '../../../src/domain/model/configuracion/regla-recargo';
import {
  REGLA_RECARGO_REPOSITORY,
  type ReglaRecargoRepositoryPort,
} from '../../../src/domain/ports/out/configuracion/regla-recargo.repository.port';
import {
  TRANSACCION_PORT,
  type TransaccionPort,
} from '../../../src/domain/ports/out/transaccion.port';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { prepararAppFiscal, USUARIO_2 } from '../../support/configuracion-fiscal';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { NOCHE, FESTIVO } from '../../support/recargos';
import { USUARIO_1 } from '../../support/tokens';

describeConBaseDeDatos('Recargos con PostgreSQL', () => {
  let fiscal: Awaited<ReturnType<typeof prepararAppFiscal>>;
  let prisma: PrismaService;
  let clinicaId: string;
  let otra: string;
  const ruta = '/admin/recargos';
  const http = () => request(fiscal.app.getHttpServer());
  const guardar = (datos: object = NOCHE, id = clinicaId, usuario = USUARIO_1, tipo = 'NOCTURNO') =>
    http()
      .put(ruta + '/' + tipo)
      .set('Authorization', fiscal.token(id, 'ADMIN_CLINICA', usuario))
      .send(datos);
  const listar = (id = clinicaId) => http().get(ruta).set('Authorization', fiscal.token(id));
  beforeAll(async () => {
    fiscal = await prepararAppFiscal(undefined, TEST_DATABASE_URL);
    await fiscal.iniciar();
    prisma = fiscal.app.get(PrismaService);
  }, 60000);
  afterAll(async () => {
    await fiscal?.cerrar();
  }, 60000);
  beforeEach(() => {
    clinicaId = randomUUID();
    otra = randomUUID();
  });
  afterEach(async () => {
    if (prisma)
      await prisma.reglaRecargo.deleteMany({ where: { clinicaId: { in: [clinicaId, otra] } } });
  });
  it('Aislamiento de clínica y tipo, horas y decimales de ida y vuelta', async () => {
    await guardar().expect(200);
    await listar(otra).expect(200, { items: [] });
    await guardar(
      { ...NOCHE, porcentaje: '9.35', horaInicio: '00:00', horaFin: '23:59' },
      otra,
    ).expect(200);
    await guardar(FESTIVO, clinicaId, USUARIO_1, 'FESTIVO').expect(200);
    await guardar({ ...NOCHE, activa: false, version: 1 }).expect(200);
    await listar(otra).expect(200, {
      items: [
        {
          ...NOCHE,
          tipo: 'NOCTURNO',
          horaInicio: '00:00',
          horaFin: '23:59',
          porcentaje: '9.35',
          version: 1,
        },
      ],
    });
    await listar().expect(200, {
      items: [
        { ...NOCHE, tipo: 'NOCTURNO', porcentaje: '30.00', activa: false, version: 2 },
        { ...FESTIVO, tipo: 'FESTIVO', porcentaje: '25.00', version: 1 },
      ],
    });
  });
  it('Auditoría con hora de PostgreSQL y simulación sin escrituras', async () => {
    const hora = async () =>
      (
        await prisma.$queryRaw<Array<{ ahora: Date }>>`SELECT clock_timestamp() AS ahora`
      )[0].ahora.getTime();
    const leer = () => prisma.reglaRecargo.findFirstOrThrow({ where: { clinicaId } });
    const antes = await hora();
    await guardar().expect(200);
    const inicial = await leer();
    expect(inicial).toMatchObject({
      creadoPor: USUARIO_1,
      actualizadoPor: USUARIO_1,
      actualizadoEn: inicial.creadoEn,
    });
    expect(inicial.creadoEn.getTime()).toBeGreaterThanOrEqual(antes);
    const inicioCambio = await hora();
    expect(inicial.creadoEn.getTime()).toBeLessThanOrEqual(inicioCambio);
    await guardar({ ...NOCHE, version: 1, porcentaje: '15' }, clinicaId, USUARIO_2).expect(200);
    const final = await leer();
    expect(final).toMatchObject({
      id: inicial.id,
      creadoPor: USUARIO_1,
      creadoEn: inicial.creadoEn,
      actualizadoPor: USUARIO_2,
      version: 2,
    });
    expect(final.actualizadoEn.getTime()).toBeGreaterThanOrEqual(inicioCambio);
    expect(final.actualizadoEn.getTime()).toBeLessThanOrEqual(await hora());
    await http()
      .get(ruta + '/simulacion')
      .set('Authorization', fiscal.token(clinicaId))
      .query({ fechaHora: '2026-12-22T23:00:00-05:00', categoriaServicio: 'URGENCIA' })
      .expect(200, { tipo: 'NOCTURNO', porcentaje: '15.00' });
    expect(await leer()).toEqual(final);
  });
  it('El servicio lee la regla aún sin confirmar en la transacción del llamador', async () => {
    const transaccion = fiscal.app.get<TransaccionPort>(TRANSACCION_PORT);
    const reglas = fiscal.app.get<ReglaRecargoRepositoryPort>(REGLA_RECARGO_REPOSITORY);
    const recargos = fiscal.app.get(RecargosService);
    const cancelar = new Error('Revertir la transacción de prueba');
    await expect(
      transaccion.ejecutar(async (tx) => {
        const cambio = { clinicaId, usuarioId: USUARIO_1 };
        expect(await reglas.crear(cambio, validarRegla('NOCTURNO', NOCHE), tx)).toBe(true);
        const resultado = await recargos.recargo(
          clinicaId,
          'URGENCIA',
          new Date('2026-12-23T03:55:00Z'),
          'America/Bogota',
          tx,
        );
        expect(resultado?.porcentaje.toFixed(2)).toBe('30.00');
        throw cancelar;
      }),
    ).rejects.toBe(cancelar);
    await listar().expect(200, { items: [] });
  });
  it.each(['crear', 'editar'])(
    'Dos PUT simultáneos al %s dejan una escritura y un 409',
    async (operacion) => {
      const version = operacion === 'editar' ? 1 : undefined;
      if (version) await guardar().expect(200);
      const respuestas = await Promise.all(
        ['15', '25'].map((porcentaje) => guardar({ ...NOCHE, porcentaje, version })),
      );
      expect(respuestas.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(respuestas.find((r) => r.status === 409)?.body.codigoError).toBe(
        'VERSION_EN_CONFLICTO',
      );
      await listar().expect(200, { items: [respuestas.find((r) => r.status === 200)?.body] });
    },
  );
});
