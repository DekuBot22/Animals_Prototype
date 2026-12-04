// Feature M1-013
// Feature M1-014
/* eslint-disable @typescript-eslint/no-explicit-any -- las respuestas JSON de la API son dinámicas */
// Consultar historia clínica, de punta a punta: la app de M1 con el módulo REAL del contexto `clinica`
// (el endpoint de la historia y las extensiones de servicios, receta y consentimiento que se enchufan
// al finalizar) y los contextos `registro` y `catalogos` reales, con el acceso a datos, el outbox y la
// transacción en memoria y un reloj fijo que la prueba mueve. Las atenciones, recetas y consentimientos
// se crean por la API; las vacunas aplicadas se siembran en su almacén (nacen al finalizar con
// insumos de Farmacia, que esta prueba no necesita). Cada escenario de la spec lleva su nombre. M1-014:
// las atenciones traen sus adendas (la creación y las reglas de la adenda se prueban en
// `agregar-adenda.e2e-spec.ts`).
import request from 'supertest';
import { VacunaAplicada } from '../../src/domain/model/clinica/vacuna-aplicada';
import { RegistroDeExtensionesDeConsentimiento } from '../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-consentimiento';
import { RegistroDeExtensionesDeReceta } from '../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-receta';
import { RegistroDeExtensionesDeServiciosEInsumos } from '../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-servicios-e-insumos';
import { crearAppAtencion, type AppAtencion } from '../support/app-atencion';
import { firmaPngBase64 } from '../support/firma-ejemplo';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1 } from '../support/tokens';

const CLINICA_B = '55555555-5555-4555-8555-555555555555';
const OTRO_VETERINARIO = '99999999-9999-4999-8999-999999999999';
const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MENSAJE_PROHIBIDO =
  'El rol del usuario no permite esta operación o el recurso no le corresponde.';
const MENSAJE_MASCOTA = 'La mascota no existe en la clínica.';
const TEXTO_CIRUGIA =
  'Autorizo la cirugía de mi mascota y declaro que se me explicaron los riesgos del procedimiento.';

let m1: AppAtencion;
let canino: string;
let servicioId: string | null = null;
let cirugiaId: string | null = null;

const tokenDe = (roles: string[], clinicaId: string | null = CLINICA_A, extra = {}) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1], ...extra }));
const dra = (extra = {}) =>
  tokenDe(['VETERINARIO'], CLINICA_A, {
    nombre: 'Dra. Laura Gómez',
    tarjetaProfesional: 'MV-12345',
    ...extra,
  });
const colega = () => dra({ sub: OTRO_VETERINARIO, nombre: 'Dr. Pablo Ruiz' });
const recepcion = () => tokenDe(['RECEPCIONISTA']);
const admin = (clinicaId = CLINICA_A) => tokenDe(['ADMIN_CLINICA'], clinicaId);
const como = (token: string, r: request.Test, sede: string | null = null) =>
  sede
    ? r.set('Authorization', `Bearer ${token}`).set('X-Sede-Id', sede)
    : r.set('Authorization', `Bearer ${token}`);

const historia = (token: string, mascotaId: string, consulta = '') =>
  como(token, request(m1.url).get(`/api/mascotas/${mascotaId}/historia${consulta}`));

let documento = 7_000_000_000;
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
async function mascotaNueva(tutorId: string): Promise<string> {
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
const versionDeMascota = async (tutorId: string, mascotaId: string) => {
  const lista = await como(recepcion(), request(m1.url).get(`/api/tutores/${tutorId}/mascotas`));
  return (lista.body.items as any[]).find((x) => x.mascotaId === mascotaId).version as number;
};
let codigo = 0;
async function crearServicio(cambios: object = {}): Promise<string> {
  const res = await como(admin(), request(m1.url).post('/admin/servicios'))
    .send({
      codigo: `SRV-${++codigo}`,
      nombre: 'Consulta general',
      categoria: 'CONSULTA',
      duracionMin: 30,
      agendable: true,
      precioBase: '60000',
      categoriaImpuesto: 'GENERAL',
      ...cambios,
    })
    .expect(201);
  return res.body.servicioId as string;
}

interface OpcionesDeAtencion {
  cuando: Date;
  peso?: string;
  receta?: boolean;
  consentimiento?: boolean;
  /** Si es falso, se deja en borrador. */
  finalizar?: boolean;
  veterinario?: () => string;
}
/** Abre, completa y (por defecto) finaliza una atención de la mascota a la hora indicada. */
async function atencion(mascotaId: string, o: OpcionesDeAtencion): Promise<string> {
  const token = (o.veterinario ?? dra)();
  m1.dobles.reloj.fijar(o.cuando);
  const abierta = await como(token, request(m1.url).post('/api/atenciones'), SEDE_1)
    .send({ mascotaId, tipo: 'CONSULTA', motivo: 'Vómito desde ayer' })
    .expect(201);
  const id = abierta.body.atencionId as string;
  servicioId ??= await crearServicio();
  const lineas = [
    o.consentimiento
      ? (cirugiaId ??= await crearServicio({ nombre: 'Esterilización', categoria: 'CIRUGIA' }))
      : servicioId,
  ];
  for (const s of lineas) {
    await como(token, request(m1.url).post(`/api/atenciones/${id}/servicios`))
      .send({ servicioId: s, cantidad: 1 })
      .expect(201);
  }
  const version = async () =>
    (await como(token, request(m1.url).get(`/api/atenciones/${id}`)).expect(200)).body
      .version as number;
  if (o.peso) {
    await como(token, request(m1.url).put(`/api/atenciones/${id}`))
      .send({
        motivo: 'Vómito desde ayer',
        diagnosticoDefinitivo: 'Gastroenteritis',
        examenFisico: { pesoKg: o.peso },
        version: await version(),
      })
      .expect(200);
  }
  if (o.receta) {
    await como(token, request(m1.url).put(`/api/atenciones/${id}/receta`))
      .send({
        version: await version(),
        items: [
          {
            descripcion: 'Probiótico oral',
            cantidad: '1',
            unidad: 'TUBO',
            indicaciones: '2 cm al día',
          },
        ],
      })
      .expect(200);
  }
  if (o.consentimiento) {
    await como(token, request(m1.url).post(`/api/atenciones/${id}/consentimientos`))
      .send({
        tipo: 'CIRUGIA',
        texto: TEXTO_CIRUGIA,
        firmante: {
          tipo: 'TUTOR',
          nombre: 'Ana Pérez',
          tipoDocumento: 'CC',
          numeroDocumento: '1082345678',
        },
        firmaPng: firmaPngBase64(),
      })
      .expect(201);
  }
  if (o.finalizar !== false) {
    await como(token, request(m1.url).post(`/api/atenciones/${id}/finalizar`))
      .send({ version: await version() })
      .expect(200);
  }
  return id;
}
let vacunaN = 0;
function vacunar(mascotaId: string, atencionId: string, cuando: Date, clinicaId = CLINICA_A) {
  m1.dobles.vacunas.vacunas.push(
    new VacunaAplicada({
      id: `00000000-0000-4000-8000-${String(++vacunaN).padStart(12, '0')}`,
      clinicaId,
      sedeId: SEDE_1,
      mascotaId,
      atencionId,
      insumoLineaId: `linea-${vacunaN}`,
      productoId: 'producto-1',
      nombreVacuna: 'Triple canina',
      loteId: 'lote-1',
      codigoLote: 'L-2027-009',
      dosisCodigo: 'REFUERZO',
      dosisNombre: 'Refuerzo anual',
      aplicadaEn: cuando,
      proximaDosisFecha: '2027-12-01',
      veterinarioId: 'v-1',
      veterinarioNombre: 'Dra. Laura Gómez',
    }),
  );
}
const dia = (n: number, hora = 15) => new Date(Date.UTC(2026, 10, n, hora, 0, 0));

async function mascotaConHistoria() {
  const tutorId = await tutorNuevo();
  const mascotaId = await mascotaNueva(tutorId);
  return { tutorId, mascotaId };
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
  cirugiaId = null;
  // `reiniciar` vacía el registro de extensiones: M1-010, M1-011 y M1-012 vuelven a enchufarse.
  m1.app.get(RegistroDeExtensionesDeServiciosEInsumos).registrar();
  m1.app.get(RegistroDeExtensionesDeReceta).registrar();
  m1.app.get(RegistroDeExtensionesDeConsentimiento).registrar();
});

describe('Historia 1: el veterinario revisa la historia antes de atender', () => {
  it('Línea de tiempo: una mascota con 5 atenciones, 3 vacunas y 1 receta se ve de más reciente a más antigua, filtrable por tipo y fechas', async () => {
    const { mascotaId } = await mascotaConHistoria();
    const ids: string[] = [];
    for (let n = 1; n <= 5; n++) {
      ids.push(await atencion(mascotaId, { cuando: dia(n * 2), receta: n === 3 }));
    }
    vacunar(mascotaId, ids[0], dia(2, 16));
    vacunar(mascotaId, ids[1], dia(4, 16));
    vacunar(mascotaId, ids[3], dia(8, 16));

    const res = await historia(dra(), mascotaId).expect(200);
    expect(res.body).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 9 });
    const tipos = (res.body.items as any[]).map((i) => i.tipo);
    expect(tipos.filter((t) => t === 'ATENCION')).toHaveLength(5);
    expect(tipos.filter((t) => t === 'VACUNA')).toHaveLength(3);
    expect(tipos.filter((t) => t === 'RECETA')).toHaveLength(1);
    const fechas = (res.body.items as any[]).map((i) => Date.parse(i.fecha));
    expect(fechas).toEqual([...fechas].sort((a, b) => b - a));
    expect(res.body.items[0]).toEqual({
      tipo: 'ATENCION',
      fecha: '2026-11-10T10:00:00-05:00',
      resumen: 'Consulta: Vómito desde ayer',
      referenciaId: ids[4],
      atencionId: ids[4],
      veterinarioNombre: 'Dra. Laura Gómez',
      detalle: expect.objectContaining({ tipoDeAtencion: 'CONSULTA', motivo: 'Vómito desde ayer' }),
      adendas: [],
    });
    const receta = (res.body.items as any[]).find((i) => i.tipo === 'RECETA');
    expect(receta).toMatchObject({
      atencionId: ids[2],
      resumen: expect.stringMatching(/^Receta RX-\d{6} · 1 medicamento$/),
    });
    const vacuna = (res.body.items as any[]).find((i) => i.tipo === 'VACUNA');
    expect(vacuna.detalle).toMatchObject({
      nombreVacuna: 'Triple canina',
      codigoLote: 'L-2027-009',
    });

    const soloVacunas = await historia(dra(), mascotaId, '?tipo=VACUNA').expect(200);
    expect(soloVacunas.body.total).toBe(3);
    expect((soloVacunas.body.items as any[]).every((i) => i.tipo === 'VACUNA')).toBe(true);

    // Días 4 al 8 de la clínica: atenciones del 4, 6 y 8; vacunas del 4 y del 8; la receta es del día 6.
    const rango = await historia(dra(), mascotaId, '?desde=2026-11-04&hasta=2026-11-08').expect(
      200,
    );
    expect(rango.body.total).toBe(6);
    const soloAtenciones = await historia(
      dra(),
      mascotaId,
      '?tipo=ATENCION&desde=2026-11-04&hasta=2026-11-08',
    ).expect(200);
    expect((soloAtenciones.body.items as any[]).map((i) => i.referenciaId)).toEqual([
      ids[3],
      ids[2],
      ids[1],
    ]);
  });

  it('Línea de tiempo: las páginas se recorren sin repetir ni saltar registros', async () => {
    const { mascotaId } = await mascotaConHistoria();
    const ids: string[] = [];
    for (let n = 1; n <= 5; n++) ids.push(await atencion(mascotaId, { cuando: dia(n) }));
    const p1 = await historia(dra(), mascotaId, '?pagina=1&tamanoPagina=2').expect(200);
    const p2 = await historia(dra(), mascotaId, '?pagina=2&tamanoPagina=2').expect(200);
    const p3 = await historia(dra(), mascotaId, '?pagina=3&tamanoPagina=2').expect(200);
    const vistos = [p1, p2, p3].flatMap((p) => (p.body.items as any[]).map((i) => i.referenciaId));
    expect(vistos).toEqual([...ids].reverse());
    expect(p3.body).toMatchObject({ total: 5, pagina: 3, tamanoPagina: 2 });
  });

  it('Línea de tiempo: el consentimiento firmado de una atención finalizada aparece sin la imagen de la firma', async () => {
    const { mascotaId } = await mascotaConHistoria();
    const id = await atencion(mascotaId, { cuando: dia(3), consentimiento: true });
    const res = await historia(dra(), mascotaId, '?tipo=CONSENTIMIENTO').expect(200);
    expect(res.body.items).toEqual([
      {
        tipo: 'CONSENTIMIENTO',
        fecha: expect.stringMatching(/-05:00$/),
        resumen: 'Consentimiento de cirugía firmado por Ana Pérez',
        referenciaId: expect.stringMatching(/^[0-9a-f-]{36}$/),
        atencionId: id,
        veterinarioNombre: null,
        detalle: {
          tipoDeConsentimiento: 'CIRUGIA',
          firmante: 'Ana Pérez',
          tipoDeFirmante: 'TUTOR',
        },
      },
    ]);
    expect(JSON.stringify(res.body)).not.toContain(firmaPngBase64());
  });

  it('Adendas (M1-014): la atención trae sus adendas con autor y hora, el total no las cuenta y los demás registros no llevan el campo', async () => {
    const { mascotaId } = await mascotaConHistoria();
    const id = await atencion(mascotaId, { cuando: dia(3), consentimiento: true });
    m1.dobles.reloj.fijar(dia(5));
    await como(
      dra({ sub: OTRO_VETERINARIO, nombre: 'Dr. Pablo Ruiz' }),
      request(m1.url).post(`/api/atenciones/${id}/adendas`),
    )
      .send({ texto: 'El peso correcto es 12,8 kg' })
      .expect(201);

    const res = await historia(dra(), mascotaId).expect(200);
    const atencionItem = (res.body.items as any[]).find((i) => i.tipo === 'ATENCION');
    expect(atencionItem.adendas).toEqual([
      {
        adendaId: expect.stringMatching(/^[0-9a-f-]{36}$/),
        texto: 'El peso correcto es 12,8 kg',
        autorId: OTRO_VETERINARIO,
        autorNombre: 'Dr. Pablo Ruiz',
        creadaEn: expect.stringMatching(/-05:00$/),
      },
    ]);
    const consentimiento = (res.body.items as any[]).find((i) => i.tipo === 'CONSENTIMIENTO');
    expect(consentimiento).not.toHaveProperty('adendas');
    expect(res.body.total).toBe(2);
  });

  it('Borradores: un borrador de otro veterinario no aparece; solo se muestran atenciones finalizadas', async () => {
    const { mascotaId } = await mascotaConHistoria();
    const finalizada = await atencion(mascotaId, { cuando: dia(3) });
    const ajeno = await atencion(mascotaId, {
      cuando: dia(4),
      finalizar: false,
      receta: true,
      consentimiento: true,
      veterinario: colega,
    });
    const propio = await atencion(mascotaId, { cuando: dia(5), finalizar: false, receta: true });

    for (const token of [dra(), admin(), colega()]) {
      const res = await historia(token, mascotaId).expect(200);
      expect(res.body.total).toBe(1);
      expect((res.body.items as any[]).map((i) => i.referenciaId)).toEqual([finalizada]);
      expect(JSON.stringify(res.body)).not.toContain(ajeno);
      expect(JSON.stringify(res.body)).not.toContain(propio);
    }
    // Ni las recetas ni los consentimientos de un borrador entran, ni su peso en la curva.
    expect((await historia(dra(), mascotaId, '?tipo=RECETA').expect(200)).body.total).toBe(0);
    expect((await historia(dra(), mascotaId, '?tipo=CONSENTIMIENTO').expect(200)).body.total).toBe(
      0,
    );
  });

  it('Recepción: la recepcionista que intenta abrir la historia se rechaza con el aviso de rol', async () => {
    const { mascotaId } = await mascotaConHistoria();
    await atencion(mascotaId, { cuando: dia(3) });
    const res = await historia(recepcion(), mascotaId).expect(403);
    expect(res.body).toMatchObject({ codigoError: 'PROHIBIDO', mensaje: MENSAJE_PROHIBIDO });
    expect(JSON.stringify(res.body)).not.toContain('Vómito');
    await request(m1.url).get(`/api/mascotas/${mascotaId}/historia`).expect(401);
  });

  it('el administrador de la clínica también la ve y no necesita sede activa', async () => {
    const { mascotaId } = await mascotaConHistoria();
    await atencion(mascotaId, { cuando: dia(3) });
    const res = await historia(admin(), mascotaId).expect(200);
    expect(res.body.total).toBe(1);
  });

  it('FR-004: la historia es de solo lectura (no hay otro método sobre la ruta)', async () => {
    const { mascotaId } = await mascotaConHistoria();
    for (const metodo of ['post', 'put', 'patch', 'delete'] as const) {
      const res = await como(dra(), request(m1.url)[metodo](`/api/mascotas/${mascotaId}/historia`));
      expect([404, 405]).toContain(res.status);
    }
  });
});

describe('Casos límite', () => {
  it('La historia de una mascota fallecida sigue disponible', async () => {
    const { tutorId, mascotaId } = await mascotaConHistoria();
    await atencion(mascotaId, { cuando: dia(3), peso: '12.4' });
    await como(recepcion(), request(m1.url).post(`/api/mascotas/${mascotaId}/fallecimiento`))
      .send({ fecha: '2026-11-30', version: await versionDeMascota(tutorId, mascotaId) })
      .expect(200);
    const res = await historia(dra(), mascotaId).expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.curvaPeso).toHaveLength(1);
  });

  it('BR-001: la historia sigue al animal aunque cambie de tutor', async () => {
    const { tutorId, mascotaId } = await mascotaConHistoria();
    await atencion(mascotaId, { cuando: dia(3) });
    const nuevo = await tutorNuevo();
    await como(recepcion(), request(m1.url).patch(`/api/mascotas/${mascotaId}/tutor`))
      .send({ tutorId: nuevo, version: await versionDeMascota(tutorId, mascotaId) })
      .expect(200);
    await atencion(mascotaId, { cuando: dia(4) });
    const res = await historia(dra(), mascotaId).expect(200);
    expect(res.body.total).toBe(2);
  });

  it('La curva de peso usa el peso de cada atención finalizada, de la más antigua a la más reciente, sin depender de filtros ni páginas', async () => {
    const { mascotaId } = await mascotaConHistoria();
    const a1 = await atencion(mascotaId, { cuando: dia(2), peso: '11' });
    await atencion(mascotaId, { cuando: dia(4) });
    const a3 = await atencion(mascotaId, { cuando: dia(6), peso: '12.4' });
    await atencion(mascotaId, { cuando: dia(8), peso: '13', finalizar: false });

    const esperada = [
      { atencionId: a1, fecha: '2026-11-02T10:00:00-05:00', pesoKg: '11.00' },
      { atencionId: a3, fecha: '2026-11-06T10:00:00-05:00', pesoKg: '12.40' },
    ];
    expect((await historia(dra(), mascotaId).expect(200)).body.curvaPeso).toEqual(esperada);
    const filtrada = await historia(
      dra(),
      mascotaId,
      '?tipo=VACUNA&desde=2026-11-05&hasta=2026-11-05&pagina=1&tamanoPagina=1',
    ).expect(200);
    expect(filtrada.body.items).toEqual([]);
    expect(filtrada.body.curvaPeso).toEqual(esperada);
  });

  it('SC-001: el 100% de las atenciones finalizadas aparece, también al recorrer más de una página', async () => {
    const { mascotaId } = await mascotaConHistoria();
    const ids: string[] = [];
    for (let n = 1; n <= 25; n++) ids.push(await atencion(mascotaId, { cuando: dia(1, n % 24) }));
    const p1 = await historia(dra(), mascotaId, '?tipo=ATENCION').expect(200);
    const p2 = await historia(dra(), mascotaId, '?tipo=ATENCION&pagina=2').expect(200);
    expect(p1.body.total).toBe(25);
    const vistos = [...p1.body.items, ...p2.body.items].map((i: any) => i.referenciaId);
    expect(new Set(vistos).size).toBe(25);
    expect([...vistos].sort()).toEqual([...ids].sort());
  });
});

describe('Errores', () => {
  it('MASCOTA_NO_ENCONTRADA: una mascota inexistente, de otra clínica o con identificador que no es UUID', async () => {
    const { mascotaId } = await mascotaConHistoria();
    await atencion(mascotaId, { cuando: dia(3) });
    for (const [token, id] of [
      [dra(), ID_INEXISTENTE],
      [admin(CLINICA_B), mascotaId],
      [dra(), 'no-es-uuid'],
    ] as const) {
      const res = await historia(token, id).expect(404);
      expect(res.body).toMatchObject({
        codigoError: 'MASCOTA_NO_ENCONTRADA',
        mensaje: MENSAJE_MASCOTA,
      });
    }
  });

  it('DATOS_INVALIDOS: tipo, fechas y paginación fuera de lo permitido, con el campo', async () => {
    const { mascotaId } = await mascotaConHistoria();
    const casos: Array<[string, string]> = [
      ['?tipo=CITA', 'tipo'],
      ['?desde=01/12/2026', 'desde'],
      ['?hasta=2026-13-45', 'hasta'],
      ['?desde=2026-12-02&hasta=2026-12-01', 'hasta'],
      ['?pagina=0', 'pagina'],
      ['?tamanoPagina=101', 'tamanoPagina'],
    ];
    for (const [consulta, campo] of casos) {
      const res = await historia(dra(), mascotaId, consulta).expect(400);
      expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
      expect(res.body.detalles.map((d: any) => d.campo)).toContain(campo);
    }
  });
});

describe('OpenAPI', () => {
  it('T015: /docs-json documenta el endpoint con sus roles y errores', async () => {
    const doc = (await request(m1.url).get('/docs-json').expect(200)).body;
    const get = doc.paths['/api/mascotas/{mascotaId}/historia'].get;
    expect(get.description).toContain('VETERINARIO y ADMIN_CLINICA');
    expect(get.responses['403'].description).toContain('PROHIBIDO');
    expect(get.responses['404'].description).toContain('MASCOTA_NO_ENCONTRADA');
    expect(get.parameters.map((p: any) => p.name)).toEqual(
      expect.arrayContaining(['tipo', 'desde', 'hasta', 'pagina', 'tamanoPagina']),
    );
  });
});
