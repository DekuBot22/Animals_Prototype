// Feature M1-014
/* eslint-disable @typescript-eslint/no-explicit-any -- las respuestas JSON de la API son dinámicas */
// Agregar adenda, de punta a punta: la app de M1 con el módulo REAL del contexto `clinica` (el endpoint
// de la adenda, la historia clínica de M1-013 que la muestra y las extensiones que se enchufan al
// finalizar) y los contextos `registro` y `catalogos` reales, con el acceso a datos, el outbox y la
// transacción en memoria y un reloj fijo que la prueba mueve (es la «hora de la base de datos»). Las
// atenciones se crean y finalizan por la API. Cada escenario de la spec lleva su nombre.
import request from 'supertest';
import { RegistroDeExtensionesDeConsentimiento } from '../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-consentimiento';
import { RegistroDeExtensionesDeReceta } from '../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-receta';
import { RegistroDeExtensionesDeServiciosEInsumos } from '../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-servicios-e-insumos';
import { Adenda } from '../../src/domain/model/clinica/adenda';
import { VacunaAplicada } from '../../src/domain/model/clinica/vacuna-aplicada';
import { crearAppAtencion, type AppAtencion } from '../support/app-atencion';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1 } from '../support/tokens';

const CLINICA_B = '55555555-5555-4555-8555-555555555555';
const OTRO_VETERINARIO = '99999999-9999-4999-8999-999999999999';
const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MENSAJE_SOLO_FINALIZADA = 'Solo se agregan adendas a atenciones finalizadas.';
const MENSAJE_DATOS = 'Uno o más datos no cumplen las reglas; revise los campos marcados.';
const MENSAJE_NO_EXISTE = 'La atención no existe en la clínica.';
const MENSAJE_PROHIBIDO =
  'El rol del usuario no permite esta operación o el recurso no le corresponde.';
const TEXTO = 'El peso correcto es 12,8 kg';
const DIA_1 = new Date('2026-12-01T15:00:00Z');
const DIA_2 = new Date('2026-12-02T15:00:00Z');

let m1: AppAtencion;
let canino: string;
let servicioId: string | null = null;

const tokenDe = (roles: string[], clinicaId: string | null = CLINICA_A, extra = {}) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1], ...extra }));
const dra = (extra = {}) =>
  tokenDe(['VETERINARIO'], CLINICA_A, { nombre: 'Dra. Laura Gómez', ...extra });
const colega = () => dra({ sub: OTRO_VETERINARIO, nombre: 'Dr. Pablo Ruiz' });
const recepcion = () => tokenDe(['RECEPCIONISTA']);
const admin = (clinicaId = CLINICA_A) => tokenDe(['ADMIN_CLINICA'], clinicaId);
const como = (token: string, r: request.Test, sede: string | null = null) =>
  sede
    ? r.set('Authorization', `Bearer ${token}`).set('X-Sede-Id', sede)
    : r.set('Authorization', `Bearer ${token}`);

const adenda = (token: string, atencionId: string, cuerpo: object = { texto: TEXTO }) =>
  como(token, request(m1.url).post(`/api/atenciones/${atencionId}/adendas`)).send(cuerpo);
const historia = (token: string, mascotaId: string, consulta = '') =>
  como(token, request(m1.url).get(`/api/mascotas/${mascotaId}/historia${consulta}`));
const detalle = (token: string, atencionId: string) =>
  como(token, request(m1.url).get(`/api/atenciones/${atencionId}`));
const guardadas = () => m1.dobles.adendas.adendas;
const avisos = () => m1.dobles.outbox.filas;

let documento = 7_000_000_000;
async function mascotaNueva(): Promise<string> {
  const tutor = await como(recepcion(), request(m1.url).post('/api/tutores'))
    .send({
      tipoDocumento: 'CC',
      numeroDocumento: String(++documento),
      nombres: 'Ana',
      apellidos: 'Pérez',
      email: 'ana@example.com',
      telefono: '3001234567',
    })
    .expect(201);
  const { body } = await como(recepcion(), request(m1.url).post('/api/mascotas'))
    .send({
      tutorId: tutor.body.tutorId,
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
async function servicioDeConsulta(): Promise<string> {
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
  return res.body.servicioId as string;
}

/** Abre una atención de la doctora con un servicio, en la hora dada. Si `finalizar`, la finaliza. */
async function atencion(mascotaId: string, cuando: Date, finalizar = true): Promise<string> {
  m1.dobles.reloj.fijar(cuando);
  const abierta = await como(dra(), request(m1.url).post('/api/atenciones'), SEDE_1)
    .send({ mascotaId, tipo: 'CONSULTA', motivo: 'Vómito desde ayer' })
    .expect(201);
  const id = abierta.body.atencionId as string;
  servicioId ??= await servicioDeConsulta();
  await como(dra(), request(m1.url).post(`/api/atenciones/${id}/servicios`))
    .send({ servicioId, cantidad: 1 })
    .expect(201);
  if (finalizar) {
    const version = (await detalle(dra(), id).expect(200)).body.version as number;
    await como(dra(), request(m1.url).post(`/api/atenciones/${id}/finalizar`))
      .send({ version })
      .expect(200);
  }
  return id;
}

beforeAll(async () => {
  m1 = await crearAppAtencion();
  const r = await como(admin(), request(m1.url).get('/api/especies')).expect(200);
  canino = (r.body.items as Array<{ codigo: string; especieId: string }>).find(
    (e) => e.codigo === 'CANINO',
  )!.especieId;
});
afterAll(async () => {
  await m1.app.close();
});
beforeEach(() => {
  m1.dobles.reiniciar();
  servicioId = null;
  // `reiniciar` vacía el registro de extensiones: M1-010, M1-011 y M1-012 vuelven a enchufarse.
  m1.app.get(RegistroDeExtensionesDeServiciosEInsumos).registrar();
  m1.app.get(RegistroDeExtensionesDeReceta).registrar();
  m1.app.get(RegistroDeExtensionesDeConsentimiento).registrar();
});

describe('Historia 1: el veterinario corrige con una adenda', () => {
  it('Adenda: un veterinario agrega "El peso correcto es 12,8 kg" y queda con su autor y su hora debajo de la atención', async () => {
    const mascotaId = await mascotaNueva();
    const id = await atencion(mascotaId, DIA_1);
    const antes = (await detalle(dra(), id).expect(200)).body;
    m1.dobles.reloj.fijar(new Date('2026-12-03T14:30:00Z'));

    const res = await adenda(colega(), id).expect(201);

    expect(res.body).toEqual({
      adendaId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      creadaEn: '2026-12-03T09:30:00-05:00',
    });
    expect(guardadas()).toHaveLength(1);
    expect(guardadas()[0]).toMatchObject({
      clinicaId: CLINICA_A,
      atencionId: id,
      texto: TEXTO,
      autorId: OTRO_VETERINARIO,
      autorNombre: 'Dr. Pablo Ruiz',
    });
    // La historia la muestra debajo de la atención, con autor y hora de la clínica.
    const h = (await historia(dra(), mascotaId).expect(200)).body;
    expect(h.total).toBe(1);
    expect(h.items[0]).toMatchObject({
      tipo: 'ATENCION',
      referenciaId: id,
      adendas: [
        {
          adendaId: res.body.adendaId,
          texto: TEXTO,
          autorId: OTRO_VETERINARIO,
          autorNombre: 'Dr. Pablo Ruiz',
          creadaEn: '2026-12-03T09:30:00-05:00',
        },
      ],
    });
    // La atención original no cambió (BR-001): mismo estado, versión y contenido.
    expect((await detalle(dra(), id).expect(200)).body).toEqual(antes);
  });

  it('Borrador: una atención en borrador rechaza la adenda con «Solo se agregan adendas a atenciones finalizadas»', async () => {
    const mascotaId = await mascotaNueva();
    const id = await atencion(mascotaId, DIA_1, false);

    const res = await adenda(dra(), id).expect(409);

    expect(res.body.codigoError).toBe('ADENDA_SOLO_FINALIZADA');
    expect(res.body.mensaje).toBe(MENSAJE_SOLO_FINALIZADA);
    expect(guardadas()).toEqual([]);
    expect(m1.dobles.adendas.escrituras).toBe(0);
    expect((await detalle(dra(), id).expect(200)).body.estado).toBe('BORRADOR');
  });

  it('Texto corto: un texto de 5 caracteres se rechaza con el aviso de que uno o más campos no cumplen las reglas', async () => {
    const id = await atencion(await mascotaNueva(), DIA_1);

    const res = await adenda(dra(), id, { texto: 'Corto' }).expect(400);

    expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(res.body.mensaje).toBe(MENSAJE_DATOS);
    expect(res.body.detalles).toEqual([{ campo: 'texto', problema: expect.any(String) }]);
    expect(guardadas()).toEqual([]);
  });

  it('Texto: 10 y 2000 caracteres entran; 9, 2001, vacío, ausente, un número y un campo de más se rechazan', async () => {
    const id = await atencion(await mascotaNueva(), DIA_1);
    await adenda(dra(), id, { texto: 'a'.repeat(10) }).expect(201);
    await adenda(dra(), id, { texto: 'b'.repeat(2000) }).expect(201);
    for (const cuerpo of [
      { texto: 'c'.repeat(9) },
      { texto: 'd'.repeat(2001) },
      { texto: '   ' },
      {},
      { texto: 1234567890 },
      { texto: TEXTO, autorNombre: 'Otro' },
    ]) {
      const res = await adenda(dra(), id, cuerpo).expect(400);
      expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    }
    expect(guardadas()).toHaveLength(2);
  });

  it('Adenda inmutable: no hay forma de editar ni borrar una adenda guardada y queda tal como se guardó', async () => {
    const mascotaId = await mascotaNueva();
    const id = await atencion(mascotaId, DIA_1);
    const { adendaId } = (await adenda(dra(), id).expect(201)).body;
    const copia = JSON.stringify(guardadas());

    const rutas = [
      `/api/atenciones/${id}/adendas`,
      `/api/atenciones/${id}/adendas/${adendaId}`,
      `/api/adendas/${adendaId}`,
    ];
    for (const ruta of rutas) {
      for (const metodo of ['put', 'patch', 'delete'] as const) {
        const res = await como(dra(), request(m1.url)[metodo](ruta)).send({
          texto: 'Texto cambiado a escondidas',
        });
        expect([404, 405]).toContain(res.status);
      }
    }
    expect(JSON.stringify(guardadas())).toBe(copia);
    const h = (await historia(dra(), mascotaId).expect(200)).body;
    expect(h.items[0].adendas).toEqual([expect.objectContaining({ adendaId, texto: TEXTO })]);
  });
});

describe('Casos límite', () => {
  it('Cualquier veterinario de la clínica puede agregar una adenda, no solo el autor original', async () => {
    const id = await atencion(await mascotaNueva(), DIA_1);
    // La atención es de la doctora (autora); el colega y la propia doctora pueden.
    await adenda(colega(), id, { texto: 'Aclaración del colega' + '.' }).expect(201);
    await adenda(dra(), id, { texto: 'Aclaración de la autora de la atención' }).expect(201);
    expect(guardadas().map((a) => a.autorNombre)).toEqual(['Dr. Pablo Ruiz', 'Dra. Laura Gómez']);
  });

  it('Cargos e insumos: una adenda no cambia las líneas ya informadas ni publica avisos (FR-004)', async () => {
    const id = await atencion(await mascotaNueva(), DIA_1);
    const lineasAntes = (await detalle(dra(), id).expect(200)).body.servicios;
    const avisosAntes = JSON.stringify(avisos());
    const escrituras = m1.dobles.atenciones.escrituras;
    expect(lineasAntes[0].precioBase).toBe('60000.00');

    await adenda(dra(), id).expect(201);
    await adenda(colega(), id, { texto: 'Un error de cobro se corrige en M3' }).expect(201);

    expect((await detalle(dra(), id).expect(200)).body.servicios).toEqual(lineasAntes);
    expect(JSON.stringify(avisos())).toBe(avisosAntes);
    expect(avisos().filter((a) => a.tipoEvento === 'ATENCION_FINALIZADA')).toHaveLength(1);
    expect(m1.dobles.atenciones.escrituras).toBe(escrituras);
  });

  it('SC-001: todas las adendas aparecen con autor y hora, cada una debajo de su atención y de la más antigua a la más reciente', async () => {
    const mascotaId = await mascotaNueva();
    const a1 = await atencion(mascotaId, DIA_1);
    const a2 = await atencion(mascotaId, DIA_2);
    m1.dobles.reloj.fijar(new Date('2026-12-03T15:00:00Z'));
    await adenda(dra(), a1, { texto: 'Primera aclaración de la atención 1' }).expect(201);
    m1.dobles.reloj.fijar(new Date('2026-12-03T16:00:00Z'));
    await adenda(colega(), a2, { texto: 'Aclaración de la atención 2' }).expect(201);
    m1.dobles.reloj.fijar(new Date('2026-12-03T17:00:00Z'));
    await adenda(colega(), a1, { texto: 'Segunda aclaración de la atención 1' }).expect(201);

    const h = (await historia(dra(), mascotaId).expect(200)).body;
    expect(h.total).toBe(2);
    const [r2, r1] = h.items;
    expect([r2.referenciaId, r1.referenciaId]).toEqual([a2, a1]);
    expect(r2.adendas.map((a: any) => a.texto)).toEqual(['Aclaración de la atención 2']);
    expect(r1.adendas.map((a: any) => a.texto)).toEqual([
      'Primera aclaración de la atención 1',
      'Segunda aclaración de la atención 1',
    ]);
    const todas = [...r1.adendas, ...r2.adendas];
    expect(todas).toHaveLength(guardadas().length);
    for (const a of todas) {
      expect(a.autorNombre).toEqual(expect.any(String));
      expect(a.creadaEn).toMatch(/^2026-12-03T\d\d:00:00-05:00$/);
    }
  });

  it('el administrador de la clínica también ve las adendas en la historia; las otras filas no llevan el campo', async () => {
    const mascotaId = await mascotaNueva();
    const id = await atencion(mascotaId, DIA_1);
    await adenda(dra(), id).expect(201);
    m1.dobles.reloj.fijar(DIA_2);
    m1.dobles.vacunas.vacunas.push(vacunaDe(mascotaId, id));

    const h = (await historia(admin(), mascotaId).expect(200)).body;
    expect(h.items.find((i: any) => i.tipo === 'ATENCION').adendas).toHaveLength(1);
    expect(h.items.find((i: any) => i.tipo === 'VACUNA')).not.toHaveProperty('adendas');
    // Con el filtro de otro tipo, las adendas no salen: viajan con su atención.
    const soloVacunas = (await historia(admin(), mascotaId, '?tipo=VACUNA').expect(200)).body;
    expect(JSON.stringify(soloVacunas)).not.toContain(TEXTO);
    const soloAtenciones = (await historia(admin(), mascotaId, '?tipo=ATENCION').expect(200)).body;
    expect(soloAtenciones.items[0].adendas).toHaveLength(1);
  });
});

describe('Acceso y aislamiento', () => {
  it('solo el veterinario agrega: la recepción y el administrador reciben PROHIBIDO; sin token, NO_AUTENTICADO', async () => {
    const id = await atencion(await mascotaNueva(), DIA_1);
    for (const token of [recepcion(), admin()]) {
      const res = await adenda(token, id).expect(403);
      expect(res.body).toMatchObject({ codigoError: 'PROHIBIDO', mensaje: MENSAJE_PROHIBIDO });
    }
    await request(m1.url).post(`/api/atenciones/${id}/adendas`).send({ texto: TEXTO }).expect(401);
    expect(guardadas()).toEqual([]);
  });

  it('la atención que no existe, la de otra clínica y un identificador que no es UUID responden ATENCION_NO_ENCONTRADA', async () => {
    const id = await atencion(await mascotaNueva(), DIA_1);
    const deOtraClinica = tokenDe(['VETERINARIO'], CLINICA_B);
    for (const [token, atencionId] of [
      [dra(), ID_INEXISTENTE],
      [deOtraClinica, id],
      [dra(), 'no-es-un-uuid'],
    ] as const) {
      const res = await adenda(token, atencionId).expect(404);
      expect(res.body).toMatchObject({
        codigoError: 'ATENCION_NO_ENCONTRADA',
        mensaje: MENSAJE_NO_EXISTE,
      });
    }
    expect(guardadas()).toEqual([]);
  });

  it('aislamiento: una adenda guardada con otra clínica (aunque sea sobre el mismo id de atención) no aparece en la historia', async () => {
    const mascotaId = await mascotaNueva();
    const id = await atencion(mascotaId, DIA_1);
    guardadas().push(
      new Adenda({
        id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
        clinicaId: CLINICA_B,
        atencionId: id,
        texto: 'Adenda de la clínica B que no debe verse',
        autorId: OTRO_VETERINARIO,
        autorNombre: 'Dr. De Otra Clínica',
        creadaEn: DIA_2,
      }),
    );
    const h = (await historia(dra(), mascotaId).expect(200)).body;
    expect(h.items[0].adendas).toEqual([]);
  });
});

describe('OpenAPI', () => {
  it('T018: /docs-json documenta el endpoint con su rol, sus errores y ninguna operación de edición ni borrado', async () => {
    const doc = (await request(m1.url).get('/docs-json').expect(200)).body;
    const ruta = doc.paths['/api/atenciones/{atencionId}/adendas'];
    expect(Object.keys(ruta)).toEqual(['post']);
    expect(ruta.post.description).toContain('VETERINARIO');
    expect(ruta.post.responses['201']).toBeDefined();
    expect(ruta.post.responses['400'].description).toContain('DATOS_INVALIDOS');
    expect(ruta.post.responses['404'].description).toContain('ATENCION_NO_ENCONTRADA');
    expect(ruta.post.responses['409'].description).toContain('ADENDA_SOLO_FINALIZADA');
    expect(Object.keys(doc.paths).filter((p) => /adenda/i.test(p))).toEqual([
      '/api/atenciones/{atencionId}/adendas',
    ]);
  });
});

function vacunaDe(mascotaId: string, atencionId: string): VacunaAplicada {
  // Una vacuna aplicada sembrada en su almacén (nacen al finalizar con insumos de Farmacia).
  return new VacunaAplicada({
    id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    clinicaId: CLINICA_A,
    sedeId: SEDE_1,
    mascotaId,
    atencionId,
    insumoLineaId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    productoId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
    nombreVacuna: 'Triple canina',
    loteId: 'lote-1',
    codigoLote: 'L-2027-009',
    dosisCodigo: 'REFUERZO',
    dosisNombre: 'Refuerzo anual',
    aplicadaEn: DIA_2,
    proximaDosisFecha: null,
    veterinarioId: 'v-1',
    veterinarioNombre: 'Dra. Laura Gómez',
  });
}
