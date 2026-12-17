// Feature M3-005
import request from 'supertest';
import { AltaRegistradaConsumer } from '../../src/infrastructure/adapters/in/messaging/cargos/alta-registrada.consumer';
import { avisoAlta, entregar } from '../support/alta-registrada';
import { cargoDe, prepararAppFacturas, TUTOR_ID } from '../support/facturar-cuenta';
import { pacientesSimulados } from '../support/pacientes';
import { SEDE_1 } from '../support/tokens';

let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
beforeAll(async () => {
  t = await prepararAppFacturas({ pacientes: pacientesSimulados() });
  await t.iniciar();
}, 60000);
afterAll(async () => {
  await t?.cerrar();
}, 30000);

it('Libera evoluciones', async () => {
  const a = avisoAlta();
  const { clinicaId, datos } = a;
  datos.tutor.tutorId = TUTOR_ID;
  datos.sedeId = SEDE_1;
  await t.configurarClinica(clinicaId);
  const ids = [1, 2, 3].map(
    (i) =>
      t.almacen.agregarCargo(
        clinicaId,
        cargoDe({
          descripcion: 'Evolución ' + i,
          hospitalizacionId: datos.hospitalizacionId,
          mascotaId: datos.mascota.mascotaId,
        }),
      ).cargoId,
  );
  const h = { Authorization: t.token(clinicaId), 'X-Sede-Id': SEDE_1 };
  const http = () => request(t.app.getHttpServer());
  const cuentas = async () => (await http().get('/api/cuentas').set(h).expect(200)).body.items;
  const grupos = async () =>
    (
      await http()
        .get('/api/cuentas/' + TUTOR_ID)
        .set(h)
        .expect(200)
    ).body.grupos;
  const emitir = (cargoIds: string[]) =>
    http().post('/api/facturas').set(h).send({ tutorId: TUTOR_ID, cargoIds });
  expect(await cuentas()).toMatchObject([{ hospitalizacionEnCurso: true, cargosPendientes: 3 }]);
  expect(await grupos()).toMatchObject([
    { liquidada: false, hospitalizacionId: datos.hospitalizacionId },
  ]);
  expect((await emitir(ids).expect(409)).body.codigoError).toBe('HOSPITALIZACION_EN_CURSO');
  const canal = await entregar(t.app.get(AltaRegistradaConsumer), a);
  expect(canal.publicaciones).toEqual([]);
  expect(await cuentas()).toMatchObject([{ hospitalizacionEnCurso: false, cargosPendientes: 4 }]);
  const detalle = await grupos();
  expect(detalle).toMatchObject([
    {
      liquidada: true,
      hospitalizacionId: datos.hospitalizacionId,
      cargos: [
        ...ids.map((cargoId) => ({ cargoId })),
        { tipo: 'ESTANCIA', descripcion: 'Estancia en G-03 (General)' },
      ],
    },
  ]);
  await emitir(detalle[0].cargos.map((c: { cargoId: string }) => c.cargoId)).expect(201);
  expect(await cuentas()).toEqual([]);
});
