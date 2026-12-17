// Feature M1-009
// Feature M2-012
// Registrar atención clínica, de punta a punta: la app de M1 con el módulo REAL del contexto
// `clinica` (controller, casos de uso, guards RS256, adaptador del outbox con la fábrica de sobres
// real, registro neutro de extensiones) y los contextos `registro` y `catalogos` que usa, con el
// acceso a datos y el outbox en memoria y un reloj fijo (22:55 del 1 de dic de 2026 en Bogotá).
// Cada escenario de la spec lleva su nombre. Los servicios e insumos de una atención los agrega
// M1-010 (todavía no existe): aquí se siembran las líneas con el acceso a datos y todo lo demás
// (catálogo de servicios, mascotas, tutores, finalización, aviso) va por la API real. Lo que hacen
// M2, M3 y M4 con el aviso no se puede probar aquí: se prueba que el aviso correcto queda en el
// outbox, en la misma transacción del cambio, y que cumple el contrato
// (test/contract/atencion-finalizada.publicacion.spec.ts).
import request from 'supertest';
import { ErrorDominio } from '../../src/domain/errors/error-dominio';
import { LineaServicio } from '../../src/domain/model/clinica/linea-servicio-insumo';
import { crearAppAtencion, type AppAtencion } from '../support/app-atencion';
import { unaLineaDeInsumo } from '../support/lineas-ejemplo';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1, SEDE_2, USUARIO_1 } from '../support/tokens';

const CLINICA_B = '55555555-5555-4555-8555-555555555555';
const OTRO_VETERINARIO = '99999999-9999-4999-8999-999999999999';
const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CITA = 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e7f';
const HOSPITALIZACION = 'd4e5f6a7-b8c9-4dae-9f20-3b4c5d6e7f80';
const MENSAJE_NO_EDITABLE = 'La atención ya está finalizada; use una adenda.';
const MENSAJE_NO_ES_AUTOR =
  'Solo el veterinario que inició la atención puede editarla o finalizarla.';
const MENSAJE_SIN_SERVICIOS = 'La atención necesita al menos un servicio para finalizarse.';
const MENSAJE_TIPO =
  'Una evolución debe indicar la hospitalización a la que pertenece, y las demás atenciones no pueden indicarla.';
const MENSAJE_FALLECIDA = 'La mascota está registrada como fallecida.';
const MENSAJE_MASCOTA = 'La mascota no existe en la clínica.';
const MENSAJE_ATENCION = 'La atención no existe en la clínica.';
const MENSAJE_CITA = 'Ya existe una atención para esa cita.';
const MENSAJE_VERSION = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';

let m1: AppAtencion;
let canino: string;
let caninoB: string;

const tokenDe = (roles: string[], clinicaId: string | null = CLINICA_A, extra = {}) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1], ...extra }));
const dra = (extra = {}) =>
  tokenDe(['VETERINARIO'], CLINICA_A, { nombre: 'Dra. Laura Gómez', ...extra });
const colega = () => dra({ sub: OTRO_VETERINARIO, nombre: 'Dr. Pablo Ruiz' });
const recepcion = (clinicaId = CLINICA_A) => tokenDe(['RECEPCIONISTA'], clinicaId);
const admin = (clinicaId = CLINICA_A) => tokenDe(['ADMIN_CLINICA'], clinicaId);
const como = (token: string, r: request.Test, sede: string | null = SEDE_1) =>
  sede
    ? r.set('Authorization', `Bearer ${token}`).set('X-Sede-Id', sede)
    : r.set('Authorization', `Bearer ${token}`);

const abrir = (token: string, cuerpo: object, sede: string | null = SEDE_1) =>
  como(token, request(m1.url).post('/api/atenciones'), sede).send(cuerpo);
const ver = (token: string, id: string) =>
  como(token, request(m1.url).get(`/api/atenciones/${id}`), null);
const guardar = (token: string, id: string, cuerpo: object) =>
  como(token, request(m1.url).put(`/api/atenciones/${id}`), null).send(cuerpo);
const finalizar = (token: string, id: string, cuerpo: object) =>
  como(token, request(m1.url).post(`/api/atenciones/${id}/finalizar`), null).send(cuerpo);
const descartar = (token: string, id: string) =>
  como(token, request(m1.url).delete(`/api/atenciones/${id}`), null);
const misBorradores = (token: string, consulta = '?estado=BORRADOR') =>
  como(token, request(m1.url).get(`/api/atenciones${consulta}`), null);

let documento = 3_000_000_000;
async function tutorNuevo(clinicaId = CLINICA_A): Promise<string> {
  const res = await como(recepcion(clinicaId), request(m1.url).post('/api/tutores'), null)
    .send({
      tipoDocumento: 'CC',
      numeroDocumento: String(++documento),
      nombres: 'Ana',
      apellidos: 'Pérez',
    })
    .expect(201);
  return res.body.tutorId;
}
interface FichaApi {
  mascotaId: string;
  nombre: string;
  estado: string;
  pesoKg: string | null;
  version: number;
  tutorId: string;
}
async function fichaDe(tutorId: string, mascotaId: string, clinicaId = CLINICA_A) {
  const lista = await como(
    recepcion(clinicaId),
    request(m1.url).get(`/api/tutores/${tutorId}/mascotas`),
    null,
  ).expect(200);
  return (lista.body.items as FichaApi[]).find((m) => m.mascotaId === mascotaId)!;
}
async function mascotaNueva(
  tutorId: string,
  cambios: object = {},
  clinicaId = CLINICA_A,
): Promise<FichaApi> {
  const { body } = await como(recepcion(clinicaId), request(m1.url).post('/api/mascotas'), null)
    .send({
      tutorId,
      nombre: 'Luna',
      especieId: clinicaId === CLINICA_A ? canino : caninoB,
      sexo: 'HEMBRA',
      esterilizado: false,
      tamano: 'MEDIANO',
      fechaNacimiento: '2024-03-10',
      pesoKg: '12.00',
      ...cambios,
    })
    .expect(201);
  return fichaDe(tutorId, body.mascotaId, clinicaId);
}
interface ServicioApi {
  servicioId: string;
  codigo: string;
  nombre: string;
  categoria: string;
  requiereConsentimiento: boolean;
  precioBase: string;
  preciosPorTamano: Record<string, string>;
  categoriaImpuesto: string;
  agendable: boolean;
  duracionMin: number;
  version: number;
}
let codigo = 0;
async function servicioNuevo(cambios: object = {}, clinicaId = CLINICA_A): Promise<ServicioApi> {
  const res = await como(admin(clinicaId), request(m1.url).post('/admin/servicios'), null)
    .send({
      codigo: `SRV-${++codigo}`,
      nombre: 'Consulta de urgencia',
      categoria: 'URGENCIA',
      duracionMin: 30,
      agendable: true,
      precioBase: '60000',
      categoriaImpuesto: 'GENERAL',
      ...cambios,
    })
    .expect(201);
  return res.body;
}
async function cambiarPrecio(s: ServicioApi, precioBase: string, preciosPorTamano = {}) {
  const res = await como(admin(), request(m1.url).put(`/admin/servicios/${s.servicioId}`), null)
    .send({
      nombre: s.nombre,
      categoria: s.categoria,
      duracionMin: s.duracionMin,
      agendable: s.agendable,
      requiereConsentimiento: s.requiereConsentimiento,
      precioBase,
      preciosPorTamano,
      categoriaImpuesto: s.categoriaImpuesto,
      version: s.version,
    })
    .expect(200);
  return res.body as ServicioApi;
}

let lineas = 0;
/** Lo que hará M1-010: una línea de servicio en la atención, con el precio todavía sin congelar. */
function agregarServicio(atencionId: string, s: ServicioApi, cantidad = 1): string {
  const id = `11111111-2222-4333-8444-${String(++lineas).padStart(12, '0')}`;
  m1.dobles.atenciones.serviciosDeAtencion.push(
    new LineaServicio({
      id,
      clinicaId: CLINICA_A,
      atencionId,
      servicioId: s.servicioId,
      codigo: s.codigo,
      nombre: s.nombre,
      categoriaServicio: s.categoria as LineaServicio['categoriaServicio'],
      cantidad,
      precioBase: null,
      categoriaImpuesto: s.categoriaImpuesto as LineaServicio['categoriaImpuesto'],
      requiereConsentimiento: s.requiereConsentimiento,
    }),
  );
  return id;
}

/** Abre una atención de la doctora para una mascota nueva. */
async function atencionNueva(
  cambios: object = {},
  mascota?: FichaApi,
): Promise<{ atencionId: string; mascota: FichaApi; tutorId: string; version: number }> {
  const tutorId = mascota?.tutorId ?? (await tutorNuevo());
  const ficha = mascota ?? (await mascotaNueva(tutorId));
  const res = await abrir(dra(), {
    mascotaId: ficha.mascotaId,
    tipo: 'CONSULTA',
    ...cambios,
  }).expect(201);
  return { atencionId: res.body.atencionId, mascota: ficha, tutorId, version: res.body.version };
}
const avisos = () => m1.dobles.outbox.filas.filter((f) => f.tipoEvento === 'ATENCION_FINALIZADA');

beforeAll(async () => {
  m1 = await crearAppAtencion();
  const idsDe = async (clinicaId: string) => {
    const r = await como(admin(clinicaId), request(m1.url).get('/api/especies'), null).expect(200);
    return (r.body.items as Array<{ codigo: string; especieId: string }>).find(
      (e) => e.codigo === 'CANINO',
    )!.especieId;
  };
  canino = await idsDe(CLINICA_A);
  caninoB = await idsDe(CLINICA_B);
});
afterAll(async () => {
  await m1.app.close();
});
beforeEach(() => {
  m1.dobles.reiniciar();
});

// Feature M2-012
it('El detalle enlaza el ingreso a hospitalización con la mascota y la atención', async () => {
  const { atencionId, mascota, version } = await atencionNueva();
  const destino =
    'https://agenda.test/m2/hospitalizacion/ingreso?mascotaId=' +
    encodeURIComponent(mascota.mascotaId) +
    '&atencionId=' +
    encodeURIComponent(atencionId);
  const detalle = async () => (await ver(dra(), atencionId).expect(200)).body;
  expect((await detalle()).urlIngresoHospitalizacion).toBe(destino);
  agregarServicio(atencionId, await servicioNuevo());
  await finalizar(dra(), atencionId, { version }).expect(200);
  expect((await detalle()).urlIngresoHospitalizacion).toBe(destino);

  const { body } = await request(m1.url).get('/docs-json').expect(200);
  expect(
    body.components.schemas.AtencionDetalleDto.properties.urlIngresoHospitalizacion,
  ).toMatchObject({
    type: 'string',
    format: 'uri',
  });
});

describe('Historia 1: el veterinario registra y finaliza una atención', () => {
  it('Desde la sala de espera: abre una atención nueva desde la cita y queda en «Borrador» con la cita, la sede activa y quien la abrió', async () => {
    const tutorId = await tutorNuevo();
    const luna = await mascotaNueva(tutorId);

    const res = await abrir(dra(), {
      mascotaId: luna.mascotaId,
      tipo: 'CONSULTA',
      citaId: CITA,
      motivo: 'Vómito desde ayer',
    }).expect(201);
    expect(res.body).toEqual({
      atencionId: expect.any(String),
      estado: 'BORRADOR',
      iniciadaEn: '2026-12-01T22:55:00-05:00',
      version: 1,
    });

    const detalle = (await ver(dra(), res.body.atencionId).expect(200)).body;
    expect(detalle).toMatchObject({
      atencionId: res.body.atencionId,
      tipo: 'CONSULTA',
      estado: 'BORRADOR',
      sedeId: SEDE_1,
      citaId: CITA,
      hospitalizacionId: null,
      mascota: { mascotaId: luna.mascotaId, nombre: 'Luna' },
      veterinario: { usuarioId: USUARIO_1, nombre: 'Dra. Laura Gómez' },
      iniciadaEn: '2026-12-01T22:55:00-05:00',
      finalizadaEn: null,
      motivo: 'Vómito desde ayer',
      servicios: [],
      insumos: [],
      version: 1,
    });
    // El tutor es el de la mascota al iniciar, el responsable es quien tiene el token.
    const guardada = m1.dobles.atenciones.atenciones.get(res.body.atencionId)!;
    expect(guardada.tutorId).toBe(tutorId);
    expect(m1.dobles.atenciones.auditoria.get(guardada.id)!.creadoPor).toBe(USUARIO_1);
    // Abrir una atención no avisa a nadie.
    expect(m1.dobles.outbox.filas).toEqual([]);
  });

  it('Finalizar: con un servicio queda «Finalizada», el precio se congela según el tamaño y se publica ATENCION_FINALIZADA', async () => {
    const tutorId = await tutorNuevo();
    const rocky = await mascotaNueva(tutorId, { nombre: 'Rocky', tamano: 'GRANDE' });
    const servicio = await servicioNuevo({
      preciosPorTamano: { PEQUENO: '40000', GRANDE: '70000.50' },
    });
    const { atencionId, version } = await atencionNueva({ citaId: CITA }, rocky);
    const lineaId = agregarServicio(atencionId, servicio, 2);
    // BR-002: mientras sea borrador, el precio de la línea sigue sin congelar.
    expect((await ver(dra(), atencionId).expect(200)).body.servicios[0]).toMatchObject({
      lineaId,
      cantidad: 2,
      precioBase: null,
    });

    m1.dobles.reloj.avanzarMinutos(45);
    const res = await finalizar(dra(), atencionId, { version }).expect(200);
    expect(res.body).toEqual({ estado: 'FINALIZADA', finalizadaEn: '2026-12-01T23:40:00-05:00' });

    const detalle = (await ver(dra(), atencionId).expect(200)).body;
    expect(detalle).toMatchObject({
      estado: 'FINALIZADA',
      finalizadaEn: '2026-12-01T23:40:00-05:00',
      version: version + 1,
    });
    expect(detalle.servicios).toEqual([
      expect.objectContaining({ lineaId, cantidad: 2, precioBase: '70000.50' }),
    ]);

    expect(avisos()).toHaveLength(1);
    const aviso = avisos()[0];
    expect(aviso.routingKey).toBe('pacientes.atencion.finalizada');
    expect(aviso.sobre).toMatchObject({
      tipoEvento: 'ATENCION_FINALIZADA',
      clinicaId: CLINICA_A,
      ocurridoEn: '2026-12-01T23:40:00-05:00',
    });
    expect(aviso.sobre.datos).toMatchObject({
      atencionId,
      tipo: 'CONSULTA',
      sedeId: SEDE_1,
      citaId: CITA,
      hospitalizacionId: null,
      iniciadaEn: '2026-12-01T22:55:00-05:00',
      finalizadaEn: '2026-12-01T23:40:00-05:00',
      mascota: {
        mascotaId: rocky.mascotaId,
        nombre: 'Rocky',
        especieCodigo: 'CANINO',
        tamano: 'GRANDE',
      },
      tutor: { tutorId, nombre: 'Ana Pérez', tipoDocumento: 'CC' },
      veterinario: { usuarioId: USUARIO_1, nombre: 'Dra. Laura Gómez' },
      servicios: [
        {
          lineaId,
          servicioId: servicio.servicioId,
          codigo: servicio.codigo,
          categoriaServicio: 'URGENCIA',
          cantidad: '2',
          precioBase: '70000.50',
          categoriaImpuesto: 'GENERAL',
        },
      ],
      insumos: [],
    });
  });

  it('Precio por tamaño (T010 de M1-002): un perro grande se cobra con el precio de GRANDE; sin precio propio para su tamaño, con el precio base', async () => {
    const tutorId = await tutorNuevo();
    const grande = await mascotaNueva(tutorId, { nombre: 'Rocky', tamano: 'GRANDE' });
    const mediano = await mascotaNueva(tutorId, { nombre: 'Luna', tamano: 'MEDIANO' });
    const bano = await servicioNuevo({
      nombre: 'Baño',
      categoria: 'PELUQUERIA',
      precioBase: '50000',
      preciosPorTamano: { GRANDE: '80000' },
    });

    const a = await atencionNueva({}, grande);
    const lineaGrande = agregarServicio(a.atencionId, bano);
    await finalizar(dra(), a.atencionId, { version: a.version }).expect(200);
    const b = await atencionNueva({}, mediano);
    const lineaMediano = agregarServicio(b.atencionId, bano);
    await finalizar(dra(), b.atencionId, { version: b.version }).expect(200);

    const precio = async (atencionId: string, lineaId: string) =>
      (await ver(dra(), atencionId).expect(200)).body.servicios.find(
        (l: { lineaId: string }) => l.lineaId === lineaId,
      ).precioBase;
    expect(await precio(a.atencionId, lineaGrande)).toBe('80000.00');
    expect(await precio(b.atencionId, lineaMediano)).toBe('50000.00');
  });

  it('Atención en borrador (T020 de M1-002): si el precio cambia antes de finalizar, la línea se congela con el vigente al finalizar (65.000), no el de cuando se agregó', async () => {
    const servicio = await servicioNuevo({ precioBase: '60000' });
    const { atencionId, version } = await atencionNueva();
    agregarServicio(atencionId, servicio);
    const cambiado = await cambiarPrecio(servicio, '65000');

    await finalizar(dra(), atencionId, { version }).expect(200);
    expect((await ver(dra(), atencionId).expect(200)).body.servicios[0].precioBase).toBe(
      '65000.00',
    );
    expect(
      (avisos()[0].sobre.datos as { servicios: Array<{ precioBase: string }> }).servicios[0]
        .precioBase,
    ).toBe('65000.00');

    // Un cambio posterior ya no toca lo finalizado (SC-003).
    await cambiarPrecio({ ...servicio, version: cambiado.version }, '90000');
    expect((await ver(dra(), atencionId).expect(200)).body.servicios[0].precioBase).toBe(
      '65000.00',
    );
  });

  it('un servicio archivado después de agregarse a un borrador se finaliza con su precio vigente (el historial lo conserva)', async () => {
    const servicio = await servicioNuevo({ precioBase: '60000' });
    const { atencionId, version } = await atencionNueva();
    agregarServicio(atencionId, servicio);
    await como(
      admin(),
      request(m1.url).patch(`/admin/servicios/${servicio.servicioId}/archivar`),
      null,
    )
      .send({ version: servicio.version })
      .expect(200);
    await finalizar(dra(), atencionId, { version }).expect(200);
    expect((await ver(dra(), atencionId).expect(200)).body.servicios[0].precioBase).toBe(
      '60000.00',
    );
  });

  it('los insumos viajan en el aviso con su lineaId, cantidad como texto y el precio de M4; no cambian de precio al finalizar', async () => {
    const servicio = await servicioNuevo();
    const { atencionId, version } = await atencionNueva();
    agregarServicio(atencionId, servicio);
    m1.dobles.atenciones.insumosDeAtencion.push(
      unaLineaDeInsumo({ clinicaId: CLINICA_A, atencionId, cantidad: '1.50' }),
      unaLineaDeInsumo({
        id: '77777777-8888-4999-8aaa-000000000001',
        clinicaId: CLINICA_A,
        atencionId,
        nombre: 'Gasas',
        cantidad: '10.00',
        facturable: false,
        precioBase: '0.00',
      }),
    );
    await finalizar(dra(), atencionId, { version }).expect(200);
    const datos = avisos()[0].sobre.datos as { insumos: Array<Record<string, unknown>> };
    expect(datos.insumos).toEqual([
      expect.objectContaining({
        lineaId: '66666666-7777-4888-9999-000000000000',
        cantidad: '1.5',
        unidad: 'AMPOLLA',
        facturable: true,
        precioBase: '18000.00',
      }),
      expect.objectContaining({
        nombre: 'Gasas',
        cantidad: '10',
        facturable: false,
        precioBase: '0.00',
      }),
    ]);
  });

  it('Sin servicios: se rechaza con el aviso «La atención necesita al menos un servicio para finalizarse», sigue en borrador y no publica nada', async () => {
    const { atencionId, version } = await atencionNueva();
    const res = await finalizar(dra(), atencionId, { version }).expect(409);
    expect(res.body).toMatchObject({
      codigoError: 'ATENCION_SIN_SERVICIOS',
      mensaje: MENSAJE_SIN_SERVICIOS,
    });
    expect((await ver(dra(), atencionId).expect(200)).body).toMatchObject({
      estado: 'BORRADOR',
      version,
    });
    expect(avisos()).toEqual([]);
    // Con un servicio, el mismo borrador sí se finaliza.
    agregarServicio(atencionId, await servicioNuevo());
    await finalizar(dra(), atencionId, { version }).expect(200);
    expect(avisos()).toHaveLength(1);
  });

  it('Peso actualizado: un examen físico con 12,4 kg deja la ficha de la mascota con 12,4 kg al finalizar (T027 de M1-004)', async () => {
    const tutorId = await tutorNuevo();
    const luna = await mascotaNueva(tutorId, { pesoKg: '11.00' });
    expect(luna.pesoKg).toBe('11.00');
    const { atencionId, version } = await atencionNueva({}, luna);
    agregarServicio(atencionId, await servicioNuevo());
    const guardado = await guardar(dra(), atencionId, {
      examenFisico: { pesoKg: '12.4', temperaturaC: '38.5' },
      version,
    }).expect(200);
    // Mientras sea borrador, la ficha no cambia.
    expect((await fichaDe(tutorId, luna.mascotaId)).pesoKg).toBe('11.00');

    await finalizar(dra(), atencionId, { version: guardado.body.version }).expect(200);
    const ficha = await fichaDe(tutorId, luna.mascotaId);
    expect(ficha.pesoKg).toBe('12.40');
    expect(ficha.version).toBe(luna.version + 1);
  });

  it('sin peso en el examen la ficha no se toca (ni cambia su versión)', async () => {
    const tutorId = await tutorNuevo();
    const luna = await mascotaNueva(tutorId, { pesoKg: '11.00' });
    const { atencionId, version } = await atencionNueva({}, luna);
    agregarServicio(atencionId, await servicioNuevo());
    const guardado = await guardar(dra(), atencionId, {
      examenFisico: { temperaturaC: '38.5' },
      version,
    }).expect(200);
    await finalizar(dra(), atencionId, { version: guardado.body.version }).expect(200);
    expect(await fichaDe(tutorId, luna.mascotaId)).toMatchObject({
      pesoKg: '11.00',
      version: luna.version,
    });
  });

  it('guarda el borrador con control de versión: los textos y el examen físico se reemplazan y la versión sube', async () => {
    const { atencionId, version } = await atencionNueva();
    const res = await guardar(dra(), atencionId, {
      motivo: 'Control',
      anamnesis: 'Come bien',
      diagnosticoPresuntivo: 'Gastritis',
      diagnosticoDefinitivo: 'Gastritis leve',
      planTratamiento: 'Dieta blanda',
      observaciones: 'Volver en una semana',
      examenFisico: {
        pesoKg: '12.4',
        temperaturaC: '38.5',
        frecuenciaCardiaca: 110,
        frecuenciaRespiratoria: 24,
        mucosas: 'Rosadas',
        tllcSeg: '1.5',
        condicionCorporal: 5,
        hidratacionPct: 5,
        estadoMental: 'Alerta',
      },
      version,
    }).expect(200);
    expect(res.body).toEqual({ atencionId, estado: 'BORRADOR', version: version + 1 });

    const detalle = (await ver(dra(), atencionId).expect(200)).body;
    expect(detalle).toMatchObject({
      motivo: 'Control',
      anamnesis: 'Come bien',
      diagnosticoPresuntivo: 'Gastritis',
      diagnosticoDefinitivo: 'Gastritis leve',
      planTratamiento: 'Dieta blanda',
      observaciones: 'Volver en una semana',
      version: version + 1,
    });
    expect(detalle.examenFisico).toEqual({
      pesoKg: '12.40',
      temperaturaC: '38.5',
      frecuenciaCardiaca: 110,
      frecuenciaRespiratoria: 24,
      mucosas: 'Rosadas',
      tllcSeg: '1.5',
      condicionCorporal: 5,
      hidratacionPct: 5,
      estadoMental: 'Alerta',
    });

    // Con la versión vieja se rechaza; lo ausente se borra.
    const viejo = await guardar(dra(), atencionId, { motivo: 'Otro', version }).expect(409);
    expect(viejo.body).toMatchObject({
      codigoError: 'VERSION_EN_CONFLICTO',
      mensaje: MENSAJE_VERSION,
    });
    await guardar(dra(), atencionId, { motivo: 'Solo motivo', version: version + 1 }).expect(200);
    expect((await ver(dra(), atencionId).expect(200)).body).toMatchObject({
      motivo: 'Solo motivo',
      anamnesis: null,
      examenFisico: null,
    });
  });

  it('con la versión equivocada no finaliza ni publica nada', async () => {
    const { atencionId, version } = await atencionNueva();
    agregarServicio(atencionId, await servicioNuevo());
    const res = await finalizar(dra(), atencionId, { version: version + 5 }).expect(409);
    expect(res.body.codigoError).toBe('VERSION_EN_CONFLICTO');
    expect((await ver(dra(), atencionId).expect(200)).body.estado).toBe('BORRADOR');
    expect(avisos()).toEqual([]);
  });

  it('SC-001: finalizar dos veces o en carrera deja un solo aviso', async () => {
    const { atencionId, version } = await atencionNueva();
    agregarServicio(atencionId, await servicioNuevo());
    const [a, b] = await Promise.all([
      finalizar(dra(), atencionId, { version }),
      finalizar(dra(), atencionId, { version }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    await finalizar(dra(), atencionId, { version }).expect(409);
    expect(avisos()).toHaveLength(1);
  });

  it('NFR-001: si el aviso no se puede escribir en el outbox, la atención sigue en borrador, el precio sin congelar y la ficha sin cambio', async () => {
    const tutorId = await tutorNuevo();
    const luna = await mascotaNueva(tutorId, { pesoKg: '11.00' });
    const { atencionId, version } = await atencionNueva({}, luna);
    agregarServicio(atencionId, await servicioNuevo());
    const guardado = await guardar(dra(), atencionId, {
      examenFisico: { pesoKg: '12.4' },
      version,
    }).expect(200);

    m1.dobles.outbox.falloAlAgregar = new Error('outbox caído');
    const res = await finalizar(dra(), atencionId, { version: guardado.body.version });
    expect(res.status).toBeLessThan(600);
    expect(res.status).not.toBe(200);
    m1.dobles.outbox.falloAlAgregar = null;

    expect((await ver(dra(), atencionId).expect(200)).body).toMatchObject({
      estado: 'BORRADOR',
      finalizadaEn: null,
      servicios: [expect.objectContaining({ precioBase: null })],
    });
    expect((await fichaDe(tutorId, luna.mascotaId)).pesoKg).toBe('11.00');
    expect(avisos()).toEqual([]);
    // Reintentar con el outbox sano sí finaliza.
    await finalizar(dra(), atencionId, { version: guardado.body.version }).expect(200);
    expect(avisos()).toHaveLength(1);
  });
});

describe('Historia 2: solo el autor edita un borrador y nada cambia después de finalizar', () => {
  it('Otro veterinario: no puede editar, finalizar ni descartar el borrador de la Dra. Gómez', async () => {
    const { atencionId, version } = await atencionNueva();
    agregarServicio(atencionId, await servicioNuevo());
    for (const intento of [
      guardar(colega(), atencionId, { motivo: 'Cambio', version }),
      finalizar(colega(), atencionId, { version }),
      descartar(colega(), atencionId),
    ]) {
      const res = await intento.expect(403);
      expect(res.body).toMatchObject({ codigoError: 'NO_ES_AUTOR', mensaje: MENSAJE_NO_ES_AUTOR });
    }
    expect((await ver(dra(), atencionId).expect(200)).body).toMatchObject({
      estado: 'BORRADOR',
      motivo: null,
      version,
    });
    expect(avisos()).toEqual([]);
    // Cualquier veterinario o la administración puede leerla.
    await ver(colega(), atencionId).expect(200);
    await ver(admin(), atencionId).expect(200);
  });

  it('Finalizada: no se edita, no se finaliza otra vez ni se descarta; se sugiere una adenda', async () => {
    const { atencionId, version } = await atencionNueva();
    agregarServicio(atencionId, await servicioNuevo());
    await finalizar(dra(), atencionId, { version }).expect(200);
    const antes = JSON.stringify((await ver(dra(), atencionId).expect(200)).body);

    for (const intento of [
      guardar(dra(), atencionId, { motivo: 'Cambio', version: version + 1 }),
      finalizar(dra(), atencionId, { version: version + 1 }),
      descartar(dra(), atencionId),
    ]) {
      const res = await intento.expect(409);
      expect(res.body).toMatchObject({
        codigoError: 'ATENCION_NO_EDITABLE',
        mensaje: MENSAJE_NO_EDITABLE,
      });
    }
    // También para otro veterinario: primero se dice que ya está finalizada.
    await guardar(colega(), atencionId, { motivo: 'x', version: 2 }).expect(409);
    // SC-002: lo finalizado no cambió.
    expect(JSON.stringify((await ver(dra(), atencionId).expect(200)).body)).toBe(antes);
    expect(avisos()).toHaveLength(1);
  });

  it('Descartar borrador: el autor lo elimina con sus líneas, sin enviar ningún aviso', async () => {
    const { atencionId } = await atencionNueva({ citaId: CITA });
    agregarServicio(atencionId, await servicioNuevo());
    await descartar(dra(), atencionId).expect(204);
    const res = await ver(dra(), atencionId).expect(404);
    expect(res.body).toMatchObject({
      codigoError: 'ATENCION_NO_ENCONTRADA',
      mensaje: MENSAJE_ATENCION,
    });
    expect(m1.dobles.atenciones.serviciosDeAtencion).toEqual([]);
    expect(m1.dobles.outbox.filas).toEqual([]);
    // Descartarlo libera la cita.
    const mascotaId = (await mascotaNueva(await tutorNuevo())).mascotaId;
    await abrir(dra(), { mascotaId, tipo: 'CONSULTA', citaId: CITA }).expect(201);
  });

  it('Listar mis borradores: el veterinario con dos borradores y un colega con otro ve solo los suyos', async () => {
    const tutorId = await tutorNuevo();
    const luna = await mascotaNueva(tutorId);
    const rocky = await mascotaNueva(tutorId, { nombre: 'Rocky' });
    const primero = await atencionNueva({ motivo: 'Primero' }, luna);
    m1.dobles.reloj.avanzarMinutos(10);
    const segundo = await atencionNueva({ motivo: 'Segundo', tipo: 'CONTROL' }, rocky);
    await abrir(colega(), { mascotaId: luna.mascotaId, tipo: 'CONSULTA' }).expect(201);
    // Una finalizada no es un borrador.
    const hecha = await atencionNueva({}, await mascotaNueva(tutorId, { nombre: 'Nube' }));
    agregarServicio(hecha.atencionId, await servicioNuevo());
    await finalizar(dra(), hecha.atencionId, { version: hecha.version }).expect(200);

    const lista = (await misBorradores(dra()).expect(200)).body.items;
    expect(lista.map((b: { atencionId: string }) => b.atencionId)).toEqual([
      segundo.atencionId,
      primero.atencionId,
    ]);
    expect(lista[0]).toMatchObject({
      tipo: 'CONTROL',
      mascota: { mascotaId: rocky.mascotaId, nombre: 'Rocky' },
      motivo: 'Segundo',
      iniciadaEn: '2026-12-01T23:05:00-05:00',
    });
    const delColega = (await misBorradores(colega()).expect(200)).body.items;
    expect(delColega).toHaveLength(1);
  });

  it('exige `estado=BORRADOR` en «Mis borradores»', async () => {
    for (const consulta of ['', '?estado=FINALIZADA', '?estado=BORRADOR&otro=1']) {
      const res = await misBorradores(dra(), consulta).expect(400);
      expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    }
  });
});

describe('Historia 3: urgencias y evolución de hospitalizados', () => {
  it('Urgencia: la atención de una cita inmediata lleva la cita y el aviso trae el tipo URGENCIA y la hora de inicio para el recargo', async () => {
    const servicio = await servicioNuevo();
    const { atencionId, version } = await atencionNueva({ tipo: 'URGENCIA', citaId: CITA });
    agregarServicio(atencionId, servicio);
    m1.dobles.reloj.avanzarMinutos(45);
    await finalizar(dra(), atencionId, { version }).expect(200);
    expect(avisos()[0].sobre.datos).toMatchObject({
      tipo: 'URGENCIA',
      citaId: CITA,
      iniciadaEn: '2026-12-01T22:55:00-05:00',
    });
  });

  it('Evolución: con la hospitalización se acepta y el aviso la informa (M3 la agrupa)', async () => {
    const { atencionId, version } = await atencionNueva({
      tipo: 'EVOLUCION',
      hospitalizacionId: HOSPITALIZACION,
    });
    expect((await ver(dra(), atencionId).expect(200)).body).toMatchObject({
      tipo: 'EVOLUCION',
      hospitalizacionId: HOSPITALIZACION,
      citaId: null,
    });
    agregarServicio(atencionId, await servicioNuevo());
    await finalizar(dra(), atencionId, { version }).expect(200);
    expect(avisos()[0].sobre.datos).toMatchObject({
      tipo: 'EVOLUCION',
      hospitalizacionId: HOSPITALIZACION,
      citaId: null,
    });
  });

  it('Evolución sin hospitalización: se rechaza con el aviso de la spec y no se crea nada', async () => {
    const luna = await mascotaNueva(await tutorNuevo());
    const res = await abrir(dra(), { mascotaId: luna.mascotaId, tipo: 'EVOLUCION' }).expect(400);
    expect(res.body).toMatchObject({
      codigoError: 'TIPO_ATENCION_INVALIDO',
      mensaje: MENSAJE_TIPO,
    });
    expect(m1.dobles.atenciones.atenciones.size).toBe(0);
  });

  it('las demás atenciones no pueden indicar la hospitalización', async () => {
    const luna = await mascotaNueva(await tutorNuevo());
    for (const tipo of ['CONSULTA', 'CONTROL', 'VACUNACION', 'URGENCIA']) {
      const res = await abrir(dra(), {
        mascotaId: luna.mascotaId,
        tipo,
        hospitalizacionId: HOSPITALIZACION,
      }).expect(400);
      expect(res.body.codigoError).toBe('TIPO_ATENCION_INVALIDO');
    }
  });

  it('Mascota fallecida: no se puede iniciar una atención nueva', async () => {
    const tutorId = await tutorNuevo();
    const luna = await mascotaNueva(tutorId);
    await como(
      recepcion(),
      request(m1.url).post(`/api/mascotas/${luna.mascotaId}/fallecimiento`),
      null,
    )
      .send({ fecha: '2026-11-30', version: luna.version })
      .expect(200);
    const res = await abrir(dra(), { mascotaId: luna.mascotaId, tipo: 'CONSULTA' }).expect(409);
    expect(res.body).toMatchObject({
      codigoError: 'MASCOTA_FALLECIDA',
      mensaje: MENSAJE_FALLECIDA,
    });
    expect(m1.dobles.atenciones.atenciones.size).toBe(0);
  });

  it('T016 de M1-005: una atención en borrador (por ejemplo, una eutanasia) se finaliza aunque la mascota fallezca antes; lo que se bloquea es iniciar atenciones nuevas', async () => {
    const tutorId = await tutorNuevo();
    const luna = await mascotaNueva(tutorId, { pesoKg: '11.00' });
    const eutanasia = await atencionNueva({ tipo: 'URGENCIA' }, luna);
    agregarServicio(eutanasia.atencionId, await servicioNuevo({ nombre: 'Eutanasia' }));
    const guardado = await guardar(dra(), eutanasia.atencionId, {
      examenFisico: { pesoKg: '10.8' },
      version: eutanasia.version,
    }).expect(200);
    await como(
      recepcion(),
      request(m1.url).post(`/api/mascotas/${luna.mascotaId}/fallecimiento`),
      null,
    )
      .send({ fecha: '2026-12-01', version: luna.version })
      .expect(200);

    // Se finaliza sin problema y se publica el aviso; la ficha sigue «Fallecida» con su último peso.
    await finalizar(dra(), eutanasia.atencionId, { version: guardado.body.version }).expect(200);
    expect(avisos()).toHaveLength(1);
    expect(await fichaDe(tutorId, luna.mascotaId)).toMatchObject({
      estado: 'FALLECIDA',
      pesoKg: '10.80',
    });
    // Iniciar otra, no.
    await abrir(dra(), { mascotaId: luna.mascotaId, tipo: 'CONSULTA' }).expect(409);
  });
});

describe('Casos límite', () => {
  it('Una cita solo puede tener una atención (CITA_YA_TIENE_ATENCION), también si son dos aperturas a la vez', async () => {
    const luna = await mascotaNueva(await tutorNuevo());
    await abrir(dra(), { mascotaId: luna.mascotaId, tipo: 'CONSULTA', citaId: CITA }).expect(201);
    const res = await abrir(colega(), {
      mascotaId: luna.mascotaId,
      tipo: 'CONSULTA',
      citaId: CITA,
    }).expect(409);
    expect(res.body).toMatchObject({
      codigoError: 'CITA_YA_TIENE_ATENCION',
      mensaje: MENSAJE_CITA,
    });
    expect(m1.dobles.atenciones.atenciones.size).toBe(1);

    const otraCita = 'e5f6a7b8-c9da-4ebf-8031-4c5d6e7f8091';
    const [a, b] = await Promise.all([
      abrir(dra(), { mascotaId: luna.mascotaId, tipo: 'CONSULTA', citaId: otraCita }),
      abrir(colega(), { mascotaId: luna.mascotaId, tipo: 'CONSULTA', citaId: otraCita }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });

  it('Los borradores no vencen: un año después siguen en «Mis borradores» y se pueden finalizar', async () => {
    const { atencionId, version } = await atencionNueva({ motivo: 'Olvidada' });
    m1.dobles.reloj.fijar(new Date('2027-12-02T03:55:00Z'));
    const lista = (await misBorradores(dra()).expect(200)).body.items;
    expect(lista).toHaveLength(1);
    agregarServicio(atencionId, await servicioNuevo());
    await finalizar(dra(), atencionId, { version }).expect(200);
    expect(avisos()[0].sobre.datos).toMatchObject({
      iniciadaEn: '2026-12-01T22:55:00-05:00',
      finalizadaEn: '2027-12-01T22:55:00-05:00',
    });
  });

  it('El examen físico valida rangos: temperatura 30 a 45, FC 20 a 300, FR 5 a 150, condición corporal 1 a 9, peso 0,01 a 999,99; todos los problemas juntos', async () => {
    const { atencionId, version } = await atencionNueva();
    const fuera = {
      pesoKg: '0',
      temperaturaC: '45.1',
      frecuenciaCardiaca: 19,
      frecuenciaRespiratoria: 151,
      condicionCorporal: 10,
    };
    const res = await guardar(dra(), atencionId, { examenFisico: fuera, version }).expect(400);
    expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(res.body.detalles.map((d: { campo: string }) => d.campo).sort()).toEqual([
      'examenFisico.condicionCorporal',
      'examenFisico.frecuenciaCardiaca',
      'examenFisico.frecuenciaRespiratoria',
      'examenFisico.pesoKg',
      'examenFisico.temperaturaC',
    ]);
    for (const malo of [
      { temperaturaC: '29.9' },
      { frecuenciaCardiaca: 301 },
      { frecuenciaRespiratoria: 4 },
      { condicionCorporal: 0 },
      { pesoKg: '1000' },
      { pesoKg: 12.4 },
      { frecuenciaCardiaca: '110' },
      { desconocido: 1 },
    ]) {
      await guardar(dra(), atencionId, { examenFisico: malo, version }).expect(400);
    }
    // Los extremos valen.
    await guardar(dra(), atencionId, {
      examenFisico: {
        pesoKg: '999.99',
        temperaturaC: '30',
        frecuenciaCardiaca: 300,
        frecuenciaRespiratoria: 5,
        condicionCorporal: 9,
      },
      version,
    }).expect(200);
    await guardar(dra(), atencionId, {
      examenFisico: {
        pesoKg: '0.01',
        temperaturaC: '45',
        frecuenciaCardiaca: 20,
        frecuenciaRespiratoria: 150,
        condicionCorporal: 1,
      },
      version: version + 1,
    }).expect(200);
    // Un rechazo no guarda nada.
    expect((await ver(dra(), atencionId).expect(200)).body.version).toBe(version + 2);
  });

  it('los textos clínicos admiten hasta 5000 caracteres', async () => {
    const { atencionId, version } = await atencionNueva();
    await guardar(dra(), atencionId, { anamnesis: 'a'.repeat(5001), version }).expect(400);
    await guardar(dra(), atencionId, { anamnesis: 'a'.repeat(5000), version }).expect(200);
  });

  it('M1 no valida la cita ni la hospitalización contra M2: una cita que M1 no conoce se acepta y se informa en el aviso', async () => {
    const { atencionId, version } = await atencionNueva({ citaId: ID_INEXISTENTE });
    agregarServicio(atencionId, await servicioNuevo());
    await finalizar(dra(), atencionId, { version }).expect(200);
    expect(avisos()[0].sobre.datos).toMatchObject({ citaId: ID_INEXISTENTE });
  });

  it('Una atención sin cita (un control que el veterinario hace directamente) es válida y el aviso lleva citaId nulo', async () => {
    const { atencionId, version } = await atencionNueva({ tipo: 'CONTROL' });
    agregarServicio(atencionId, await servicioNuevo());
    await finalizar(dra(), atencionId, { version }).expect(200);
    expect(avisos()[0].sobre.datos).toMatchObject({ tipo: 'CONTROL', citaId: null });
  });

  it('Las extensiones agregan sus reglas con sus propios errores y la atención base solo los propaga (sin cambiar nada)', async () => {
    class RecetaSinItems extends ErrorDominio {
      constructor() {
        super('RECETA_SIN_ITEMS', 409, 'La receta necesita al menos un medicamento.');
      }
    }
    m1.dobles.extensiones.registrarRegla({
      verificar: async () => {
        throw new RecetaSinItems();
      },
    });
    const { atencionId, version } = await atencionNueva();
    agregarServicio(atencionId, await servicioNuevo());
    const res = await finalizar(dra(), atencionId, { version }).expect(409);
    expect(res.body).toMatchObject({
      codigoError: 'RECETA_SIN_ITEMS',
      mensaje: 'La receta necesita al menos un medicamento.',
    });
    expect((await ver(dra(), atencionId).expect(200)).body).toMatchObject({
      estado: 'BORRADOR',
      servicios: [expect.objectContaining({ precioBase: null })],
    });
    expect(avisos()).toEqual([]);
  });

  it('Un efecto de una extensión corre dentro de la misma transacción: si falla, se revierte todo, y si pasa, ve la atención finalizada y los precios congelados', async () => {
    const vistos: Array<{ estado: string; precio: string | null }> = [];
    let falla = true;
    m1.dobles.extensiones.registrarEfecto({
      aplicar: async (contexto) => {
        vistos.push({ estado: contexto.atencion.estado, precio: contexto.servicios[0].precioBase });
        if (falla) throw new Error('el efecto falló');
      },
    });
    const { atencionId, version } = await atencionNueva();
    agregarServicio(atencionId, await servicioNuevo({ precioBase: '60000' }));

    expect((await finalizar(dra(), atencionId, { version })).status).not.toBe(200);
    expect((await ver(dra(), atencionId).expect(200)).body).toMatchObject({
      estado: 'BORRADOR',
      servicios: [expect.objectContaining({ precioBase: null })],
    });
    expect(avisos()).toEqual([]);

    falla = false;
    await finalizar(dra(), atencionId, { version }).expect(200);
    expect(vistos).toEqual([
      { estado: 'FINALIZADA', precio: '60000.00' },
      { estado: 'FINALIZADA', precio: '60000.00' },
    ]);
    expect(avisos()).toHaveLength(1);
  });

  it('sin extensiones registradas (adaptador neutro) la finalización solo aplica lo propio de M1-009', async () => {
    expect(m1.dobles.extensiones.reglas()).toEqual([]);
    expect(m1.dobles.extensiones.efectos()).toEqual([]);
    const { atencionId, version } = await atencionNueva();
    agregarServicio(atencionId, await servicioNuevo());
    await finalizar(dra(), atencionId, { version }).expect(200);
  });

  it('NFR-003: cada línea lleva su identificador propio y estable en el aviso (dos servicios iguales son dos líneas)', async () => {
    const servicio = await servicioNuevo();
    const { atencionId, version } = await atencionNueva();
    const l1 = agregarServicio(atencionId, servicio);
    const l2 = agregarServicio(atencionId, servicio);
    await finalizar(dra(), atencionId, { version }).expect(200);
    const ids = (
      avisos()[0].sobre.datos as { servicios: Array<{ lineaId: string }> }
    ).servicios.map((s) => s.lineaId);
    expect(ids).toEqual([l1, l2]);
    expect(new Set(ids).size).toBe(2);
  });
});

describe('Validación, permisos y aislamiento', () => {
  it('abrir: los datos mal formados se rechazan juntos con DATOS_INVALIDOS y no crean nada', async () => {
    const luna = await mascotaNueva(await tutorNuevo());
    for (const cuerpo of [
      {},
      { mascotaId: luna.mascotaId },
      { tipo: 'CONSULTA' },
      { mascotaId: 'no-es-uuid', tipo: 'CONSULTA' },
      { mascotaId: luna.mascotaId, tipo: 'CIRUGIA' },
      { mascotaId: luna.mascotaId, tipo: 'CONSULTA', citaId: 'no-es-uuid' },
      { mascotaId: luna.mascotaId, tipo: 'CONSULTA', motivo: 'm'.repeat(5001) },
      { mascotaId: luna.mascotaId, tipo: 'CONSULTA', veterinarioId: USUARIO_1 },
      { mascotaId: luna.mascotaId, tipo: 'CONSULTA', estado: 'FINALIZADA' },
    ]) {
      const res = await abrir(dra(), cuerpo).expect(400);
      expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    }
    expect(m1.dobles.atenciones.atenciones.size).toBe(0);
  });

  it('abrir: la mascota debe existir en la clínica (404) y exige la sede activa', async () => {
    const res = await abrir(dra(), { mascotaId: ID_INEXISTENTE, tipo: 'CONSULTA' }).expect(404);
    expect(res.body).toMatchObject({
      codigoError: 'MASCOTA_NO_ENCONTRADA',
      mensaje: MENSAJE_MASCOTA,
    });
    const luna = await mascotaNueva(await tutorNuevo());
    const sinSede = await abrir(
      dra(),
      { mascotaId: luna.mascotaId, tipo: 'CONSULTA' },
      null,
    ).expect(403);
    expect(sinSede.body.codigoError).toBe('SEDE_NO_PERMITIDA');
    const otraSede = await abrir(
      dra(),
      { mascotaId: luna.mascotaId, tipo: 'CONSULTA' },
      SEDE_2,
    ).expect(403);
    expect(otraSede.body.codigoError).toBe('SEDE_NO_PERMITIDA');
  });

  it('solo el veterinario crea, edita, finaliza, descarta y lista; la administración solo consulta el detalle', async () => {
    const { atencionId, version } = await atencionNueva();
    for (const token of [recepcion(), admin(), tokenDe(['CAJERO']), tokenDe(['AUX_FARMACIA'])]) {
      await abrir(token, { mascotaId: ID_INEXISTENTE, tipo: 'CONSULTA' }).expect(403);
      await guardar(token, atencionId, { version }).expect(403);
      await finalizar(token, atencionId, { version }).expect(403);
      await descartar(token, atencionId).expect(403);
      await misBorradores(token).expect(403);
    }
    await ver(admin(), atencionId).expect(200);
    await ver(recepcion(), atencionId).expect(403);
    await ver(tokenDe(['CAJERO']), atencionId).expect(403);
    await request(m1.url).get(`/api/atenciones/${atencionId}`).expect(401);
  });

  it('una atención de otra clínica no existe para quien pregunta, ni se ve en sus borradores', async () => {
    const { atencionId, version } = await atencionNueva();
    const otra = (extra = {}) => tokenDe(['VETERINARIO'], CLINICA_B, extra);
    await ver(otra(), atencionId).expect(404);
    await guardar(otra({ sub: USUARIO_1 }), atencionId, { motivo: 'x', version }).expect(404);
    await finalizar(otra({ sub: USUARIO_1 }), atencionId, { version }).expect(404);
    await descartar(otra({ sub: USUARIO_1 }), atencionId).expect(404);
    expect((await misBorradores(otra({ sub: USUARIO_1 })).expect(200)).body.items).toEqual([]);
    // Ni se abre una atención sobre una mascota de otra clínica.
    const mascotaB = await mascotaNueva(await tutorNuevo(CLINICA_B), {}, CLINICA_B);
    await abrir(dra(), { mascotaId: mascotaB.mascotaId, tipo: 'CONSULTA' }).expect(404);
    expect(m1.dobles.atenciones.atenciones.size).toBe(1);
  });

  it('un id mal formado es 404 de la atención (como en M1-001 a M1-008)', async () => {
    await ver(dra(), 'no-es-uuid').expect(404);
    await ver(dra(), ID_INEXISTENTE).expect(404);
    await guardar(dra(), ID_INEXISTENTE, { version: 1 }).expect(404);
    await finalizar(dra(), ID_INEXISTENTE, { version: 1 }).expect(404);
    await descartar(dra(), ID_INEXISTENTE).expect(404);
  });

  it('la clínica, la sede y el veterinario salen del token: no se aceptan en el cuerpo de guardar ni de finalizar', async () => {
    const { atencionId, version } = await atencionNueva();
    await guardar(dra(), atencionId, { version, veterinarioId: OTRO_VETERINARIO }).expect(400);
    await guardar(dra(), atencionId, { version, estado: 'FINALIZADA' }).expect(400);
    await finalizar(dra(), atencionId, { version, clinicaId: CLINICA_B }).expect(400);
    await finalizar(dra(), atencionId, {}).expect(400);
  });
});

describe('OpenAPI y contrato', () => {
  it('T041: /docs-json documenta los 6 endpoints con sus roles, cabeceras y errores, y el evento', async () => {
    const doc = (await request(m1.url).get('/docs-json').expect(200)).body;
    const base = doc.paths['/api/atenciones'];
    const una = doc.paths['/api/atenciones/{atencionId}'];
    const fin = doc.paths['/api/atenciones/{atencionId}/finalizar'];
    expect(Object.keys(base).sort()).toEqual(['get', 'post']);
    expect(Object.keys(una).sort()).toEqual(['delete', 'get', 'put']);
    expect(Object.keys(fin)).toEqual(['post']);
    expect(base.post.description).toContain('VETERINARIO');
    expect(base.post.parameters.map((p: { name: string }) => p.name)).toContain('X-Sede-Id');
    expect(base.post.responses['400'].description).toContain('TIPO_ATENCION_INVALIDO');
    expect(base.post.responses['409'].description).toContain('MASCOTA_FALLECIDA');
    expect(base.post.responses['409'].description).toContain('CITA_YA_TIENE_ATENCION');
    expect(una.get.description).toContain('ADMIN_CLINICA');
    expect(una.put.responses['403'].description).toContain('NO_ES_AUTOR');
    expect(una.put.responses['409'].description).toContain('ATENCION_NO_EDITABLE');
    expect(una.delete.responses['204']).toBeDefined();
    expect(fin.post.description).toContain('ATENCION_FINALIZADA');
    expect(fin.post.description).toContain('pacientes.atencion.finalizada');
    expect(fin.post.responses['409'].description).toContain('ATENCION_SIN_SERVICIOS');
    expect(fin.post.responses['409'].description).toContain('VERSION_EN_CONFLICTO');
    expect(doc.components.schemas.GuardarBorradorDto.required).toEqual(['version']);
    expect(doc.components.schemas.IniciarAtencionDto.required).toEqual(
      expect.arrayContaining(['mascotaId', 'tipo']),
    );
  });
});
