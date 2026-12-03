// Feature M1-011
/* eslint-disable @typescript-eslint/no-explicit-any -- las respuestas JSON de la API son dinámicas */
// Emitir receta, de punta a punta: la app de M1 con el módulo REAL del contexto `clinica` (los 3
// endpoints de la receta, la regla y el efecto que M1-011 registra al arrancar en el registro de
// M1-009, `FarmaciaHttpClient` apuntando a una Farmacia HTTP simulada que responde como
// `docs/contratos-integracion.md`) y los contextos `registro` y `catalogos` reales, con el acceso a
// datos, el outbox, el contador de consecutivos y la transacción en memoria y un reloj fijo (22:55 del
// 1 de dic de 2026 en Bogotá: el día de la clínica es 2026-12-01, aunque en UTC ya sea el 2). Todo va
// por la API (servicios, mascotas, atenciones, receta). Cada escenario de la spec lleva su nombre.
// Lo que M4-008 hace con el aviso no se prueba aquí: se prueba que el aviso correcto queda en el
// outbox, en la misma transacción (y el contrato, en test/contract).
import request from 'supertest';
import { RegistroDeExtensionesDeReceta } from '../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-receta';
import { RegistroDeExtensionesDeServiciosEInsumos } from '../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-servicios-e-insumos';
import { crearAppClinica, type AppClinica } from '../support/app-clinica';
import {
  PRODUCTO_ANTIBIOTICO_ID,
  productoAntibiotico,
  responderEstado,
} from '../support/farmacia-simulada';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1 } from '../support/tokens';

const CLINICA_B = '55555555-5555-4555-8555-555555555555';
const OTRO_VETERINARIO = '99999999-9999-4999-8999-999999999999';
const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const TARJETA = 'MV-12345';
const MENSAJE_NO_EDITABLE = 'La atención ya está finalizada; use una adenda.';
const MENSAJE_NO_ES_AUTOR =
  'Solo el veterinario que inició la atención puede editarla o finalizarla.';
const MENSAJE_SIN_ITEMS = 'La receta necesita al menos un medicamento.';
const MENSAJE_VENCIMIENTO = 'La receta vence entre 1 y 90 días después de emitirse.';
const MENSAJE_RECETA = 'La receta no existe.';
const MENSAJE_VERSION = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';

let m1: AppClinica;
let canino: string;

const tokenDe = (roles: string[], clinicaId: string | null = CLINICA_A, extra = {}) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1], ...extra }));
const dra = (extra = {}) =>
  tokenDe(['VETERINARIO'], CLINICA_A, {
    nombre: 'Dra. Laura Gómez',
    tarjetaProfesional: TARJETA,
    ...extra,
  });
const colega = () => dra({ sub: OTRO_VETERINARIO, nombre: 'Dr. Pablo Ruiz' });
const recepcion = () => tokenDe(['RECEPCIONISTA']);
const admin = (clinicaId = CLINICA_A) => tokenDe(['ADMIN_CLINICA'], clinicaId);
const como = (token: string, r: request.Test, sede: string | null = null) =>
  sede
    ? r.set('Authorization', `Bearer ${token}`).set('X-Sede-Id', sede)
    : r.set('Authorization', `Bearer ${token}`);

const abrir = (token: string, cuerpo: object) =>
  como(token, request(m1.url).post('/api/atenciones'), SEDE_1).send(cuerpo);
const ver = (token: string, id: string) =>
  como(token, request(m1.url).get(`/api/atenciones/${id}`));
const finalizar = (token: string, id: string, version: number) =>
  como(token, request(m1.url).post(`/api/atenciones/${id}/finalizar`)).send({ version });
const descartar = (token: string, id: string) =>
  como(token, request(m1.url).delete(`/api/atenciones/${id}`));
const recetear = (token: string, id: string, cuerpo: object, sede: string | null = null) =>
  como(token, request(m1.url).put(`/api/atenciones/${id}/receta`), sede).send(cuerpo);
const quitarReceta = (token: string, id: string) =>
  como(token, request(m1.url).delete(`/api/atenciones/${id}/receta`));
const imprimir = (token: string, recetaId: string) =>
  como(token, request(m1.url).get(`/api/recetas/${recetaId}`));

const amoxicilina = (cambios: object = {}) => ({
  productoId: PRODUCTO_ANTIBIOTICO_ID,
  descripcion: 'Amoxicilina 250 mg tabletas',
  cantidad: '14',
  unidad: 'TABLETA',
  indicaciones: '1 tableta cada 12 horas por 7 días',
  ...cambios,
});
const externo = (cambios: object = {}) => ({
  descripcion: 'Probiótico oral en pasta',
  cantidad: '1',
  unidad: 'TUBO',
  indicaciones: '2 cm al día por 5 días',
  ...cambios,
});

let documento = 5_000_000_000;
async function tutorNuevo(): Promise<string> {
  const res = await como(recepcion(), request(m1.url).post('/api/tutores'))
    .send({
      tipoDocumento: 'CC',
      numeroDocumento: String(++documento),
      nombres: 'Ana',
      apellidos: 'Pérez',
      email: 'ana@example.com',
      telefono: '3001234567',
    })
    .expect(201);
  return res.body.tutorId;
}
async function mascotaNueva(tutorId: string) {
  const { body } = await como(recepcion(), request(m1.url).post('/api/mascotas'))
    .send({
      tutorId,
      nombre: 'Luna',
      especieId: canino,
      sexo: 'HEMBRA',
      esterilizado: false,
      tamano: 'MEDIANO',
      fechaNacimiento: '2024-03-10',
    })
    .expect(201);
  return body.mascotaId as string;
}
let codigo = 0;
async function servicioNuevo() {
  const res = await como(admin(), request(m1.url).post('/admin/servicios'))
    .send({
      codigo: `SRV-${++codigo}`,
      nombre: 'Consulta general',
      categoria: 'CONSULTA',
      duracionMin: 30,
      agendable: true,
      precioBase: '60000',
      categoriaImpuesto: 'GENERAL',
    })
    .expect(201);
  return res.body as { servicioId: string };
}
/** Una atención de la doctora con un servicio (lista para finalizar), de una mascota nueva. */
async function atencionConServicio() {
  const tutorId = await tutorNuevo();
  const mascotaId = await mascotaNueva(tutorId);
  const { body } = await abrir(dra(), { mascotaId, tipo: 'CONSULTA' }).expect(201);
  const servicio = await servicioNuevo();
  await como(dra(), request(m1.url).post(`/api/atenciones/${body.atencionId}/servicios`))
    .send({ servicioId: servicio.servicioId, cantidad: 1 })
    .expect(201);
  return { atencionId: body.atencionId as string, mascotaId, tutorId };
}
const version = async (atencionId: string) =>
  (await ver(dra(), atencionId).expect(200)).body.version as number;
const avisos = (tipo: string) => m1.dobles.outbox.filas.filter((f) => f.tipoEvento === tipo);
const contador = (clinicaId = CLINICA_A) =>
  m1.dobles.mascotas.contadores.get(`${clinicaId}|RECETA`) ?? 0;
const recetas = () => [...m1.dobles.recetas.recetas.values()];

/** Arma la receta con la versión vigente de la atención y devuelve la respuesta. */
async function armar(atencionId: string, cuerpo: object = { items: [amoxicilina()] }) {
  return recetear(dra(), atencionId, { version: await version(atencionId), ...cuerpo }).expect(200);
}

beforeAll(async () => {
  m1 = await crearAppClinica();
  const r = await como(admin(), request(m1.url).get('/api/especies')).expect(200);
  canino = (r.body.items as Array<{ codigo: string; especieId: string }>).find(
    (e) => e.codigo === 'CANINO',
  )!.especieId;
});
afterAll(async () => {
  await m1.app.close();
  await m1.farmacia.cerrar();
});
beforeEach(() => {
  m1.dobles.reiniciar();
  m1.farmacia.reiniciar();
  // `reiniciar` vacía el registro de extensiones: M1-010 y M1-011 vuelven a enchufarse como al arrancar.
  m1.app.get(RegistroDeExtensionesDeServiciosEInsumos).registrar();
  m1.app.get(RegistroDeExtensionesDeReceta).registrar();
  m1.farmacia.productos = [productoAntibiotico()];
});

describe('Enchufe con la finalización de M1-009', () => {
  it('al arrancar, M1-011 registra su regla, su efecto y su complemento del detalle; registrar dos veces deja uno de cada uno', () => {
    const registro = m1.app.get(RegistroDeExtensionesDeReceta);
    registro.registrar();
    registro.registrar();
    expect(m1.dobles.extensiones.reglas()).toHaveLength(1);
    // Un efecto de M1-010 (vacunas) y el de M1-011 (receta).
    expect(m1.dobles.extensiones.efectos()).toHaveLength(2);
    expect(m1.dobles.extensiones.complementosDeDetalle().map((c) => c.campo)).toEqual(['receta']);
  });
});

describe('Historia 1: el veterinario emite una receta', () => {
  it('Receta emitida: un borrador con receta de amoxicilina 14 tabletas, al finalizar la receta recibe RX-000045, queda «Emitida», vence en 30 días y se envía el aviso', async () => {
    const { atencionId, mascotaId } = await atencionConServicio();
    m1.dobles.mascotas.contadores.set(`${CLINICA_A}|RECETA`, 44);

    const guardada = await armar(atencionId);
    expect(guardada.body).toEqual({
      recetaId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      estado: 'BORRADOR',
      version: 1,
    });
    // En borrador no hay consecutivo ni se gasta el contador.
    expect(contador()).toBe(44);
    expect((await ver(dra(), atencionId).expect(200)).body.receta).toMatchObject({
      recetaId: guardada.body.recetaId,
      estado: 'BORRADOR',
      codigo: null,
      venceEnDias: 30,
      venceEn: null,
      emitidaEn: null,
      items: [
        expect.objectContaining({
          productoId: PRODUCTO_ANTIBIOTICO_ID,
          cantidad: '14',
          unidad: 'TABLETA',
        }),
      ],
    });
    expect(avisos('RECETA_EMITIDA')).toEqual([]);

    await finalizar(dra(), atencionId, await version(atencionId)).expect(200);

    expect(contador()).toBe(45);
    const detalle = (await ver(dra(), atencionId).expect(200)).body;
    expect(detalle.estado).toBe('FINALIZADA');
    expect(detalle.receta).toEqual({
      recetaId: guardada.body.recetaId,
      estado: 'EMITIDA',
      codigo: 'RX-000045',
      venceEnDias: 30,
      // El día de la clínica es 2026-12-01 (en UTC ya es el 2): 30 días después, el 31.
      venceEn: '2026-12-31',
      emitidaEn: '2026-12-01T22:55:00-05:00',
      observaciones: null,
      items: [
        {
          itemId: expect.stringMatching(/^[0-9a-f-]{36}$/),
          productoId: PRODUCTO_ANTIBIOTICO_ID,
          descripcion: 'Amoxicilina 250 mg tabletas',
          cantidad: '14',
          unidad: 'TABLETA',
          indicaciones: '1 tableta cada 12 horas por 7 días',
        },
      ],
      version: 2,
    });
    const [aviso] = avisos('RECETA_EMITIDA');
    expect(avisos('RECETA_EMITIDA')).toHaveLength(1);
    expect(aviso.tipoEvento).toBe('RECETA_EMITIDA');
    expect(aviso.sobre.datos).toMatchObject({
      recetaId: guardada.body.recetaId,
      codigo: 'RX-000045',
      atencionId,
      sedeId: SEDE_1,
      emitidaEn: '2026-12-01T22:55:00-05:00',
      venceEn: '2026-12-31',
      mascota: { mascotaId, nombre: 'Luna', especieCodigo: 'CANINO' },
      veterinario: { nombre: 'Dra. Laura Gómez', tarjetaProfesional: TARJETA },
      items: [expect.objectContaining({ productoId: PRODUCTO_ANTIBIOTICO_ID, cantidad: '14' })],
    });
    // Un solo cambio: la atención finalizada y su aviso general salen en la misma transacción.
    expect(m1.dobles.outbox.filas.map((f) => f.tipoEvento)).toEqual([
      'RECETA_EMITIDA',
      'ATENCION_FINALIZADA',
    ]);
  });

  it('Medicamento externo: un ítem sin el producto del catálogo no llama a Farmacia, viaja con productoId nulo y se imprime', async () => {
    const { atencionId } = await atencionConServicio();
    await armar(atencionId, { items: [externo()] });
    expect(m1.farmacia.llamadas).toEqual([]);

    await finalizar(dra(), atencionId, await version(atencionId)).expect(200);
    const [aviso] = avisos('RECETA_EMITIDA');
    expect((aviso.sobre.datos as any).items).toEqual([
      expect.objectContaining({ productoId: null, descripcion: 'Probiótico oral en pasta' }),
    ]);
    const recetaId = (aviso.sobre.datos as any).recetaId;
    const hoja = (await imprimir(dra(), recetaId).expect(200)).body;
    expect(hoja.items).toEqual([expect.objectContaining({ productoId: null })]);
  });

  it('Receta vacía: una receta sin ítems se rechaza con el aviso «La receta necesita al menos un medicamento»', async () => {
    const { atencionId } = await atencionConServicio();
    // Al armarla: una lista vacía es RECETA_SIN_ITEMS.
    const res = await recetear(dra(), atencionId, { version: 1, items: [] }).expect(400);
    expect(res.body).toMatchObject({ codigoError: 'RECETA_SIN_ITEMS', mensaje: MENSAJE_SIN_ITEMS });
    expect(recetas()).toEqual([]);

    // Al finalizar: una receta que quedó sin ítems (aquí sembrada en el acceso a datos) detiene todo.
    await armar(atencionId);
    const [receta] = recetas();
    m1.dobles.recetas.items.set(receta.id, []);
    m1.dobles.mascotas.contadores.set(`${CLINICA_A}|RECETA`, 44);
    const fin = await finalizar(dra(), atencionId, 1).expect(400);
    expect(fin.body).toMatchObject({ codigoError: 'RECETA_SIN_ITEMS', mensaje: MENSAJE_SIN_ITEMS });
    // Nada cambió: la atención sigue en borrador, la receta también, sin aviso y sin gastar el consecutivo.
    expect((await ver(dra(), atencionId).expect(200)).body.estado).toBe('BORRADOR');
    expect(recetas()[0].estado).toBe('BORRADOR');
    expect(m1.dobles.outbox.filas).toEqual([]);
    expect(contador()).toBe(44);
  });

  it('Vencimiento fuera de rango: pedir que venza en 120 días se rechaza con el aviso «La receta vence entre 1 y 90 días después de emitirse»', async () => {
    const { atencionId } = await atencionConServicio();
    for (const venceEnDias of [120, 91, 0, -5, 1.5, '30', 'pronto', 1e9]) {
      const res = await recetear(dra(), atencionId, {
        version: 1,
        venceEnDias,
        items: [amoxicilina()],
      }).expect(400);
      expect(res.body).toMatchObject({
        codigoError: 'VENCIMIENTO_RECETA_INVALIDO',
        mensaje: MENSAJE_VENCIMIENTO,
      });
    }
    expect(recetas()).toEqual([]);
  });

  it('El vencimiento se elige entre 1 y 90 días (los extremos valen) y por defecto es 30', async () => {
    const { atencionId } = await atencionConServicio();
    for (const [pedido, esperado] of [
      [1, 1],
      [90, 90],
      [undefined, 30],
      [null, 30],
    ] as const) {
      await recetear(dra(), atencionId, {
        version: 1,
        items: [amoxicilina()],
        ...(pedido === undefined ? {} : { venceEnDias: pedido }),
      }).expect(200);
      expect((await ver(dra(), atencionId).expect(200)).body.receta.venceEnDias).toBe(esperado);
    }
  });

  it('El vencimiento cuenta desde el día de la clínica, no desde el día del servidor en UTC', async () => {
    // Las 22:55 en Bogotá son el 2 de diciembre en UTC; en Tokio ya es el 2 de diciembre al mediodía.
    for (const [zona, esperado] of [
      ['America/Bogota', '2026-12-31'],
      ['Asia/Tokyo', '2027-01-01'],
    ] as const) {
      m1.dobles.reiniciar();
      m1.app.get(RegistroDeExtensionesDeServiciosEInsumos).registrar();
      m1.app.get(RegistroDeExtensionesDeReceta).registrar();
      const { atencionId } = await atencionConServicio();
      await armar(atencionId);
      await finalizar(dra({ zonaHoraria: zona }), atencionId, 1).expect(200);
      expect((avisos('RECETA_EMITIDA')[0].sobre.datos as any).venceEn).toBe(esperado);
    }
    // 90 días desde el 1 de diciembre cruzan el año: el 1 de marzo de 2027 (no bisiesto).
    m1.dobles.reiniciar();
    m1.app.get(RegistroDeExtensionesDeServiciosEInsumos).registrar();
    m1.app.get(RegistroDeExtensionesDeReceta).registrar();
    const { atencionId } = await atencionConServicio();
    await armar(atencionId, { venceEnDias: 90, items: [amoxicilina()] });
    await finalizar(dra(), atencionId, 1).expect(200);
    expect((avisos('RECETA_EMITIDA')[0].sobre.datos as any).venceEn).toBe('2027-03-01');
  });

  it('Reemplazar: guardar otra vez reemplaza ítems, vencimiento y observaciones, conserva la receta y sube su versión', async () => {
    const { atencionId } = await atencionConServicio();
    const primera = (await armar(atencionId)).body;
    const segunda = (
      await armar(atencionId, {
        venceEnDias: 15,
        observaciones: '  Dar con comida.  ',
        items: [
          externo(),
          externo({ descripcion: 'Suero oral', cantidad: '2.50', unidad: 'SOBRE' }),
        ],
      })
    ).body;
    expect(segunda).toEqual({ recetaId: primera.recetaId, estado: 'BORRADOR', version: 2 });
    const receta = (await ver(dra(), atencionId).expect(200)).body.receta;
    expect(receta).toMatchObject({
      recetaId: primera.recetaId,
      venceEnDias: 15,
      observaciones: 'Dar con comida.',
      version: 2,
    });
    // Los ítems quedan en el orden en que se escribieron, con la cantidad como texto.
    expect(receta.items.map((i: any) => [i.descripcion, i.cantidad])).toEqual([
      ['Probiótico oral en pasta', '1'],
      ['Suero oral', '2.5'],
    ]);
    expect(recetas()).toHaveLength(1);
    // La atención sigue en borrador y su versión no cambia (la receta no es un campo de la atención).
    expect(await version(atencionId)).toBe(1);
  });

  it('Una atención tiene como máximo una receta: guardar dos veces no crea otra, aunque lleguen a la vez', async () => {
    const { atencionId } = await atencionConServicio();
    const [a, b] = await Promise.all([
      recetear(dra(), atencionId, { version: 1, items: [externo()] }),
      recetear(dra(), atencionId, { version: 1, items: [externo({ descripcion: 'Otro' })] }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 200]);
    expect(recetas()).toHaveLength(1);
    expect(a.body.recetaId).toBe(b.body.recetaId);
  });

  it('Datos inválidos: cada ítem se valida entero y todos los problemas llegan juntos', async () => {
    const { atencionId } = await atencionConServicio();
    const res = await recetear(dra(), atencionId, {
      version: 1,
      items: [
        amoxicilina(),
        {
          productoId: 'no-es-uuid',
          descripcion: '  ',
          cantidad: 14,
          unidad: '',
          indicaciones: null,
        },
        externo({ cantidad: '0' }),
        externo({ cantidad: '1.234' }),
        externo({ cantidad: '-3' }),
        'texto suelto',
      ],
    }).expect(400);
    expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    const campos = res.body.detalles.map((x: any) => x.campo);
    expect(campos).toEqual(
      expect.arrayContaining([
        'items[1].productoId',
        'items[1].descripcion',
        'items[1].cantidad',
        'items[1].unidad',
        'items[1].indicaciones',
        'items[2].cantidad',
        'items[3].cantidad',
        'items[4].cantidad',
        'items[5].descripcion',
      ]),
    );
    expect(campos.some((c: string) => c.startsWith('items[0]'))).toBe(false);
    expect(recetas()).toEqual([]);

    for (const cuerpo of [
      { version: 1 },
      { version: 1, items: 'amoxicilina' },
      { version: 1, items: { descripcion: 'x' } },
      { version: 1, items: [externo()], observaciones: 5 },
      { version: 1, items: [externo()], observaciones: 'x'.repeat(2001) },
      { version: 1, items: [externo({ descripcion: 'x'.repeat(201) })] },
      { version: 1, items: [externo({ indicaciones: 'x'.repeat(1001) })] },
      { version: 1, items: [externo({ cantidad: '100000000' })] },
      { items: [externo()] },
      { version: '1', items: [externo()] },
      { version: 0, items: [externo()] },
      { version: 1, items: [externo()], recetaId: ID_INEXISTENTE },
    ]) {
      const r = await recetear(dra(), atencionId, cuerpo).expect(400);
      expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
    }
    expect(recetas()).toEqual([]);
  });

  it('Versión: una atención que cambió desde que se cargó la pantalla es VERSION_EN_CONFLICTO y no se guarda nada', async () => {
    const { atencionId } = await atencionConServicio();
    await como(dra(), request(m1.url).put(`/api/atenciones/${atencionId}`))
      .send({ motivo: 'Vómito', version: 1 })
      .expect(200);
    const res = await recetear(dra(), atencionId, { version: 1, items: [externo()] }).expect(409);
    expect(res.body).toMatchObject({
      codigoError: 'VERSION_EN_CONFLICTO',
      mensaje: MENSAJE_VERSION,
    });
    expect(recetas()).toEqual([]);
    await recetear(dra(), atencionId, { version: 2, items: [externo()] }).expect(200);
  });

  it('Autoría y alcance: solo el veterinario autor arma la receta; otra clínica ve una atención que no existe', async () => {
    const { atencionId } = await atencionConServicio();
    const cuerpo = { version: 1, items: [externo()] };
    const otro = await recetear(colega(), atencionId, cuerpo).expect(403);
    expect(otro.body).toMatchObject({ codigoError: 'NO_ES_AUTOR', mensaje: MENSAJE_NO_ES_AUTOR });
    expect((await recetear(recepcion(), atencionId, cuerpo).expect(403)).body.codigoError).toBe(
      'PROHIBIDO',
    );
    expect((await recetear(admin(), atencionId, cuerpo).expect(403)).body.codigoError).toBe(
      'PROHIBIDO',
    );
    await request(m1.url).put(`/api/atenciones/${atencionId}/receta`).send(cuerpo).expect(401);
    const ajena = await recetear(
      tokenDe(['VETERINARIO'], CLINICA_B, { tarjetaProfesional: TARJETA }),
      atencionId,
      cuerpo,
    ).expect(404);
    expect(ajena.body.codigoError).toBe('ATENCION_NO_ENCONTRADA');
    await recetear(dra(), ID_INEXISTENTE, cuerpo).expect(404);
    await recetear(dra(), 'no-es-un-uuid', cuerpo).expect(404);
    expect(recetas()).toEqual([]);
  });

  it('Tarjeta profesional: sin ella en el token no se recetan medicamentos (la receta y el aviso la llevan)', async () => {
    const { atencionId } = await atencionConServicio();
    const sinTarjeta = tokenDe(['VETERINARIO'], CLINICA_A, { nombre: 'Dra. Laura Gómez' });
    const res = await recetear(sinTarjeta, atencionId, { version: 1, items: [externo()] }).expect(
      400,
    );
    expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(res.body.detalles).toEqual([expect.objectContaining({ campo: 'tarjetaProfesional' })]);
    expect(recetas()).toEqual([]);
    // Y si la receta ya existía y quien finaliza no tiene tarjeta: no se finaliza.
    await armar(atencionId);
    const fin = await finalizar(sinTarjeta, atencionId, 1).expect(400);
    expect(fin.body.codigoError).toBe('DATOS_INVALIDOS');
    expect((await ver(dra(), atencionId).expect(200)).body.estado).toBe('BORRADOR');
    expect(m1.dobles.outbox.filas).toEqual([]);
  });
});

describe('Farmacia (M1-008) y los productos del catálogo', () => {
  it('El productoId llega del buscador de medicamentos: guardar la receta no llama a Farmacia (ni la necesita, ni exige sede)', async () => {
    const { atencionId } = await atencionConServicio();
    m1.farmacia.forzar = responderEstado(503);
    await recetear(dra(), atencionId, { version: 1, items: [amoxicilina(), externo()] }).expect(
      200,
    );
    await finalizar(dra(), atencionId, 1).expect(200);
    expect(m1.farmacia.llamadas).toEqual([]);
    expect((avisos('RECETA_EMITIDA')[0].sobre.datos as any).items[0].productoId).toBe(
      PRODUCTO_ANTIBIOTICO_ID,
    );
  });

  it('El buscador de medicamentos de la pantalla usa el proxy de M1-008 con la sede activa y entrega el productoId', async () => {
    m1.farmacia.productos = [productoAntibiotico()];
    const res = await como(dra(), request(m1.url).get('/api/farmacia/productos'), SEDE_1)
      .query({ q: 'amox', categoria: 'MEDICAMENTO' })
      .expect(200);
    expect(res.body.items[0]).toMatchObject({
      productoId: PRODUCTO_ANTIBIOTICO_ID,
      nombre: 'Amoxicilina 250 mg',
      unidad: 'tableta',
    });
    expect(m1.farmacia.llamadas[0].cabeceras['x-sede-id']).toBe(SEDE_1);
  });

  it('Un productoId que no es un identificador es DATOS_INVALIDOS', async () => {
    const { atencionId } = await atencionConServicio();
    const res = await recetear(dra(), atencionId, {
      version: 1,
      items: [amoxicilina({ productoId: 'amoxicilina' })],
    }).expect(400);
    expect(res.body.detalles).toEqual([expect.objectContaining({ campo: 'items[0].productoId' })]);
  });
});

describe('Quitar la receta y descartar el borrador', () => {
  it('Quitar: la receta del borrador desaparece y la atención se finaliza sin receta ni aviso de receta ni consecutivo gastado', async () => {
    const { atencionId } = await atencionConServicio();
    m1.dobles.mascotas.contadores.set(`${CLINICA_A}|RECETA`, 44);
    await armar(atencionId);
    await quitarReceta(dra(), atencionId).expect(204);
    expect(recetas()).toEqual([]);
    expect(m1.dobles.recetas.items.size).toBe(0);
    expect((await ver(dra(), atencionId).expect(200)).body.receta).toBeNull();
    // Quitar la que no hay es lo mismo: 204.
    await quitarReceta(dra(), atencionId).expect(204);

    await finalizar(dra(), atencionId, 1).expect(200);
    expect(avisos('RECETA_EMITIDA')).toEqual([]);
    expect(m1.dobles.outbox.filas.map((f) => f.tipoEvento)).toEqual(['ATENCION_FINALIZADA']);
    expect(contador()).toBe(44);
    expect((await ver(dra(), atencionId).expect(200)).body.receta).toBeNull();
  });

  it('Quitar: solo el autor, en un borrador de su clínica', async () => {
    const { atencionId } = await atencionConServicio();
    await armar(atencionId);
    const otro = await quitarReceta(colega(), atencionId).expect(403);
    expect(otro.body.codigoError).toBe('NO_ES_AUTOR');
    await quitarReceta(recepcion(), atencionId).expect(403);
    await quitarReceta(dra(), ID_INEXISTENTE).expect(404);
    await quitarReceta(dra(), 'no-es-un-uuid').expect(404);
    await quitarReceta(tokenDe(['VETERINARIO'], CLINICA_B), atencionId).expect(404);
    expect(recetas()).toHaveLength(1);
  });

  it('La receta en borrador desaparece si se descarta el borrador de la atención', async () => {
    const { atencionId } = await atencionConServicio();
    const { body } = await armar(atencionId);
    expect(recetas()).toHaveLength(1);
    await descartar(dra(), atencionId).expect(204);
    expect(recetas()).toEqual([]);
    expect(m1.dobles.recetas.items.size).toBe(0);
    // Nadie la puede imprimir ni la ve: no existe.
    await imprimir(dra(), body.recetaId).expect(404);
    expect(m1.dobles.outbox.filas).toEqual([]);
  });
});

describe('Historia 2: la receta se imprime y no cambia', () => {
  async function emitida() {
    const { atencionId, mascotaId, tutorId } = await atencionConServicio();
    m1.dobles.mascotas.contadores.set(`${CLINICA_A}|RECETA`, 44);
    const { body } = await armar(atencionId, {
      observaciones: 'Dar con comida.',
      items: [amoxicilina(), externo()],
    });
    await finalizar(dra(), atencionId, 1).expect(200);
    return { atencionId, mascotaId, tutorId, recetaId: body.recetaId as string };
  }

  it('Impresión: la receta emitida muestra consecutivo, mascota, tutor, medicamentos, indicaciones, vencimiento y tarjeta profesional', async () => {
    const { atencionId, mascotaId, tutorId, recetaId } = await emitida();
    const res = await imprimir(dra(), recetaId).expect(200);
    expect(res.body).toEqual({
      recetaId,
      estado: 'EMITIDA',
      codigo: 'RX-000045',
      atencionId,
      emitidaEn: '2026-12-01T22:55:00-05:00',
      venceEnDias: 30,
      venceEn: '2026-12-31',
      observaciones: 'Dar con comida.',
      items: [
        expect.objectContaining({
          descripcion: 'Amoxicilina 250 mg tabletas',
          cantidad: '14',
          unidad: 'TABLETA',
          indicaciones: '1 tableta cada 12 horas por 7 días',
        }),
        expect.objectContaining({ descripcion: 'Probiótico oral en pasta', productoId: null }),
      ],
      mascota: { mascotaId, nombre: 'Luna', numeroHistoria: expect.stringMatching(/^HC-\d{6}$/) },
      tutor: {
        tutorId,
        nombre: 'Ana Pérez',
        tipoDocumento: 'CC',
        numeroDocumento: expect.stringMatching(/^\d+$/),
      },
      veterinario: {
        usuarioId: expect.any(String),
        nombre: 'Dra. Laura Gómez',
        tarjetaProfesional: TARJETA,
      },
      version: 2,
    });
    // También la ven la recepción y la administración de la clínica (los roles del plan).
    await imprimir(recepcion(), recetaId).expect(200);
    await imprimir(admin(), recetaId).expect(200);
    // Las fechas llevan el offset de la zona del token.
    const mexico = await imprimir(dra({ zonaHoraria: 'America/Mexico_City' }), recetaId).expect(
      200,
    );
    expect(mexico.body.emitidaEn).toBe('2026-12-01T21:55:00-06:00');
  });

  it('Impresión: otro rol no la ve, otra clínica tampoco y una receta en borrador no se imprime', async () => {
    const { recetaId } = await emitida();
    await imprimir(tokenDe(['CAJERO']), recetaId).expect(403);
    await imprimir(tokenDe(['AUX_FARMACIA']), recetaId).expect(403);
    await request(m1.url).get(`/api/recetas/${recetaId}`).expect(401);
    const ajena = await imprimir(tokenDe(['VETERINARIO'], CLINICA_B), recetaId).expect(404);
    expect(ajena.body).toMatchObject({
      codigoError: 'RECETA_NO_ENCONTRADA',
      mensaje: MENSAJE_RECETA,
    });
    await imprimir(dra(), ID_INEXISTENTE).expect(404);
    await imprimir(dra(), 'no-es-un-uuid').expect(404);

    const { atencionId } = await atencionConServicio();
    const borrador = (await armar(atencionId)).body;
    const res = await imprimir(dra(), borrador.recetaId).expect(404);
    expect(res.body.codigoError).toBe('RECETA_NO_ENCONTRADA');
  });

  it('Inmutable: una receta emitida no se modifica ni se quita: se rechaza con «La atención ya está finalizada; use una adenda»', async () => {
    const { atencionId, recetaId } = await emitida();
    const antes = (await imprimir(dra(), recetaId).expect(200)).body;
    const escrituras = m1.dobles.recetas.escrituras;

    const res = await recetear(dra(), atencionId, {
      version: await version(atencionId),
      items: [externo()],
    }).expect(409);
    expect(res.body).toMatchObject({
      codigoError: 'ATENCION_NO_EDITABLE',
      mensaje: MENSAJE_NO_EDITABLE,
    });
    const quitar = await quitarReceta(dra(), atencionId).expect(409);
    expect(quitar.body.codigoError).toBe('ATENCION_NO_EDITABLE');
    // Otro veterinario, el mismo error de siempre (M1-009: finalizada antes que autoría).
    expect(
      (await recetear(colega(), atencionId, { version: 2, items: [externo()] }).expect(409)).body
        .codigoError,
    ).toBe('ATENCION_NO_EDITABLE');

    // SC-002: la receta emitida es exactamente la misma y nada se escribió.
    expect((await imprimir(dra(), recetaId).expect(200)).body).toEqual(antes);
    expect(m1.dobles.recetas.escrituras).toBe(escrituras);
    expect(avisos('RECETA_EMITIDA')).toHaveLength(1);
    // Finalizar otra vez tampoco emite otra receta ni otro aviso.
    await finalizar(dra(), atencionId, 2).expect(409);
    expect(avisos('RECETA_EMITIDA')).toHaveLength(1);
    expect(contador()).toBe(45);
  });
});

describe('Consecutivo sin huecos y atomicidad (NFR-001, SC-001)', () => {
  it('Cada receta emitida recibe el número siguiente, sin repetir ni saltar, y cada clínica lleva su propio contador', async () => {
    const codigos: string[] = [];
    for (let i = 0; i < 3; i++) {
      const { atencionId } = await atencionConServicio();
      await armar(atencionId);
      await finalizar(dra(), atencionId, 1).expect(200);
      codigos.push((avisos('RECETA_EMITIDA')[i].sobre.datos as any).codigo);
    }
    expect(codigos).toEqual(['RX-000001', 'RX-000002', 'RX-000003']);
    // SC-001: 3 recetas emitidas, 3 avisos.
    expect(avisos('RECETA_EMITIDA')).toHaveLength(3);
    expect(recetas().every((r) => r.estado === 'EMITIDA')).toBe(true);
    expect(contador(CLINICA_B)).toBe(0);
  });

  it('Si la finalización falla después de tomar el consecutivo, todo se revierte: sin hueco, sin aviso y la receta sigue en borrador', async () => {
    const primera = await atencionConServicio();
    await armar(primera.atencionId);
    await finalizar(dra(), primera.atencionId, 1).expect(200);
    expect(contador()).toBe(1);

    const segunda = await atencionConServicio();
    await armar(segunda.atencionId);
    const filasAntes = m1.dobles.outbox.filas.length;
    m1.dobles.recetas.falloAlEmitir = new Error('se cayó la base');
    const fallo = await finalizar(dra(), segunda.atencionId, 1);
    // Nunca un 5xx: una falla inesperada es 422 ERROR_INESPERADO y nada queda a medias.
    expect(fallo.status).toBe(422);
    expect(fallo.body.codigoError).toBe('ERROR_INESPERADO');
    expect(contador()).toBe(1);
    expect(m1.dobles.outbox.filas).toHaveLength(filasAntes);
    expect((await ver(dra(), segunda.atencionId).expect(200)).body.estado).toBe('BORRADOR');
    expect(recetas().filter((r) => r.estado === 'EMITIDA')).toHaveLength(1);

    // Al reintentar recibe el número que quedó libre: RX-000002 (no RX-000003).
    m1.dobles.recetas.falloAlEmitir = null;
    await finalizar(dra(), segunda.atencionId, 1).expect(200);
    expect((avisos('RECETA_EMITIDA')[1].sobre.datos as any).codigo).toBe('RX-000002');
  });

  it('Si la receta cambia justo antes del bloqueo (otra transacción), no se emite nada', async () => {
    const { atencionId } = await atencionConServicio();
    await armar(atencionId);
    // Otra transacción deja la atención finalizada entre la lectura y el bloqueo de su fila.
    m1.dobles.atenciones.antesDeBloquear = () => {
      const actual = m1.dobles.atenciones.atenciones.get(atencionId)!;
      m1.dobles.atenciones.atenciones.set(
        atencionId,
        Object.assign(Object.create(Object.getPrototypeOf(actual)), actual, {
          estado: 'FINALIZADA',
        }),
      );
    };
    const escrituras = m1.dobles.recetas.escrituras;
    const res = await recetear(dra(), atencionId, { version: 1, items: [externo()] }).expect(409);
    expect(res.body.codigoError).toBe('ATENCION_NO_EDITABLE');
    expect(m1.dobles.recetas.escrituras).toBe(escrituras);
    expect(avisos('RECETA_EMITIDA')).toEqual([]);
  });

  it('Una atención sin receta se finaliza igual: no toma consecutivo ni agrega avisos de receta', async () => {
    const { atencionId } = await atencionConServicio();
    await finalizar(dra(), atencionId, 1).expect(200);
    expect(contador()).toBe(0);
    expect(avisos('RECETA_EMITIDA')).toEqual([]);
    expect((await ver(dra(), atencionId).expect(200)).body.receta).toBeNull();
  });
});

describe('OpenAPI', () => {
  it('Los 3 endpoints están documentados con su rol y sus errores', async () => {
    const doc = (await request(m1.url).get('/docs-json').expect(200)).body;
    const put = doc.paths['/api/atenciones/{atencionId}/receta']?.put;
    const del = doc.paths['/api/atenciones/{atencionId}/receta']?.delete;
    const get = doc.paths['/api/recetas/{recetaId}']?.get;
    for (const operacion of [put, del, get]) {
      expect(operacion).toBeDefined();
      expect(operacion.description).toContain('VETERINARIO');
    }
    expect(Object.keys(put.responses)).toEqual(
      expect.arrayContaining(['200', '400', '401', '403', '404', '409']),
    );
    expect(put.description).toContain('al menos un ítem');
    expect(Object.keys(del.responses)).toEqual(
      expect.arrayContaining(['204', '401', '403', '404', '409']),
    );
    expect(Object.keys(get.responses)).toEqual(
      expect.arrayContaining(['200', '401', '403', '404']),
    );
    expect(get.description).toContain('RECEPCIONISTA');
    expect(get.description).toContain('ADMIN_CLINICA');
  });
});
