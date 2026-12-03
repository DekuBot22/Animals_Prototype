// Feature M1-012
/* eslint-disable @typescript-eslint/no-explicit-any -- las respuestas JSON de la API son dinámicas */
// Firmar consentimiento informado, de punta a punta: la app de M1 con el módulo REAL del contexto
// `clinica` (los 2 endpoints del consentimiento y la regla y el complemento que M1-012 registra al
// arrancar en el registro de M1-009) y los contextos `registro` y `catalogos` reales, con el acceso a
// datos, el outbox y la transacción en memoria y un reloj fijo (22:55 del 1 de dic de 2026 en
// Bogotá). Todo va por la API (servicios, mascotas, atenciones, consentimientos). Cada escenario de la
// spec lleva su nombre. El cuerpo de la prueba «Firma inválida» envía de verdad 500 KB de PNG.
import request from 'supertest';
import { RegistroDeExtensionesDeConsentimiento } from '../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-consentimiento';
import { RegistroDeExtensionesDeServiciosEInsumos } from '../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-servicios-e-insumos';
import { crearAppAtencion, type AppAtencion } from '../support/app-atencion';
import {
  bytesPngMinimo,
  firmaDe500KbBase64,
  firmaJpegBase64,
  firmaPngBase64,
  firmaPngDeTamanoBase64,
  firmaPngTruncadaBase64,
} from '../support/firma-ejemplo';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1 } from '../support/tokens';

const CLINICA_B = '55555555-5555-4555-8555-555555555555';
const OTRO_VETERINARIO = '99999999-9999-4999-8999-999999999999';
const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MENSAJE_REQUERIDO = 'Un servicio de la atención requiere consentimiento firmado.';
const MENSAJE_FIRMA = 'La firma debe ser un PNG de hasta 200 KB.';
const MENSAJE_NO_EDITABLE = 'La atención ya está finalizada; use una adenda.';
const MENSAJE_NO_ES_AUTOR =
  'Solo el veterinario que inició la atención puede editarla o finalizarla.';
const MENSAJE_NO_EXISTE = 'El consentimiento no existe.';
const MENSAJE_LINEA = 'La línea no existe en la atención.';
const TEXTO_CIRUGIA =
  'Autorizo la cirugía de mi mascota y declaro que se me explicaron los riesgos del procedimiento.';

let m1: AppAtencion;
let canino: string;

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

const abrir = (token: string, cuerpo: object) =>
  como(token, request(m1.url).post('/api/atenciones'), SEDE_1).send(cuerpo);
const ver = (token: string, id: string) =>
  como(token, request(m1.url).get(`/api/atenciones/${id}`));
const finalizar = (token: string, id: string, version: number) =>
  como(token, request(m1.url).post(`/api/atenciones/${id}/finalizar`)).send({ version });
const descartar = (token: string, id: string) =>
  como(token, request(m1.url).delete(`/api/atenciones/${id}`));
const firmar = (token: string, id: string, cuerpo: object) =>
  como(token, request(m1.url).post(`/api/atenciones/${id}/consentimientos`)).send(cuerpo);
const imprimir = (token: string, id: string) =>
  como(token, request(m1.url).get(`/api/consentimientos/${id}`));

const tutorFirma = (cambios: object = {}) => ({
  tipo: 'TUTOR',
  nombre: 'Ana Pérez',
  tipoDocumento: 'CC',
  numeroDocumento: '1082345678',
  ...cambios,
});
const consentimiento = (cambios: object = {}) => ({
  tipo: 'CIRUGIA',
  texto: TEXTO_CIRUGIA,
  firmante: tutorFirma(),
  firmaPng: firmaPngBase64(),
  ...cambios,
});

let documento = 6_000_000_000;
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
async function servicioNuevo(cambios: object = {}) {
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
  return res.body as { servicioId: string };
}
const cirugia = () =>
  servicioNuevo({ nombre: 'Esterilización', categoria: 'CIRUGIA', precioBase: '250000' });

async function atencionNueva(tipo = 'CONSULTA') {
  const tutorId = await tutorNuevo();
  const mascotaId = await mascotaNueva(tutorId);
  const { body } = await abrir(dra(), { mascotaId, tipo }).expect(201);
  return { atencionId: body.atencionId as string, mascotaId, tutorId };
}
async function agregar(atencionId: string, servicio: { servicioId: string }) {
  const r = await como(dra(), request(m1.url).post(`/api/atenciones/${atencionId}/servicios`))
    .send({ servicioId: servicio.servicioId, cantidad: 1 })
    .expect(201);
  return r.body.lineaId as string;
}
/** Una atención de la doctora con una cirugía (que requiere consentimiento). */
async function atencionConCirugia(tipo = 'CONSULTA') {
  const base = await atencionNueva(tipo);
  const lineaId = await agregar(base.atencionId, await cirugia());
  return { ...base, lineaId };
}
const version = async (atencionId: string) =>
  (await ver(dra(), atencionId).expect(200)).body.version as number;
const avisos = () => m1.dobles.outbox.filas;
const guardados = () => m1.dobles.consentimientos.consentimientos;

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
  // `reiniciar` vacía el registro de extensiones: M1-010 y M1-012 vuelven a enchufarse como al arrancar.
  m1.app.get(RegistroDeExtensionesDeServiciosEInsumos).registrar();
  m1.app.get(RegistroDeExtensionesDeConsentimiento).registrar();
});

describe('Enchufe con la finalización de M1-009', () => {
  it('al arrancar, M1-012 registra su regla y su complemento del detalle (ningún efecto); registrar dos veces deja una de cada una', () => {
    const registro = m1.app.get(RegistroDeExtensionesDeConsentimiento);
    registro.registrar();
    registro.registrar();
    expect(m1.dobles.extensiones.reglas()).toHaveLength(1);
    // El único efecto es el de vacunas de M1-010: firmar no publica avisos.
    expect(m1.dobles.extensiones.efectos()).toHaveLength(1);
    expect(m1.dobles.extensiones.complementosDeDetalle().map((c) => c.campo)).toEqual([
      'consentimientos',
    ]);
  });
});

describe('Historia 1: el tutor firma el consentimiento', () => {
  it('Bloqueo sin firma: una atención con una cirugía no se finaliza y avisa «Un servicio de la atención requiere consentimiento firmado»', async () => {
    const { atencionId } = await atencionConCirugia();
    const escrituras = m1.dobles.atenciones.escrituras;

    const res = await finalizar(dra(), atencionId, await version(atencionId)).expect(409);

    expect(res.body.codigoError).toBe('CONSENTIMIENTO_REQUERIDO');
    expect(res.body.mensaje).toBe(MENSAJE_REQUERIDO);
    // Nada cambió: sigue en borrador, sin precio congelado, sin aviso y sin escrituras.
    const detalle = (await ver(dra(), atencionId).expect(200)).body;
    expect(detalle.estado).toBe('BORRADOR');
    expect(detalle.servicios[0].precioBase).toBeNull();
    expect(m1.dobles.atenciones.escrituras).toBe(escrituras);
    expect(avisos()).toEqual([]);
  });

  it('Firma: el tutor firma el texto de cirugía; se guarda el texto aceptado, la firma, el firmante y la hora, y ya se puede finalizar', async () => {
    const { atencionId, lineaId } = await atencionConCirugia();

    const res = await firmar(
      dra(),
      atencionId,
      consentimiento({ servicioLineaId: lineaId }),
    ).expect(201);

    expect(res.body).toEqual({
      consentimientoId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      // 22:55 en Bogotá: el reloj de la prueba, con el offset de la clínica.
      firmadoEn: '2026-12-01T22:55:00-05:00',
    });
    expect(guardados()).toHaveLength(1);
    const [guardado] = guardados();
    expect(guardado).toMatchObject({
      id: res.body.consentimientoId,
      clinicaId: CLINICA_A,
      atencionId,
      servicioLineaId: lineaId,
      tipo: 'CIRUGIA',
      texto: TEXTO_CIRUGIA,
      firmadoEn: new Date('2026-12-02T03:55:00Z'),
    });
    expect(guardado.firmante).toEqual({
      tipo: 'TUTOR',
      nombre: 'Ana Pérez',
      tipoDocumento: 'CC',
      numeroDocumento: '1082345678',
      relacionConTutor: null,
    });
    expect(Buffer.from(guardado.firmaPng).equals(bytesPngMinimo())).toBe(true);
    // Quién la registró sale del token.
    expect(guardado.registradoPor).toBe(claimsBase({}).sub);

    // El detalle de la atención la muestra (sin la imagen) y ahora sí se finaliza.
    const detalle = (await ver(dra(), atencionId).expect(200)).body;
    expect(detalle.consentimientos).toEqual([
      {
        consentimientoId: res.body.consentimientoId,
        tipo: 'CIRUGIA',
        servicioLineaId: lineaId,
        firmante: {
          tipo: 'TUTOR',
          nombre: 'Ana Pérez',
          tipoDocumento: 'CC',
          numeroDocumento: '1082345678',
          relacionConTutor: null,
        },
        firmadoEn: '2026-12-01T22:55:00-05:00',
      },
    ]);
    await finalizar(dra(), atencionId, detalle.version).expect(200);
    expect((await ver(dra(), atencionId).expect(200)).body.estado).toBe('FINALIZADA');
    // Firmar no publica avisos: solo sale el de la atención finalizada.
    expect(avisos().map((f) => f.tipoEvento)).toEqual(['ATENCION_FINALIZADA']);
  });

  it('Firma inválida: una imagen de 500 KB se rechaza con el aviso «La firma debe ser un PNG de hasta 200 KB» y no se guarda nada', async () => {
    const { atencionId } = await atencionConCirugia();

    const res = await firmar(
      dra(),
      atencionId,
      consentimiento({ firmaPng: firmaDe500KbBase64() }),
    ).expect(400);

    expect(res.body.codigoError).toBe('FIRMA_INVALIDA');
    expect(res.body.mensaje).toBe(MENSAJE_FIRMA);
    expect(guardados()).toEqual([]);
    expect(m1.dobles.consentimientos.escrituras).toBe(0);
    // Y la atención sigue sin poder finalizarse.
    await finalizar(dra(), atencionId, 1).expect(409);
  });

  it('Firma inválida: el límite es 200 KB de imagen (204800 bytes valen, uno más no) y solo vale un PNG de verdad', async () => {
    const { atencionId } = await atencionConCirugia();
    const invalida = async (firmaPng: unknown) => {
      const res = await firmar(dra(), atencionId, consentimiento({ firmaPng })).expect(400);
      expect(res.body).toMatchObject({ codigoError: 'FIRMA_INVALIDA', mensaje: MENSAJE_FIRMA });
    };

    await firmar(
      dra(),
      atencionId,
      consentimiento({ firmaPng: firmaPngDeTamanoBase64(200 * 1024) }),
    ).expect(201);
    await invalida(firmaPngDeTamanoBase64(200 * 1024 + 1));
    await invalida(firmaJpegBase64());
    await invalida(firmaPngTruncadaBase64());
    await invalida('esto no es base64!');
    await invalida(`data:image/png;base64,${firmaPngBase64()}`);
    await invalida('');
    await invalida(12345);
    await invalida(undefined);
    await invalida(null);
    expect(guardados()).toHaveLength(1);
  });
});

describe('Casos límite', () => {
  it('Un consentimiento firmado no se edita ni se borra: no hay ruta para hacerlo y, finalizada la atención, no se agregan más', async () => {
    const { atencionId } = await atencionConCirugia();
    const { body } = await firmar(dra(), atencionId, consentimiento()).expect(201);
    const antes = JSON.stringify((await imprimir(dra(), body.consentimientoId).expect(200)).body);

    for (const metodo of ['put', 'patch', 'delete'] as const) {
      const r = await como(
        dra(),
        request(m1.url)[metodo](`/api/consentimientos/${body.consentimientoId}`),
      ).send({ texto: 'otro' });
      expect(r.status).toBe(404);
      expect(r.body.codigoError).toBe('RUTA_NO_ENCONTRADA');
    }
    for (const metodo of ['put', 'patch', 'delete'] as const) {
      const r = await como(
        dra(),
        request(m1.url)[metodo](
          `/api/atenciones/${atencionId}/consentimientos/${body.consentimientoId}`,
        ),
      ).send({ texto: 'otro' });
      expect(r.status).toBe(404);
    }
    expect(JSON.stringify((await imprimir(dra(), body.consentimientoId).expect(200)).body)).toBe(
      antes,
    );

    await finalizar(dra(), atencionId, await version(atencionId)).expect(200);
    const tarde = await firmar(dra(), atencionId, consentimiento()).expect(409);
    expect(tarde.body.codigoError).toBe('ATENCION_NO_EDITABLE');
    expect(tarde.body.mensaje).toBe(MENSAJE_NO_EDITABLE);
    expect(guardados()).toHaveLength(1);
  });

  it('Si hubo un error se registra otro: la atención guarda los dos, en el orden en que se firmaron, y no se pierde el primero', async () => {
    const { atencionId } = await atencionConCirugia();
    const primero = await firmar(
      dra(),
      atencionId,
      consentimiento({ firmante: tutorFirma({ nombre: 'Ana Pere' }) }),
    ).expect(201);
    m1.dobles.reloj.fijar(new Date('2026-12-02T04:10:00Z'));
    const segundo = await firmar(dra(), atencionId, consentimiento()).expect(201);

    const lista = (await ver(dra(), atencionId).expect(200)).body.consentimientos;
    expect(lista.map((c: any) => c.consentimientoId)).toEqual([
      primero.body.consentimientoId,
      segundo.body.consentimientoId,
    ]);
    expect(lista.map((c: any) => c.firmante.nombre)).toEqual(['Ana Pere', 'Ana Pérez']);
    expect(lista.map((c: any) => c.firmadoEn)).toEqual([
      '2026-12-01T22:55:00-05:00',
      '2026-12-01T23:10:00-05:00',
    ]);
  });

  it('Firmante: firma el tutor o la persona que él autoriza; se guardan su nombre y su documento, el tipo de firmante y, si es autorizada, su relación escrita libremente', async () => {
    const { atencionId } = await atencionConCirugia();

    const autorizado = await firmar(
      dra(),
      atencionId,
      consentimiento({
        firmante: tutorFirma({
          tipo: 'AUTORIZADO',
          nombre: 'Luis Pérez',
          numeroDocumento: '79123456',
          relacionConTutor: '  Hermano del tutor, lo autorizó por teléfono ',
        }),
      }),
    ).expect(201);
    const sinRelacion = await firmar(
      dra(),
      atencionId,
      consentimiento({
        firmante: tutorFirma({
          tipo: 'AUTORIZADO',
          nombre: 'Marta Ríos',
          numeroDocumento: '52123456',
        }),
      }),
    ).expect(201);

    const impreso = (await imprimir(dra(), autorizado.body.consentimientoId).expect(200)).body;
    expect(impreso.firmante).toEqual({
      tipo: 'AUTORIZADO',
      nombre: 'Luis Pérez',
      tipoDocumento: 'CC',
      numeroDocumento: '79123456',
      relacionConTutor: 'Hermano del tutor, lo autorizó por teléfono',
    });
    // La relación es opcional.
    const otro = (await imprimir(dra(), sinRelacion.body.consentimientoId).expect(200)).body;
    expect(otro.firmante).toMatchObject({ tipo: 'AUTORIZADO', relacionConTutor: null });
  });

  it('Firmante: datos inválidos llegan todos juntos; el documento se valida según su tipo; una relación solo aplica a una persona autorizada', async () => {
    const { atencionId } = await atencionConCirugia();

    const faltantes = await firmar(dra(), atencionId, {
      tipo: 'OTRA_COSA',
      texto: '   ',
      firmante: { tipo: 'VECINO', nombre: ' ', tipoDocumento: 'XX' },
      servicioLineaId: 'no-es-uuid',
    }).expect(400);
    expect(faltantes.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(faltantes.body.detalles.map((d: any) => d.campo).sort()).toEqual(
      [
        'firmante.nombre',
        'firmante.numeroDocumento',
        'firmante.tipo',
        'firmante.tipoDocumento',
        'servicioLineaId',
        'texto',
        'tipo',
      ].sort(),
    );

    const sinFirmante = await firmar(dra(), atencionId, {
      ...consentimiento(),
      firmante: undefined,
    }).expect(400);
    expect(sinFirmante.body.detalles).toEqual([
      { campo: 'firmante', problema: expect.any(String) },
    ]);

    const documento = await firmar(
      dra(),
      atencionId,
      consentimiento({ firmante: tutorFirma({ numeroDocumento: '12' }) }),
    ).expect(400);
    expect(documento.body.codigoError).toBe('DOCUMENTO_INVALIDO');

    const relacionDelTutor = await firmar(
      dra(),
      atencionId,
      consentimiento({ firmante: tutorFirma({ relacionConTutor: 'Dueño' }) }),
    ).expect(400);
    expect(relacionDelTutor.body.detalles).toEqual([
      { campo: 'firmante.relacionConTutor', problema: expect.any(String) },
    ]);

    const demasiado = await firmar(
      dra(),
      atencionId,
      consentimiento({
        firmante: tutorFirma({ tipo: 'AUTORIZADO', relacionConTutor: 'x'.repeat(101) }),
      }),
    ).expect(400);
    expect(demasiado.body.detalles[0].campo).toBe('firmante.relacionConTutor');
    expect(guardados()).toEqual([]);
  });

  it('Texto: el de cada tipo es fijo pero el veterinario puede completarlo; queda copiado tal como se aceptó (sin recortar ni cambiar nada)', async () => {
    const { atencionId } = await atencionConCirugia();
    const texto = `${TEXTO_CIRUGIA}\n\n  Se completa: ayuno de 12 horas, alergia a la penicilina.  \n`;

    const res = await firmar(dra(), atencionId, consentimiento({ texto })).expect(201);

    expect(guardados()[0].texto).toBe(texto);
    expect((await imprimir(dra(), res.body.consentimientoId).expect(200)).body.texto).toBe(texto);
  });

  it('Tipos: cirugía, anestesia, eutanasia y otro se registran en la misma atención', async () => {
    const { atencionId } = await atencionConCirugia();
    for (const tipo of ['CIRUGIA', 'ANESTESIA', 'EUTANASIA', 'OTRO']) {
      await firmar(dra(), atencionId, consentimiento({ tipo })).expect(201);
    }
    expect(guardados().map((c) => c.tipo)).toEqual(['CIRUGIA', 'ANESTESIA', 'EUTANASIA', 'OTRO']);
  });
});

describe('La regla de finalización (FR-002, BR-001, SC-001)', () => {
  it('Se exige por servicio, no por tipo de atención: una consulta con una cirugía se bloquea y una urgencia sin servicios que lo requieran no', async () => {
    const conCirugia = await atencionConCirugia('CONSULTA');
    const bloqueo = await finalizar(dra(), conCirugia.atencionId, 1).expect(409);
    expect(bloqueo.body.codigoError).toBe('CONSENTIMIENTO_REQUERIDO');

    const urgencia = await atencionNueva('URGENCIA');
    await agregar(urgencia.atencionId, await servicioNuevo({ categoria: 'URGENCIA' }));
    await finalizar(dra(), urgencia.atencionId, 1).expect(200);

    // Un servicio que no es cirugía también puede exigirlo, y una cirugía puede no exigirlo: lo marca el catálogo.
    const marcado = await atencionNueva('CONTROL');
    await agregar(marcado.atencionId, await servicioNuevo({ requiereConsentimiento: true }));
    await finalizar(dra(), marcado.atencionId, 1).expect(409);
    const sinMarca = await atencionNueva('CONTROL');
    await agregar(
      sinMarca.atencionId,
      await servicioNuevo({ categoria: 'CIRUGIA', requiereConsentimiento: false }),
    );
    await finalizar(dra(), sinMarca.atencionId, 1).expect(200);
  });

  it('Basta uno: con un solo consentimiento se finalizan dos servicios que lo requieren; el orden no importa (firmado antes de agregar el servicio)', async () => {
    const { atencionId } = await atencionNueva();
    await firmar(dra(), atencionId, consentimiento({ tipo: 'ANESTESIA' })).expect(201);
    await agregar(atencionId, await cirugia());
    await agregar(atencionId, await cirugia());
    await finalizar(dra(), atencionId, await version(atencionId)).expect(200);
  });

  it('Quitar el servicio que lo requería deja de exigirlo', async () => {
    const { atencionId, lineaId } = await atencionConCirugia();
    await finalizar(dra(), atencionId, 1).expect(409);
    await agregar(atencionId, await servicioNuevo());
    await como(
      dra(),
      request(m1.url).delete(`/api/atenciones/${atencionId}/servicios/${lineaId}`),
    ).expect(204);
    await finalizar(dra(), atencionId, await version(atencionId)).expect(200);
  });

  it('SC-001: ninguna atención con un servicio que requiere consentimiento se finaliza sin él, aunque otra atención sí lo tenga', async () => {
    const firmada = await atencionConCirugia();
    await firmar(dra(), firmada.atencionId, consentimiento()).expect(201);

    const sinFirma = [];
    for (const tipo of ['CONSULTA', 'CONTROL', 'URGENCIA', 'VACUNACION', 'EVOLUCION']) {
      sinFirma.push(await atencionConCirugia(tipo === 'EVOLUCION' ? 'CONSULTA' : tipo));
    }
    for (const { atencionId } of sinFirma) {
      const res = await finalizar(dra(), atencionId, 1).expect(409);
      expect(res.body.codigoError).toBe('CONSENTIMIENTO_REQUERIDO');
      expect((await ver(dra(), atencionId).expect(200)).body.estado).toBe('BORRADOR');
    }
    // Ni dos intentos seguidos ni el de otro veterinario lo dejan pasar.
    await finalizar(dra(), sinFirma[0].atencionId, 1).expect(409);
    await finalizar(colega(), sinFirma[0].atencionId, 1).expect(403);
    expect(avisos()).toEqual([]);

    await finalizar(dra(), firmada.atencionId, 1).expect(200);
  });

  it('El bloqueo no cambia nada: la atención sigue en borrador y se puede firmar y finalizar después', async () => {
    const { atencionId } = await atencionConCirugia();
    const antes = JSON.stringify((await ver(dra(), atencionId).expect(200)).body);
    await finalizar(dra(), atencionId, 1).expect(409);
    expect(JSON.stringify((await ver(dra(), atencionId).expect(200)).body)).toBe(antes);

    await firmar(dra(), atencionId, consentimiento()).expect(201);
    await finalizar(dra(), atencionId, 1).expect(200);
  });
});

describe('Autoría, alcance y datos de la firma', () => {
  it('Autoría: solo el veterinario autor firma; otro rol no; otra clínica ve una atención que no existe', async () => {
    const { atencionId } = await atencionConCirugia();

    const ajeno = await firmar(colega(), atencionId, consentimiento()).expect(403);
    expect(ajeno.body).toMatchObject({ codigoError: 'NO_ES_AUTOR', mensaje: MENSAJE_NO_ES_AUTOR });
    await firmar(recepcion(), atencionId, consentimiento()).expect(403);
    await firmar(admin(), atencionId, consentimiento()).expect(403);
    const otraClinica = await firmar(
      tokenDe(['VETERINARIO'], CLINICA_B),
      atencionId,
      consentimiento(),
    ).expect(404);
    expect(otraClinica.body.codigoError).toBe('ATENCION_NO_ENCONTRADA');
    const noExiste = await firmar(dra(), ID_INEXISTENTE, consentimiento()).expect(404);
    expect(noExiste.body.codigoError).toBe('ATENCION_NO_ENCONTRADA');
    await firmar(dra(), 'no-es-uuid', consentimiento()).expect(404);
    await request(m1.url)
      .post(`/api/atenciones/${atencionId}/consentimientos`)
      .send(consentimiento())
      .expect(401);
    expect(guardados()).toEqual([]);
  });

  it('Orden de los errores: una atención finalizada responde «use una adenda» antes que los datos o la autoría', async () => {
    const { atencionId } = await atencionConCirugia();
    await firmar(dra(), atencionId, consentimiento()).expect(201);
    await finalizar(dra(), atencionId, 1).expect(200);

    for (const [token, cuerpo] of [
      [dra(), consentimiento({ tipo: 'MAL' })],
      [colega(), consentimiento()],
    ] as const) {
      const res = await firmar(token, atencionId, cuerpo).expect(409);
      expect(res.body.codigoError).toBe('ATENCION_NO_EDITABLE');
    }
  });

  it('Línea: el consentimiento puede ligarse a una línea de servicio de la atención; una línea que no existe o es de otra atención es LINEA_NO_ENCONTRADA', async () => {
    const { atencionId, lineaId } = await atencionConCirugia();
    const otra = await atencionConCirugia();

    const ok = await firmar(dra(), atencionId, consentimiento({ servicioLineaId: lineaId })).expect(
      201,
    );
    expect(guardados().find((c) => c.id === ok.body.consentimientoId)?.servicioLineaId).toBe(
      lineaId,
    );

    for (const servicioLineaId of [ID_INEXISTENTE, otra.lineaId]) {
      const res = await firmar(dra(), atencionId, consentimiento({ servicioLineaId })).expect(404);
      expect(res.body).toMatchObject({
        codigoError: 'LINEA_NO_ENCONTRADA',
        mensaje: MENSAJE_LINEA,
      });
    }
    // Sin línea también vale, y `null` es lo mismo que no mandarla.
    await firmar(dra(), atencionId, consentimiento({ servicioLineaId: null })).expect(201);
    expect(guardados()).toHaveLength(2);
  });

  it('Una firma de 200 KB llega entera: el límite del cuerpo no la corta antes de validarla', async () => {
    const { atencionId } = await atencionConCirugia();
    const res = await firmar(
      dra(),
      atencionId,
      consentimiento({ firmaPng: firmaPngDeTamanoBase64(200 * 1024) }),
    ).expect(201);
    expect(guardados().find((c) => c.id === res.body.consentimientoId)?.firmaPng).toHaveLength(
      200 * 1024,
    );
  });

  it('Si la atención se finaliza justo antes del bloqueo (otra transacción), no se guarda nada', async () => {
    const { atencionId } = await atencionConCirugia();
    m1.dobles.atenciones.antesDeBloquear = () => {
      const actual = m1.dobles.atenciones.atenciones.get(atencionId)!;
      m1.dobles.atenciones.atenciones.set(
        atencionId,
        Object.assign(Object.create(Object.getPrototypeOf(actual)), actual, {
          estado: 'FINALIZADA',
        }),
      );
    };
    const res = await firmar(dra(), atencionId, consentimiento()).expect(409);
    expect(res.body.codigoError).toBe('ATENCION_NO_EDITABLE');
    expect(m1.dobles.consentimientos.escrituras).toBe(0);
  });

  it('Descartar el borrador se lleva sus consentimientos (solo un borrador se descarta)', async () => {
    const { atencionId } = await atencionConCirugia();
    const otra = await atencionConCirugia();
    await firmar(dra(), atencionId, consentimiento()).expect(201);
    await firmar(dra(), otra.atencionId, consentimiento()).expect(201);

    await descartar(dra(), atencionId).expect(204);

    expect(guardados().map((c) => c.atencionId)).toEqual([otra.atencionId]);
  });
});

describe('Consentimiento para imprimir (FR-004)', () => {
  it('Impresión: muestra el texto aceptado, el firmante, la firma tal como se firmó, la hora, la mascota, el tutor y el veterinario', async () => {
    const { atencionId, mascotaId, tutorId } = await atencionConCirugia();
    const { body } = await firmar(dra(), atencionId, consentimiento()).expect(201);

    const veterinario = await imprimir(dra(), body.consentimientoId).expect(200);
    expect(veterinario.body).toEqual({
      consentimientoId: body.consentimientoId,
      atencionId,
      tipo: 'CIRUGIA',
      servicioLineaId: null,
      texto: TEXTO_CIRUGIA,
      firmante: {
        tipo: 'TUTOR',
        nombre: 'Ana Pérez',
        tipoDocumento: 'CC',
        numeroDocumento: '1082345678',
        relacionConTutor: null,
      },
      firmaPng: firmaPngBase64(),
      firmadoEn: '2026-12-01T22:55:00-05:00',
      mascota: { mascotaId, nombre: 'Luna', numeroHistoria: expect.stringMatching(/^HC-\d{6}$/) },
      tutor: {
        tutorId,
        nombre: expect.stringContaining('Ana'),
        tipoDocumento: 'CC',
        numeroDocumento: expect.any(String),
      },
      veterinario: { usuarioId: claimsBase({}).sub, nombre: 'Dra. Laura Gómez' },
    });
    // También lo imprime el administrador de la clínica, y un consentimiento de una atención ya finalizada.
    await finalizar(dra(), atencionId, 1).expect(200);
    const admin1 = await imprimir(admin(), body.consentimientoId).expect(200);
    expect(admin1.body.firmaPng).toBe(veterinario.body.firmaPng);
  });

  it('Impresión: otro rol no lo ve, otra clínica tampoco y uno que no existe responde «El consentimiento no existe»', async () => {
    const { atencionId } = await atencionConCirugia();
    const { body } = await firmar(dra(), atencionId, consentimiento()).expect(201);

    await imprimir(recepcion(), body.consentimientoId).expect(403);
    await request(m1.url).get(`/api/consentimientos/${body.consentimientoId}`).expect(401);
    for (const [token, id] of [
      [tokenDe(['VETERINARIO'], CLINICA_B), body.consentimientoId],
      [dra(), ID_INEXISTENTE],
      [dra(), 'no-es-uuid'],
    ] as const) {
      const res = await imprimir(token, id).expect(404);
      expect(res.body).toMatchObject({
        codigoError: 'CONSENTIMIENTO_NO_ENCONTRADO',
        mensaje: MENSAJE_NO_EXISTE,
      });
    }
  });
});

describe('OpenAPI', () => {
  it('Los 2 endpoints están documentados con su rol y sus errores', async () => {
    const doc = (await request(m1.url).get('/docs-json').expect(200)).body;
    const post = doc.paths['/api/atenciones/{atencionId}/consentimientos']?.post;
    const get = doc.paths['/api/consentimientos/{consentimientoId}']?.get;
    for (const operacion of [post, get]) {
      expect(operacion).toBeDefined();
      expect(operacion.description).toContain('VETERINARIO');
    }
    expect(Object.keys(post.responses)).toEqual(
      expect.arrayContaining(['201', '400', '401', '403', '404', '409']),
    );
    expect(post.description).toContain('200 KB');
    expect(post.description).toContain('persona autorizada');
    expect(Object.keys(get.responses)).toEqual(
      expect.arrayContaining(['200', '401', '403', '404']),
    );
    expect(get.description).toContain('ADMIN_CLINICA');
    // Nada para modificar ni borrar (FR-003).
    expect(doc.paths['/api/consentimientos/{consentimientoId}'].put).toBeUndefined();
    expect(doc.paths['/api/consentimientos/{consentimientoId}'].delete).toBeUndefined();
  });
});
