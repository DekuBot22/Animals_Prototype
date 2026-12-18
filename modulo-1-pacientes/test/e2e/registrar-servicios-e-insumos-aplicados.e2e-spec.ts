// Feature M1-010
/* eslint-disable @typescript-eslint/no-explicit-any -- las respuestas JSON de la API son dinámicas */
// Registrar servicios e insumos aplicados, de punta a punta: la app de M1 con el módulo REAL del
// contexto `clinica` (los 4 endpoints, `FarmaciaHttpClient` apuntando a una Farmacia HTTP simulada
// que responde como `docs/contratos-integracion.md`, el efecto de finalización de M1-010 registrado
// al arrancar por el registro de M1-009) y los contextos `registro` y `catalogos` reales, con el
// acceso a datos, el outbox y la transacción en memoria y un reloj fijo (22:55 del 1 de dic de 2026
// en Bogotá: «hoy» es 2026-12-01). Todo va por la API (servicios, esquemas, mascotas, atenciones):
// ya no se siembran líneas con el acceso a datos como hacía M1-009. Cada escenario de la spec lleva
// su nombre. Lo que M2-016, M3 y M4 hacen con los avisos no se prueba aquí: se prueba que el aviso
// correcto queda en el outbox, en la misma transacción (y el contrato, en test/contract).
import request from 'supertest';
import { RegistroDeExtensionesDeServiciosEInsumos } from '../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-servicios-e-insumos';
import { crearAppClinica, type AppClinica } from '../support/app-clinica';
import { problemasContraContrato } from '../support/contrato-atencion-finalizada';
import {
  colgarse,
  PRODUCTO_ANTIBIOTICO_ID,
  PRODUCTO_INEXISTENTE_ID,
  PRODUCTO_JERINGA_ID,
  PRODUCTO_VACUNA_ID,
  productoAntibiotico,
  productoJeringa,
  productoVacuna,
  responderEstado,
  type ProductoM4,
} from '../support/farmacia-simulada';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1, SEDE_2 } from '../support/tokens';

const CLINICA_B = '55555555-5555-4555-8555-555555555555';
const OTRO_VETERINARIO = '99999999-9999-4999-8999-999999999999';
const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MENSAJE_NO_EDITABLE = 'La atención ya está finalizada; use una adenda.';
const MENSAJE_NO_ES_AUTOR =
  'Solo el veterinario que inició la atención puede editarla o finalizarla.';
const MENSAJE_SERVICIO = 'El servicio no existe o está archivado.';
const MENSAJE_LINEA = 'La línea no existe en la atención.';
const MENSAJE_PRODUCTO = 'El producto no existe en Farmacia.';
const MENSAJE_LOTE = 'El lote no pertenece al producto, no está en la sede o está vencido.';
const MENSAJE_DOSIS_REQUERIDA = 'Una vacuna necesita la dosis del esquema que se aplica.';
const MENSAJE_DOSIS_NO_CORRESPONDE =
  'La dosis no pertenece al esquema de la especie de la mascota.';
const MENSAJE_PROXIMA = 'La próxima dosis debe ser posterior a hoy.';
const MENSAJE_FARMACIA = 'Farmacia no respondió a tiempo. Intente de nuevo en unos segundos.';
const HOY = '2026-12-01';

// Lotes de los productos de prueba (el simulador de Farmacia entrega los de la sede).
const LOTE_VACUNA_VIGENTE = 'b2222222-2222-4222-8222-222222222222'; // L-2027-009, 20.00
const LOTE_VACUNA_CORTO = 'b1111111-1111-4111-8111-111111111111'; // L-2027-003, 4.00
const LOTE_VACUNA_AGOTADO = 'b3333333-3333-4333-8333-333333333333'; // L-2027-001, 0.00
const LOTE_ANTIBIOTICO = 'b4444444-4444-4444-8444-444444444444'; // L-AMX-77, -2.00
const PRODUCTO_MELOXICAM = 'bb22cc33-dd44-4e55-8f66-a0b1c2d3e4f5';
const LOTE_MELOXICAM = 'cc33dd44-ee55-4f66-8a77-b1c2d3e4f5a6';
const PRODUCTO_GATOS = 'a4444444-4444-4444-8444-444444444444';
const LOTE_GATOS = 'b5555555-5555-4555-8555-555555555555';

let m1: AppClinica;
let canino: string;
let felino: string;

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
const agregarServicio = (token: string, id: string, cuerpo: object) =>
  como(token, request(m1.url).post(`/api/atenciones/${id}/servicios`)).send(cuerpo);
const quitarServicio = (token: string, id: string, lineaId: string) =>
  como(token, request(m1.url).delete(`/api/atenciones/${id}/servicios/${lineaId}`));
const agregarInsumo = (token: string, id: string, cuerpo: object, sede: string | null = SEDE_1) =>
  como(token, request(m1.url).post(`/api/atenciones/${id}/insumos`), sede).send(cuerpo);
const quitarInsumo = (token: string, id: string, lineaId: string) =>
  como(token, request(m1.url).delete(`/api/atenciones/${id}/insumos/${lineaId}`));

let documento = 4_000_000_000;
async function tutorNuevo(extra: object = {}): Promise<string> {
  const res = await como(recepcion(), request(m1.url).post('/api/tutores'))
    .send({
      tipoDocumento: 'CC',
      numeroDocumento: String(++documento),
      nombres: 'Ana',
      apellidos: 'Pérez',
      email: 'ana@example.com',
      telefono: '3001234567',
      ...extra,
    })
    .expect(201);
  return res.body.tutorId;
}
async function mascotaNueva(tutorId: string, cambios: object = {}) {
  const { body } = await como(recepcion(), request(m1.url).post('/api/mascotas'))
    .send({
      tutorId,
      nombre: 'Luna',
      especieId: canino,
      sexo: 'HEMBRA',
      esterilizado: false,
      tamano: 'MEDIANO',
      fechaNacimiento: '2024-03-10',
      ...cambios,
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
  return res.body as { servicioId: string; version: number } & Record<string, any>;
}
async function cambiarPrecio(s: Record<string, any>, precioBase: string, preciosPorTamano = {}) {
  return (
    await como(admin(), request(m1.url).put(`/admin/servicios/${s.servicioId}`))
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
      .expect(200)
  ).body;
}
/** Deja el esquema de la especie como `dosis` (con la versión vigente si ya existía uno). */
async function guardarEsquema(especieId: string, dosis: object[]) {
  const actual = (
    await como(admin(), request(m1.url).get(`/api/esquemas-vacunacion/${especieId}`)).expect(200)
  ).body;
  return como(admin(), request(m1.url).put(`/admin/esquemas-vacunacion/${especieId}`))
    .send({
      nombre: 'Esquema base',
      dosis,
      ...(actual.version > 0 ? { version: actual.version } : {}),
    })
    .expect(200);
}
const RABIA = {
  dosisCodigo: 'RABIA',
  nombre: 'Rabia (refuerzo anual)',
  orden: 1,
  edadMinimaSemanas: 12,
  intervaloDias: 365,
};
const TRIPLE = {
  dosisCodigo: 'TRIPLE_FELINA',
  nombre: 'Triple felina',
  orden: 1,
  edadMinimaSemanas: 8,
  intervaloDias: 21,
};
const ULTIMA = {
  dosisCodigo: 'REFUERZO_FINAL',
  nombre: 'Refuerzo final',
  orden: 2,
  edadMinimaSemanas: 52,
};

/** Meloxicam inyectable: el ejemplo de la spec («1 ampolla de meloxicam del lote L2309A»). */
const meloxicam = (cambios: Partial<ProductoM4> = {}): ProductoM4 =>
  productoAntibiotico({
    productoId: PRODUCTO_MELOXICAM,
    codigo: 'MED-MEL-2',
    nombre: 'Meloxicam inyectable 2 ml',
    presentacion: 'Ampolla',
    categoria: 'MEDICAMENTO',
    unidad: 'AMPOLLA',
    precioBase: '18000.00',
    categoriaImpuesto: 'EXCLUIDO',
    existenciaSede: '10.00',
    lotes: [
      {
        loteId: LOTE_MELOXICAM,
        codigoLote: 'L2309A',
        fechaVencimiento: '2027-06-30',
        cantidadDisponible: '10.00',
      },
    ],
    ...cambios,
  });

/** Abre una atención de la doctora para una mascota nueva (canina, mediana). */
async function atencionNueva(cambios: object = {}, mascotaId?: string) {
  const tutorId = await tutorNuevo();
  const mascota = mascotaId ?? (await mascotaNueva(tutorId));
  const res = await abrir(dra(), { mascotaId: mascota, tipo: 'CONSULTA', ...cambios }).expect(201);
  return { atencionId: res.body.atencionId as string, mascotaId: mascota, tutorId };
}
/** Una atención con un servicio ya agregado por la API (lista para finalizar). */
async function atencionConServicio(cambios: object = {}, mascotaId?: string) {
  const a = await atencionNueva(cambios, mascotaId);
  const servicio = await servicioNuevo();
  const { body } = await agregarServicio(dra(), a.atencionId, {
    servicioId: servicio.servicioId,
    cantidad: 1,
  }).expect(201);
  return { ...a, servicio, lineaServicioId: body.lineaId as string };
}
const version = async (atencionId: string) =>
  (await ver(dra(), atencionId).expect(200)).body.version;
const avisos = (tipo: string) => m1.dobles.outbox.filas.filter((f) => f.tipoEvento === tipo);

beforeAll(async () => {
  m1 = await crearAppClinica();
  const idsDe = async (clinicaId: string, codigoEspecie: string) => {
    const r = await como(admin(clinicaId), request(m1.url).get('/api/especies')).expect(200);
    return (r.body.items as Array<{ codigo: string; especieId: string }>).find(
      (e) => e.codigo === codigoEspecie,
    )!.especieId;
  };
  canino = await idsDe(CLINICA_A, 'CANINO');
  felino = await idsDe(CLINICA_A, 'FELINO');
});
afterAll(async () => {
  await m1.app.close();
  await m1.farmacia.cerrar();
});
beforeEach(async () => {
  m1.dobles.reiniciar();
  m1.farmacia.reiniciar();
  // `reiniciar` vacía el registro de extensiones: M1-010 vuelve a enchufar su efecto como al arrancar.
  m1.app.get(RegistroDeExtensionesDeServiciosEInsumos).registrar();
  m1.farmacia.productos = [productoVacuna(), meloxicam(), productoAntibiotico(), productoJeringa()];
});

describe('Enchufe con la finalización de M1-009', () => {
  it('al arrancar, M1-010 registra su efecto en el registro neutro (y no agrega reglas): registrar dos veces deja uno solo', () => {
    const registro = m1.app.get(RegistroDeExtensionesDeServiciosEInsumos);
    registro.registrar();
    registro.registrar();
    expect(m1.dobles.extensiones.efectos()).toHaveLength(1);
    expect(m1.dobles.extensiones.reglas()).toHaveLength(0);
  });
});

describe('Historia 1: el veterinario agrega servicios e insumos', () => {
  it('Agregar servicio: aparece la línea con su lineaId y el precio se congelará al finalizar', async () => {
    const { atencionId } = await atencionNueva();
    const servicio = await servicioNuevo({ nombre: 'Consulta general', precioBase: '60000' });

    const res = await agregarServicio(dra(), atencionId, {
      servicioId: servicio.servicioId,
      cantidad: 1,
    }).expect(201);
    expect(res.body).toEqual({ lineaId: expect.stringMatching(/^[0-9a-f-]{36}$/) });

    const detalle = (await ver(dra(), atencionId).expect(200)).body;
    expect(detalle.servicios).toEqual([
      expect.objectContaining({
        lineaId: res.body.lineaId,
        servicioId: servicio.servicioId,
        codigo: servicio.codigo,
        nombre: 'Consulta general',
        categoriaServicio: 'CONSULTA',
        cantidad: 1,
        precioBase: null,
        categoriaImpuesto: 'GENERAL',
      }),
    ]);
    // Agregar una línea no avisa a nadie ni cambia la versión de la atención.
    expect(m1.dobles.outbox.filas).toEqual([]);
    expect(detalle.version).toBe(1);
  });

  it('Quitar servicio: la línea desaparece; una línea que no existe es LINEA_NO_ENCONTRADA y no toca otras', async () => {
    const { atencionId } = await atencionNueva();
    const s1 = await servicioNuevo();
    const s2 = await servicioNuevo();
    const l1 = (
      await agregarServicio(dra(), atencionId, { servicioId: s1.servicioId, cantidad: 2 })
    ).body.lineaId;
    const l2 = (
      await agregarServicio(dra(), atencionId, { servicioId: s2.servicioId, cantidad: 1 })
    ).body.lineaId;

    await quitarServicio(dra(), atencionId, l1).expect(204);
    expect(
      (await ver(dra(), atencionId).expect(200)).body.servicios.map((l: any) => l.lineaId),
    ).toEqual([l2]);

    const otra = await quitarServicio(dra(), atencionId, l1).expect(404);
    expect(otra.body).toMatchObject({ codigoError: 'LINEA_NO_ENCONTRADA', mensaje: MENSAJE_LINEA });
    await quitarServicio(dra(), atencionId, 'no-es-un-uuid').expect(404);
    await quitarServicio(dra(), atencionId, ID_INEXISTENTE).expect(404);
    expect((await ver(dra(), atencionId).expect(200)).body.servicios).toHaveLength(1);
  });

  it('Un servicio de otra atención o de otro tipo de línea no se quita por esta atención', async () => {
    const a = await atencionConServicio();
    const b = await atencionNueva();
    // La línea es de `a`: por `b` no existe, y un servicio tampoco se quita por la ruta de insumos.
    await quitarServicio(dra(), b.atencionId, a.lineaServicioId).expect(404);
    await quitarInsumo(dra(), a.atencionId, a.lineaServicioId).expect(404);
    expect((await ver(dra(), a.atencionId).expect(200)).body.servicios).toHaveLength(1);
  });

  it('Servicio inexistente, de otra clínica o archivado: SERVICIO_NO_ENCONTRADO', async () => {
    const { atencionId } = await atencionNueva();
    const archivado = await servicioNuevo();
    await como(admin(), request(m1.url).patch(`/admin/servicios/${archivado.servicioId}/archivar`))
      .send({ version: archivado.version })
      .expect(200);
    const deOtraClinica = (
      await como(admin(CLINICA_B), request(m1.url).post('/admin/servicios'))
        .send({
          codigo: 'AJENO-1',
          nombre: 'Servicio ajeno',
          categoria: 'CONSULTA',
          duracionMin: 30,
          agendable: true,
          precioBase: '1000',
          categoriaImpuesto: 'GENERAL',
        })
        .expect(201)
    ).body;
    for (const servicioId of [ID_INEXISTENTE, archivado.servicioId, deOtraClinica.servicioId]) {
      const res = await agregarServicio(dra(), atencionId, { servicioId, cantidad: 1 }).expect(404);
      expect(res.body).toMatchObject({
        codigoError: 'SERVICIO_NO_ENCONTRADO',
        mensaje: MENSAJE_SERVICIO,
      });
    }
    expect((await ver(dra(), atencionId).expect(200)).body.servicios).toEqual([]);
  });

  it('La cantidad de un servicio es un entero desde 1 y los datos mal formados son DATOS_INVALIDOS', async () => {
    const { atencionId } = await atencionNueva();
    const { servicioId } = await servicioNuevo();
    for (const cantidad of [0, -1, 1.5, '1', null]) {
      const res = await agregarServicio(dra(), atencionId, { servicioId, cantidad }).expect(400);
      expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    }
    const sinCantidad = await agregarServicio(dra(), atencionId, { servicioId }).expect(400);
    expect(sinCantidad.body.codigoError).toBe('DATOS_INVALIDOS');
    const malId = await agregarServicio(dra(), atencionId, {
      servicioId: 'no-es-uuid',
      cantidad: 1,
    }).expect(400);
    expect(malId.body.detalles).toEqual([
      { campo: 'servicioId', problema: 'Debe ser un identificador válido' },
    ]);
    await agregarServicio(dra(), atencionId, { servicioId, cantidad: 1, extra: true }).expect(400);
    expect((await ver(dra(), atencionId).expect(200)).body.servicios).toEqual([]);
  });

  it('Agregar insumo: la línea copia nombre, lote, unidad, si es facturable, precio base y categoría de impuesto de M4', async () => {
    const { atencionId } = await atencionNueva();
    const res = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    }).expect(201);
    expect(res.body).toEqual({ lineaId: expect.any(String) });

    const detalle = (await ver(dra(), atencionId).expect(200)).body;
    expect(detalle.insumos).toEqual([
      {
        lineaId: res.body.lineaId,
        productoId: PRODUCTO_MELOXICAM,
        loteId: LOTE_MELOXICAM,
        codigoLote: 'L2309A',
        nombre: 'Meloxicam inyectable 2 ml',
        categoriaProducto: 'MEDICAMENTO',
        unidad: 'AMPOLLA',
        cantidad: '1',
        facturable: true,
        precioBase: '18000.00',
        categoriaImpuesto: 'EXCLUIDO',
        dosisCodigo: null,
        proximaDosisFecha: null,
      },
    ]);
    // La consulta a Farmacia fue una sola, con el token del veterinario, la sede activa y M1 como cliente.
    const llamadas = m1.farmacia.llamadas.filter(
      (l) => l.ruta === `/api/productos/${PRODUCTO_MELOXICAM}`,
    );
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].cabeceras['x-sede-id']).toBe(SEDE_1);
    expect(llamadas[0].cabeceras['x-modulo-cliente']).toBe('PACIENTES');
    expect(llamadas[0].cabeceras.authorization).toMatch(/^Bearer /);
    expect(m1.dobles.outbox.filas).toEqual([]);
  });

  it('Lote vencido: un lote vencido ayer se rechaza con «El lote no pertenece al producto, no está en la sede o está vencido»', async () => {
    const { atencionId } = await atencionNueva();
    m1.farmacia.productos = [
      meloxicam({
        lotes: [
          {
            loteId: LOTE_MELOXICAM,
            codigoLote: 'L2309A',
            fechaVencimiento: '2026-11-30',
            cantidadDisponible: '10.00',
          },
        ],
      }),
    ];
    const res = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    }).expect(409);
    expect(res.body).toMatchObject({ codigoError: 'LOTE_NO_VALIDO', mensaje: MENSAJE_LOTE });
    expect((await ver(dra(), atencionId).expect(200)).body.insumos).toEqual([]);
  });

  it('Un lote que vence hoy todavía se puede usar (vence después de su fecha)', async () => {
    const { atencionId } = await atencionNueva();
    m1.farmacia.productos = [
      meloxicam({
        lotes: [
          {
            loteId: LOTE_MELOXICAM,
            codigoLote: 'L2309A',
            fechaVencimiento: HOY,
            cantidadDisponible: '10.00',
          },
        ],
      }),
    ];
    await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    }).expect(201);
  });

  it('«Hoy» es el día de la clínica, no el de UTC: a las 23:30 de Bogotá (04:30 UTC del día siguiente) un lote que vence ese día sirve', async () => {
    const { atencionId } = await atencionNueva();
    m1.dobles.reloj.fijar(new Date('2026-12-02T04:30:00Z'));
    m1.farmacia.productos = [
      meloxicam({
        lotes: [
          {
            loteId: LOTE_MELOXICAM,
            codigoLote: 'L2309A',
            fechaVencimiento: HOY,
            cantidadDisponible: '10.00',
          },
        ],
      }),
    ];
    await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    }).expect(201);
  });

  it('Un lote de otro producto o que no está en la sede también es LOTE_NO_VALIDO', async () => {
    const { atencionId } = await atencionNueva();
    for (const cuerpo of [
      { productoId: PRODUCTO_MELOXICAM, loteId: LOTE_VACUNA_VIGENTE },
      { productoId: PRODUCTO_MELOXICAM, loteId: ID_INEXISTENTE },
    ]) {
      const res = await agregarInsumo(dra(), atencionId, { ...cuerpo, cantidad: '1' }).expect(409);
      expect(res.body).toMatchObject({ codigoError: 'LOTE_NO_VALIDO', mensaje: MENSAJE_LOTE });
    }
    expect((await ver(dra(), atencionId).expect(200)).body.insumos).toEqual([]);
  });

  it('Insumo sin manejo de lote (decisión de diseño por confirmar): la jeringa se agrega sin elegir lote, con loteId ausente o null, y la línea queda con lote nulo', async () => {
    const { atencionId } = await atencionNueva();
    const sinCampo = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_JERINGA_ID,
      cantidad: '2',
    }).expect(201);
    const conNull = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_JERINGA_ID,
      loteId: null,
      cantidad: '1',
    }).expect(201);
    expect(sinCampo.body).toEqual({ lineaId: expect.any(String) });
    const detalle = (await ver(dra(), atencionId).expect(200)).body;
    expect(detalle.insumos).toEqual([
      expect.objectContaining({
        lineaId: sinCampo.body.lineaId,
        productoId: PRODUCTO_JERINGA_ID,
        loteId: null,
        codigoLote: null,
        nombre: 'Jeringa 3 ml',
        cantidad: '2',
        facturable: false,
      }),
      expect.objectContaining({ lineaId: conNull.body.lineaId, loteId: null, codigoLote: null }),
    ]);
  });

  it('Producto sin manejo de lote con loteId: DATOS_INVALIDOS en el campo loteId, sin guardar nada', async () => {
    const { atencionId } = await atencionNueva();
    const res = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_JERINGA_ID,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    }).expect(400);
    expect(res.body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      detalles: [expect.objectContaining({ campo: 'loteId' })],
    });
    expect((await ver(dra(), atencionId).expect(200)).body.insumos).toEqual([]);
  });

  it('Producto con manejo de lote sin loteId (ausente o null): DATOS_INVALIDOS en el campo loteId; con un loteId mal escrito, también', async () => {
    const { atencionId } = await atencionNueva();
    for (const cuerpo of [
      { productoId: PRODUCTO_MELOXICAM },
      { productoId: PRODUCTO_MELOXICAM, loteId: null },
      { productoId: PRODUCTO_MELOXICAM, loteId: 'no-es-uuid' },
    ]) {
      const res = await agregarInsumo(dra(), atencionId, { ...cuerpo, cantidad: '1' }).expect(400);
      expect(res.body).toMatchObject({
        codigoError: 'DATOS_INVALIDOS',
        detalles: [expect.objectContaining({ campo: 'loteId' })],
      });
    }
    expect((await ver(dra(), atencionId).expect(200)).body.insumos).toEqual([]);
  });

  it('Una vacuna sin loteId también se rechaza (las vacunas siempre llevan lote)', async () => {
    const { atencionId } = await atencionNueva();
    const res = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_VACUNA_ID,
      dosisCodigo: 'RABIA',
      cantidad: '1',
    }).expect(400);
    expect(res.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS' });
  });

  it('Finalizar con un insumo sin lote: ATENCION_FINALIZADA lo lleva con loteId y codigoLote en null, y no crea vacuna aplicada', async () => {
    const a = await atencionConServicio();
    const insumo = (
      await agregarInsumo(dra(), a.atencionId, {
        productoId: PRODUCTO_JERINGA_ID,
        cantidad: '3',
      }).expect(201)
    ).body;
    m1.dobles.reloj.avanzarMinutos(45);
    await finalizar(dra(), a.atencionId, await version(a.atencionId)).expect(200);
    const [aviso] = avisos('ATENCION_FINALIZADA');
    expect((aviso.sobre.datos as any).insumos).toEqual([
      {
        lineaId: insumo.lineaId,
        productoId: PRODUCTO_JERINGA_ID,
        loteId: null,
        codigoLote: null,
        nombre: 'Jeringa 3 ml',
        cantidad: '3',
        unidad: 'unidad',
        facturable: false,
        precioBase: '800.00',
        categoriaImpuesto: 'EXCLUIDO',
      },
    ]);
    expect(problemasContraContrato(aviso.sobre)).toEqual([]);
    expect(avisos('VACUNA_APLICADA')).toEqual([]);
  });

  it('Sin lote la advertencia usa la existencia de la sede del producto y lo ya agregado sin lote', async () => {
    const { atencionId } = await atencionNueva();
    m1.farmacia.productos = [productoJeringa({ existenciaSede: '5.00' })];
    const primera = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_JERINGA_ID,
      cantidad: '4',
    }).expect(201);
    expect(primera.body).toEqual({ lineaId: expect.any(String) });
    const segunda = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_JERINGA_ID,
      cantidad: '2',
    }).expect(201);
    expect(segunda.body.advertencias).toEqual(['EXISTENCIA_INSUFICIENTE']);
  });

  it('Existencia insuficiente: con existencia 0 del lote se acepta con la advertencia EXISTENCIA_INSUFICIENTE', async () => {
    const { atencionId } = await atencionNueva();
    m1.farmacia.productos = [
      meloxicam({
        existenciaSede: '0.00',
        lotes: [
          {
            loteId: LOTE_MELOXICAM,
            codigoLote: 'L2309A',
            fechaVencimiento: '2027-06-30',
            cantidadDisponible: '0.00',
          },
        ],
      }),
    ];
    const res = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    }).expect(201);
    expect(res.body).toEqual({
      lineaId: expect.any(String),
      advertencias: ['EXISTENCIA_INSUFICIENTE'],
    });
    expect((await ver(dra(), atencionId).expect(200)).body.insumos).toHaveLength(1);
  });

  it('Un lote con existencia negativa en M4 también se acepta con advertencia (el hecho físico ocurrió)', async () => {
    const { atencionId } = await atencionNueva();
    const res = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_ANTIBIOTICO_ID,
      loteId: LOTE_ANTIBIOTICO,
      cantidad: '2',
    }).expect(201);
    expect(res.body.advertencias).toEqual(['EXISTENCIA_INSUFICIENTE']);
  });

  it('La advertencia cuenta lo ya agregado del mismo lote en la atención (M4 todavía no lo descuenta)', async () => {
    const { atencionId } = await atencionNueva();
    const cuerpo = { productoId: PRODUCTO_MELOXICAM, loteId: LOTE_MELOXICAM };
    expect(
      (await agregarInsumo(dra(), atencionId, { ...cuerpo, cantidad: '6' }).expect(201)).body,
    ).toEqual({ lineaId: expect.any(String) });
    // El lote tiene 10: 6 + 4 alcanza; 6 + 4 + 0,5 no.
    expect(
      (await agregarInsumo(dra(), atencionId, { ...cuerpo, cantidad: '4' }).expect(201)).body,
    ).not.toHaveProperty('advertencias');
    expect(
      (await agregarInsumo(dra(), atencionId, { ...cuerpo, cantidad: '0.5' }).expect(201)).body
        .advertencias,
    ).toEqual(['EXISTENCIA_INSUFICIENTE']);
  });

  it('La cantidad de un insumo es un texto decimal mayor que 0 con hasta 2 decimales', async () => {
    const { atencionId } = await atencionNueva();
    const base = { productoId: PRODUCTO_MELOXICAM, loteId: LOTE_MELOXICAM };
    for (const cantidad of [1, '0', '0.00', '-1', '1.234', 'uno', '', null, '100000000']) {
      const res = await agregarInsumo(dra(), atencionId, { ...base, cantidad }).expect(400);
      expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
      expect(res.body.detalles?.[0]?.campo).toBe('cantidad');
    }
    await agregarInsumo(dra(), atencionId, { ...base, cantidad: '0.25' }).expect(201);
    await agregarInsumo(dra(), atencionId, { ...base, cantidad: '1.5' }).expect(201);
    expect(
      (await ver(dra(), atencionId).expect(200)).body.insumos.map((i: any) => i.cantidad),
    ).toEqual(['0.25', '1.5']);
    // Sin llamar a Farmacia cuando los datos ya están mal.
    m1.farmacia.llamadas = [];
    await agregarInsumo(dra(), atencionId, { ...base, cantidad: '0' }).expect(400);
    await agregarInsumo(dra(), atencionId, { ...base, productoId: 'x', cantidad: '1' }).expect(400);
    expect(m1.farmacia.llamadas).toEqual([]);
  });

  it('Producto inexistente en Farmacia: PRODUCTO_NO_ENCONTRADO', async () => {
    const { atencionId } = await atencionNueva();
    const res = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_INEXISTENTE_ID,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    }).expect(404);
    expect(res.body).toMatchObject({
      codigoError: 'PRODUCTO_NO_ENCONTRADO',
      mensaje: MENSAJE_PRODUCTO,
    });
  });

  it('Quitar insumo: la línea desaparece y una que no existe es LINEA_NO_ENCONTRADA', async () => {
    const { atencionId } = await atencionNueva();
    const { body } = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    }).expect(201);
    await quitarInsumo(dra(), atencionId, body.lineaId).expect(204);
    expect((await ver(dra(), atencionId).expect(200)).body.insumos).toEqual([]);
    const res = await quitarInsumo(dra(), atencionId, body.lineaId).expect(404);
    expect(res.body).toMatchObject({ codigoError: 'LINEA_NO_ENCONTRADA', mensaje: MENSAJE_LINEA });
  });

  it('Finalizar con un servicio y un insumo: ambas líneas viajan en ATENCION_FINALIZADA con sus lineaId y los datos copiados de M4', async () => {
    const a = await atencionConServicio();
    const insumo = (
      await agregarInsumo(dra(), a.atencionId, {
        productoId: PRODUCTO_MELOXICAM,
        loteId: LOTE_MELOXICAM,
        cantidad: '1',
      }).expect(201)
    ).body;
    m1.dobles.reloj.avanzarMinutos(45);
    await finalizar(dra(), a.atencionId, await version(a.atencionId)).expect(200);

    const [aviso] = avisos('ATENCION_FINALIZADA');
    const datos = aviso.sobre.datos as any;
    expect(datos.servicios).toEqual([
      expect.objectContaining({
        lineaId: a.lineaServicioId,
        cantidad: '1',
        precioBase: '60000.00',
      }),
    ]);
    expect(datos.insumos).toEqual([
      {
        lineaId: insumo.lineaId,
        productoId: PRODUCTO_MELOXICAM,
        loteId: LOTE_MELOXICAM,
        codigoLote: 'L2309A',
        nombre: 'Meloxicam inyectable 2 ml',
        cantidad: '1',
        unidad: 'AMPOLLA',
        facturable: true,
        precioBase: '18000.00',
        categoriaImpuesto: 'EXCLUIDO',
      },
    ]);
    // Un insumo que no es vacuna no crea vacuna aplicada ni su aviso.
    expect(avisos('VACUNA_APLICADA')).toEqual([]);
    expect(m1.dobles.vacunas.vacunas).toEqual([]);
  });

  it('Sin servicios no se finaliza aunque haya insumos (la regla de M1-009 sigue valiendo)', async () => {
    const { atencionId } = await atencionNueva();
    await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    }).expect(201);
    const res = await finalizar(dra(), atencionId, 1).expect(409);
    expect(res.body.codigoError).toBe('ATENCION_SIN_SERVICIOS');
    expect(m1.dobles.outbox.filas).toEqual([]);
  });
});

describe('Casos límite de la spec', () => {
  it('Farmacia no responde: los servicios se siguen agregando, el insumo es FARMACIA_NO_DISPONIBLE y se puede volver a agregar cuando responda', async () => {
    const { atencionId } = await atencionNueva();
    const cuerpo = { productoId: PRODUCTO_MELOXICAM, loteId: LOTE_MELOXICAM, cantidad: '1' };
    for (const falla of [responderEstado(503), responderEstado(500, 'no es json')]) {
      m1.farmacia.forzar = falla;
      const res = await agregarInsumo(dra(), atencionId, cuerpo).expect(424);
      expect(res.body).toMatchObject({
        codigoError: 'FARMACIA_NO_DISPONIBLE',
        mensaje: MENSAJE_FARMACIA,
      });
    }
    // Con Farmacia caída, agregar y quitar servicios funciona y se guarda igual.
    const s = await servicioNuevo();
    const linea = (
      await agregarServicio(dra(), atencionId, { servicioId: s.servicioId, cantidad: 3 }).expect(
        201,
      )
    ).body;
    expect((await ver(dra(), atencionId).expect(200)).body.servicios).toHaveLength(1);
    await quitarServicio(dra(), atencionId, linea.lineaId).expect(204);
    await agregarServicio(dra(), atencionId, { servicioId: s.servicioId, cantidad: 3 }).expect(201);
    expect((await ver(dra(), atencionId).expect(200)).body.insumos).toEqual([]);

    // Vuelve Farmacia: el mismo insumo se agrega mientras la atención siga en borrador.
    m1.farmacia.forzar = undefined;
    await agregarInsumo(dra(), atencionId, cuerpo).expect(201);
    expect((await ver(dra(), atencionId).expect(200)).body.insumos).toHaveLength(1);
  });

  it('Farmacia que no responde a tiempo (timeout del cliente) tampoco bloquea los servicios', async () => {
    const a = await atencionNueva();
    m1.farmacia.forzar = colgarse;
    const res = await agregarInsumo(dra(), a.atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    }).expect(424);
    expect(res.body).toMatchObject({
      codigoError: 'FARMACIA_NO_DISPONIBLE',
      mensaje: MENSAJE_FARMACIA,
    });
    const servicio = await servicioNuevo();
    await agregarServicio(dra(), a.atencionId, {
      servicioId: servicio.servicioId,
      cantidad: 1,
    }).expect(201);
  });

  it('El precio de un insumo es el que informó M4 al agregarlo y el de un servicio se congela al finalizar', async () => {
    const a = await atencionConServicio();
    await agregarInsumo(dra(), a.atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    }).expect(201);
    // Después de agregar: M4 sube el precio del insumo y M1 cambia el del servicio.
    m1.farmacia.productos = [meloxicam({ precioBase: '25000.00' })];
    await cambiarPrecio(a.servicio, '65000');
    // Mientras es un borrador, el servicio no tiene precio y el insumo conserva el de M4 de ese momento.
    const borrador = (await ver(dra(), a.atencionId).expect(200)).body;
    expect(borrador.servicios[0].precioBase).toBeNull();
    expect(borrador.insumos[0].precioBase).toBe('18000.00');

    await finalizar(dra(), a.atencionId, borrador.version).expect(200);
    const datos = avisos('ATENCION_FINALIZADA')[0].sobre.datos as any;
    expect(datos.servicios[0].precioBase).toBe('65000.00');
    expect(datos.insumos[0].precioBase).toBe('18000.00');
    // Y lo finalizado ya no cambia con un cambio posterior del catálogo.
    await cambiarPrecio({ ...a.servicio, version: a.servicio.version + 1 }, '99000');
    expect((await ver(dra(), a.atencionId).expect(200)).body.servicios[0].precioBase).toBe(
      '65000.00',
    );
  });

  it('Un insumo no facturable viaja igual en el aviso (M4 lo descuenta), con facturable en false', async () => {
    const a = await atencionConServicio();
    m1.farmacia.productos = [
      meloxicam({
        productoId: PRODUCTO_GATOS,
        nombre: 'Gasa estéril',
        unidad: 'PAQUETE',
        categoria: 'INSUMO',
        facturableEnAtencion: false,
        precioBase: '800.00',
        categoriaImpuesto: 'GENERAL',
        lotes: [
          {
            loteId: LOTE_GATOS,
            codigoLote: 'G-01',
            fechaVencimiento: '2028-01-31',
            cantidadDisponible: '50.00',
          },
        ],
      }),
    ];
    const { body } = await agregarInsumo(dra(), a.atencionId, {
      productoId: PRODUCTO_GATOS,
      loteId: LOTE_GATOS,
      cantidad: '2',
    }).expect(201);
    await finalizar(dra(), a.atencionId, await version(a.atencionId)).expect(200);
    expect((avisos('ATENCION_FINALIZADA')[0].sobre.datos as any).insumos).toEqual([
      expect.objectContaining({
        lineaId: body.lineaId,
        nombre: 'Gasa estéril',
        cantidad: '2',
        unidad: 'PAQUETE',
        facturable: false,
        precioBase: '800.00',
      }),
    ]);
  });

  it('Dos líneas del mismo producto son dos líneas con su propio lineaId (la clave de idempotencia de M3 y M4)', async () => {
    const a = await atencionConServicio();
    const cuerpo = { productoId: PRODUCTO_MELOXICAM, loteId: LOTE_MELOXICAM, cantidad: '1' };
    const l1 = (await agregarInsumo(dra(), a.atencionId, cuerpo).expect(201)).body.lineaId;
    const l2 = (await agregarInsumo(dra(), a.atencionId, cuerpo).expect(201)).body.lineaId;
    expect(l1).not.toBe(l2);
    await finalizar(dra(), a.atencionId, await version(a.atencionId)).expect(200);
    expect(
      (avisos('ATENCION_FINALIZADA')[0].sobre.datos as any).insumos.map((i: any) => i.lineaId),
    ).toEqual([l1, l2]);
  });
});

describe('Escenarios de M1-002 que dependían de agregar servicios a la atención', () => {
  it('Precio por tamaño (T010 de M1-002): un baño con precio por tamaño se congela con el de GRANDE para un perro grande y con el base si el tamaño no tiene precio', async () => {
    const bano = await servicioNuevo({
      nombre: 'Baño',
      categoria: 'PELUQUERIA',
      precioBase: '40000',
      preciosPorTamano: { GRANDE: '70000' },
    });
    const grande = await mascotaNueva(await tutorNuevo(), { nombre: 'Rocky', tamano: 'GRANDE' });
    const pequeno = await mascotaNueva(await tutorNuevo(), { nombre: 'Toby', tamano: 'PEQUENO' });
    const precios: Record<string, string> = {};
    for (const [nombre, mascotaId] of [
      ['Rocky', grande],
      ['Toby', pequeno],
    ] as const) {
      const { atencionId } = await atencionNueva({}, mascotaId);
      await agregarServicio(dra(), atencionId, { servicioId: bano.servicioId, cantidad: 1 }).expect(
        201,
      );
      await finalizar(dra(), atencionId, 1).expect(200);
      const datos = avisos('ATENCION_FINALIZADA').at(-1)!.sobre.datos as any;
      expect(datos.mascota.nombre).toBe(nombre);
      precios[nombre] = datos.servicios[0].precioBase;
    }
    expect(precios).toEqual({ Rocky: '70000.00', Toby: '40000.00' });
  });

  it('Atención en borrador (T020 de M1-002): con el servicio ya en la atención, el precio cambia a 65.000 y al finalizar se congela con 65.000', async () => {
    const servicio = await servicioNuevo({ nombre: 'Consulta general', precioBase: '60000' });
    const { atencionId } = await atencionNueva();
    await agregarServicio(dra(), atencionId, {
      servicioId: servicio.servicioId,
      cantidad: 1,
    }).expect(201);
    const cambiado = await cambiarPrecio(servicio, '65000');
    expect((await ver(dra(), atencionId).expect(200)).body.servicios[0].precioBase).toBeNull();

    await finalizar(dra(), atencionId, 1).expect(200);
    expect((await ver(dra(), atencionId).expect(200)).body.servicios[0].precioBase).toBe(
      '65000.00',
    );
    // Un cambio posterior no toca lo finalizado.
    await cambiarPrecio(cambiado, '70000');
    expect((await ver(dra(), atencionId).expect(200)).body.servicios[0].precioBase).toBe(
      '65000.00',
    );
    expect((avisos('ATENCION_FINALIZADA')[0].sobre.datos as any).servicios[0].precioBase).toBe(
      '65000.00',
    );
  });

  it('Archivar (T021 de M1-002): un servicio archivado deja de ofrecerse en la atención (no se puede agregar) y la atención ya finalizada lo conserva', async () => {
    const servicio = await servicioNuevo({ nombre: 'Consulta general' });
    const usada = await atencionNueva();
    await agregarServicio(dra(), usada.atencionId, {
      servicioId: servicio.servicioId,
      cantidad: 1,
    }).expect(201);
    await finalizar(dra(), usada.atencionId, 1).expect(200);

    await como(admin(), request(m1.url).patch(`/admin/servicios/${servicio.servicioId}/archivar`))
      .send({ version: servicio.version })
      .expect(200);

    const otra = await atencionNueva();
    const res = await agregarServicio(dra(), otra.atencionId, {
      servicioId: servicio.servicioId,
      cantidad: 1,
    }).expect(404);
    expect(res.body.codigoError).toBe('SERVICIO_NO_ENCONTRADO');
    const historial = (await ver(dra(), usada.atencionId).expect(200)).body;
    expect(historial.servicios).toEqual([
      expect.objectContaining({ nombre: 'Consulta general', precioBase: '60000.00' }),
    ]);
  });

  it('Un servicio archivado DESPUÉS de agregarlo a un borrador se finaliza igual con su precio vigente', async () => {
    const servicio = await servicioNuevo({ precioBase: '60000' });
    const { atencionId } = await atencionNueva();
    await agregarServicio(dra(), atencionId, {
      servicioId: servicio.servicioId,
      cantidad: 1,
    }).expect(201);
    await como(admin(), request(m1.url).patch(`/admin/servicios/${servicio.servicioId}/archivar`))
      .send({ version: servicio.version })
      .expect(200);
    await finalizar(dra(), atencionId, 1).expect(200);
    expect((await ver(dra(), atencionId).expect(200)).body.servicios[0].precioBase).toBe(
      '60000.00',
    );
  });
});

describe('Historia 2: las vacunas quedan registradas con su próxima dosis', () => {
  beforeEach(async () => {
    await guardarEsquema(canino, [RABIA, ULTIMA]);
    await guardarEsquema(felino, [TRIPLE]);
  });
  const vacuna = (cambios: object = {}) => ({
    productoId: PRODUCTO_VACUNA_ID,
    loteId: LOTE_VACUNA_VIGENTE,
    cantidad: '1',
    dosisCodigo: 'RABIA',
    ...cambios,
  });

  it('Vacuna con dosis: con la dosis Rabia (365 días) aplicada hoy, la próxima dosis propuesta es dentro de 365 días y el veterinario puede ajustarla', async () => {
    const { atencionId } = await atencionNueva();
    const res = await agregarInsumo(dra(), atencionId, vacuna()).expect(201);
    expect(res.body).toEqual({ lineaId: expect.any(String), proximaDosisFecha: '2027-12-01' });

    const ajustada = await agregarInsumo(
      dra(),
      atencionId,
      vacuna({ proximaDosisFecha: '2027-06-15' }),
    ).expect(201);
    expect(ajustada.body.proximaDosisFecha).toBe('2027-06-15');

    const detalle = (await ver(dra(), atencionId).expect(200)).body;
    expect(detalle.insumos).toEqual([
      expect.objectContaining({
        lineaId: res.body.lineaId,
        categoriaProducto: 'VACUNA',
        codigoLote: 'L-2027-009',
        nombre: 'Vacuna antirrábica',
        dosisCodigo: 'RABIA',
        proximaDosisFecha: '2027-12-01',
      }),
      expect.objectContaining({ dosisCodigo: 'RABIA', proximaDosisFecha: '2027-06-15' }),
    ]);
  });

  it('Una dosis sin intervalo (la última del esquema) no propone próxima dosis: queda nula', async () => {
    const { atencionId } = await atencionNueva();
    const res = await agregarInsumo(
      dra(),
      atencionId,
      vacuna({ dosisCodigo: 'REFUERZO_FINAL' }),
    ).expect(201);
    expect(res.body).toEqual({ lineaId: expect.any(String), proximaDosisFecha: null });
  });

  it('Vacuna sin dosis: se rechaza con «Una vacuna necesita la dosis del esquema que se aplica»', async () => {
    const { atencionId } = await atencionNueva();
    for (const cuerpo of [vacuna({ dosisCodigo: undefined }), vacuna({ dosisCodigo: null })]) {
      const res = await agregarInsumo(dra(), atencionId, cuerpo).expect(400);
      expect(res.body).toMatchObject({
        codigoError: 'DOSIS_REQUERIDA',
        mensaje: MENSAJE_DOSIS_REQUERIDA,
      });
    }
    expect((await ver(dra(), atencionId).expect(200)).body.insumos).toEqual([]);
  });

  it('Dosis de otra especie: una dosis del esquema felino aplicada a un perro se rechaza con «La dosis no pertenece al esquema de la especie de la mascota»', async () => {
    const { atencionId } = await atencionNueva();
    const res = await agregarInsumo(
      dra(),
      atencionId,
      vacuna({ dosisCodigo: 'TRIPLE_FELINA' }),
    ).expect(409);
    expect(res.body).toMatchObject({
      codigoError: 'DOSIS_NO_CORRESPONDE',
      mensaje: MENSAJE_DOSIS_NO_CORRESPONDE,
    });
    // Un gato sí puede con esa dosis, y con la del perro no.
    const gato = await mascotaNueva(await tutorNuevo(), { nombre: 'Michi', especieId: felino });
    const { atencionId: deGato } = await atencionNueva({}, gato);
    await agregarInsumo(dra(), deGato, vacuna({ dosisCodigo: 'TRIPLE_FELINA' })).expect(201);
    await agregarInsumo(dra(), deGato, vacuna({ dosisCodigo: 'RABIA' })).expect(409);
  });

  it('Una dosis que no existe, o que se retiró del esquema, tampoco corresponde; una especie sin esquema, nunca', async () => {
    const { atencionId } = await atencionNueva();
    await agregarInsumo(dra(), atencionId, vacuna({ dosisCodigo: 'NO_EXISTE' })).expect(409);
    await guardarEsquema(canino, [ULTIMA]);
    const retirada = await agregarInsumo(dra(), atencionId, vacuna()).expect(409);
    expect(retirada.body.codigoError).toBe('DOSIS_NO_CORRESPONDE');
    // Una especie sin esquema guardado no tiene dosis: ninguna corresponde.
    const ave = (
      (await como(admin(), request(m1.url).get('/api/especies')).expect(200)).body.items as Array<{
        codigo: string;
        especieId: string;
      }>
    ).find((e) => e.codigo === 'AVE')!.especieId;
    const loro = await mascotaNueva(await tutorNuevo(), { nombre: 'Kiwi', especieId: ave });
    const { atencionId: deLoro } = await atencionNueva({}, loro);
    const sinEsquema = await agregarInsumo(dra(), deLoro, vacuna()).expect(409);
    expect(sinEsquema.body.codigoError).toBe('DOSIS_NO_CORRESPONDE');
  });

  it('La próxima dosis editada debe ser posterior a hoy: hoy o una fecha pasada es PROXIMA_DOSIS_INVALIDA y una mal escrita, DATOS_INVALIDOS', async () => {
    const { atencionId } = await atencionNueva();
    for (const proximaDosisFecha of [HOY, '2026-11-30', '2020-01-01']) {
      const res = await agregarInsumo(dra(), atencionId, vacuna({ proximaDosisFecha })).expect(400);
      expect(res.body).toMatchObject({
        codigoError: 'PROXIMA_DOSIS_INVALIDA',
        mensaje: MENSAJE_PROXIMA,
      });
    }
    for (const proximaDosisFecha of ['2027-02-30', '01/02/2027', 20270101]) {
      const res = await agregarInsumo(dra(), atencionId, vacuna({ proximaDosisFecha })).expect(400);
      expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    }
    await agregarInsumo(dra(), atencionId, vacuna({ proximaDosisFecha: '2026-12-02' })).expect(201);
  });

  it('«Hoy» para la próxima dosis es el día de la clínica: a las 23:30 de Bogotá (ya es 2 de dic en UTC) la propuesta parte del 1 de dic', async () => {
    const { atencionId } = await atencionNueva();
    m1.dobles.reloj.fijar(new Date('2026-12-02T04:30:00Z'));
    const res = await agregarInsumo(dra(), atencionId, vacuna()).expect(201);
    expect(res.body.proximaDosisFecha).toBe('2027-12-01');
    await agregarInsumo(dra(), atencionId, vacuna({ proximaDosisFecha: '2026-12-02' })).expect(201);
    await agregarInsumo(dra(), atencionId, vacuna({ proximaDosisFecha: HOY })).expect(400);
  });

  it('Solo una vacuna lleva dosis y próxima dosis: en un medicamento son DATOS_INVALIDOS', async () => {
    const { atencionId } = await atencionNueva();
    const res = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
      dosisCodigo: 'RABIA',
      proximaDosisFecha: '2027-01-01',
    }).expect(400);
    expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(res.body.detalles.map((d: any) => d.campo)).toEqual([
      'dosisCodigo',
      'proximaDosisFecha',
    ]);
  });

  it('BR-002: la próxima dosis registrada no cambia si después se modifica el esquema', async () => {
    const a = await atencionConServicio();
    await agregarInsumo(dra(), a.atencionId, vacuna()).expect(201);
    await guardarEsquema(canino, [{ ...RABIA, intervaloDias: 30 }, ULTIMA]);
    expect((await ver(dra(), a.atencionId).expect(200)).body.insumos[0].proximaDosisFecha).toBe(
      '2027-12-01',
    );

    await finalizar(dra(), a.atencionId, await version(a.atencionId)).expect(200);
    expect(avisos('VACUNA_APLICADA')[0].sobre.datos).toMatchObject({
      proximaDosisFecha: '2027-12-01',
    });
    expect(m1.dobles.vacunas.vacunas[0].proximaDosisFecha).toBe('2027-12-01');
  });

  it('Al finalizar: una atención con dos vacunas crea dos vacunas aplicadas y publica dos VACUNA_APLICADA (y un solo ATENCION_FINALIZADA)', async () => {
    const a = await atencionConServicio();
    const v1 = (await agregarInsumo(dra(), a.atencionId, vacuna()).expect(201)).body.lineaId;
    const v2 = (
      await agregarInsumo(
        dra(),
        a.atencionId,
        vacuna({ loteId: LOTE_VACUNA_CORTO, proximaDosisFecha: '2027-02-01' }),
      ).expect(201)
    ).body.lineaId;
    m1.dobles.reloj.avanzarMinutos(45);
    await finalizar(dra(), a.atencionId, await version(a.atencionId)).expect(200);

    const filas = avisos('VACUNA_APLICADA');
    expect(filas).toHaveLength(2);
    expect(avisos('ATENCION_FINALIZADA')).toHaveLength(1);
    expect(filas.every((f) => f.routingKey === 'pacientes.vacuna.aplicada')).toBe(true);
    const vacunas = m1.dobles.vacunas.vacunas;
    expect(vacunas.map((v) => v.insumoLineaId)).toEqual([v1, v2]);
    expect(vacunas.map((v) => v.codigoLote)).toEqual(['L-2027-009', 'L-2027-003']);
    // El aplicacionId del aviso es el de la vacuna aplicada, y es distinto en cada una.
    expect(filas.map((f) => (f.sobre.datos as any).aplicacionId)).toEqual(vacunas.map((v) => v.id));
    expect(new Set(vacunas.map((v) => v.id)).size).toBe(2);
    expect(filas[0].sobre.datos).toMatchObject({
      atencionId: a.atencionId,
      sedeId: SEDE_1,
      aplicadaEn: '2026-12-01T23:40:00-05:00',
      mascota: { mascotaId: a.mascotaId, nombre: 'Luna', especieCodigo: 'CANINO' },
      tutor: {
        tutorId: a.tutorId,
        nombre: 'Ana Pérez',
        email: 'ana@example.com',
        telefono: '3001234567',
        aceptaRecordatorios: false,
      },
      vacuna: {
        productoId: PRODUCTO_VACUNA_ID,
        nombre: 'Vacuna antirrábica',
        loteId: LOTE_VACUNA_VIGENTE,
        codigoLote: 'L-2027-009',
        dosisCodigo: 'RABIA',
        dosisNombre: 'Rabia (refuerzo anual)',
      },
      proximaDosisFecha: '2027-12-01',
    });
    expect(filas[1].sobre.datos).toMatchObject({ proximaDosisFecha: '2027-02-01' });
    // Los dos avisos salen con la hora de la finalización y los insumos viajan también en ATENCION_FINALIZADA.
    expect(filas.map((f) => f.sobre.ocurridoEn)).toEqual([
      '2026-12-01T23:40:00-05:00',
      '2026-12-01T23:40:00-05:00',
    ]);
    expect(
      (avisos('ATENCION_FINALIZADA')[0].sobre.datos as any).insumos.map((i: any) => i.lineaId),
    ).toEqual([v1, v2]);
  });

  it('La autorización de recordatorios del tutor viaja en el aviso (si es true, M2 programa el recordatorio)', async () => {
    const tutorId = await tutorNuevo({
      aceptaRecordatorios: true,
      email: undefined,
      telefono: undefined,
    });
    const mascotaId = await mascotaNueva(tutorId);
    const a = await atencionConServicio({}, mascotaId);
    await agregarInsumo(dra(), a.atencionId, vacuna()).expect(201);
    await finalizar(dra(), a.atencionId, await version(a.atencionId)).expect(200);
    expect((avisos('VACUNA_APLICADA')[0].sobre.datos as any).tutor).toEqual({
      tutorId,
      nombre: 'Ana Pérez',
      email: null,
      telefono: null,
      aceptaRecordatorios: true,
    });
  });

  it('NFR-001 y SC-001: toda vacuna aplicada tiene lote y dosis, en la fila y en el aviso', async () => {
    const a = await atencionConServicio();
    await agregarInsumo(dra(), a.atencionId, vacuna()).expect(201);
    await agregarInsumo(dra(), a.atencionId, vacuna({ dosisCodigo: 'REFUERZO_FINAL' })).expect(201);
    await finalizar(dra(), a.atencionId, await version(a.atencionId)).expect(200);
    expect(m1.dobles.vacunas.vacunas).toHaveLength(2);
    for (const v of m1.dobles.vacunas.vacunas) {
      expect(v.loteId).toMatch(/^[0-9a-f-]{36}$/);
      expect(v.codigoLote).not.toBe('');
      expect(v.dosisCodigo).not.toBe('');
      expect(v.dosisNombre).not.toBe('');
    }
    for (const f of avisos('VACUNA_APLICADA')) {
      const vacuna = (f.sobre.datos as any).vacuna;
      expect(
        [vacuna.loteId, vacuna.codigoLote, vacuna.dosisCodigo, vacuna.dosisNombre].every(
          (x) => !!x,
        ),
      ).toBe(true);
    }
  });

  it('SC-002: cada vacuna aplicada envía su aviso (tantas filas de vacuna aplicada como avisos)', async () => {
    const a = await atencionConServicio();
    for (let i = 0; i < 3; i++) await agregarInsumo(dra(), a.atencionId, vacuna()).expect(201);
    await finalizar(dra(), a.atencionId, await version(a.atencionId)).expect(200);
    expect(m1.dobles.vacunas.vacunas).toHaveLength(3);
    expect(avisos('VACUNA_APLICADA')).toHaveLength(3);
  });

  it('Una vacuna con existencia insuficiente también se aplica (advertencia, no bloqueo) y genera su aviso', async () => {
    const a = await atencionConServicio();
    const res = await agregarInsumo(
      dra(),
      a.atencionId,
      vacuna({ loteId: LOTE_VACUNA_AGOTADO }),
    ).expect(201);
    expect(res.body.advertencias).toEqual(['EXISTENCIA_INSUFICIENTE']);
    await finalizar(dra(), a.atencionId, await version(a.atencionId)).expect(200);
    expect(avisos('VACUNA_APLICADA')).toHaveLength(1);
  });

  it('Descartar el borrador no crea vacunas aplicadas ni avisos', async () => {
    const a = await atencionConServicio();
    await agregarInsumo(dra(), a.atencionId, vacuna()).expect(201);
    await como(dra(), request(m1.url).delete(`/api/atenciones/${a.atencionId}`)).expect(204);
    expect(m1.dobles.vacunas.vacunas).toEqual([]);
    expect(m1.dobles.outbox.filas).toEqual([]);
    expect(m1.dobles.atenciones.insumosDeAtencion).toEqual([]);
  });

  it('Atomicidad: si el aviso o la vacuna aplicada fallan, no se finaliza nada (ni ATENCION_FINALIZADA ni la otra vacuna), y al reintentar sale todo', async () => {
    const a = await atencionConServicio();
    await agregarInsumo(dra(), a.atencionId, vacuna()).expect(201);
    await agregarInsumo(dra(), a.atencionId, vacuna({ loteId: LOTE_VACUNA_CORTO })).expect(201);
    const v = await version(a.atencionId);

    m1.dobles.vacunas.falloAlAgregar = new Error('base caída');
    const falla = await finalizar(dra(), a.atencionId, v);
    expect(falla.status).not.toBe(200);
    expect(falla.status).toBeLessThan(600);
    m1.dobles.vacunas.falloAlAgregar = null;
    expect(m1.dobles.vacunas.vacunas).toEqual([]);
    expect(m1.dobles.outbox.filas).toEqual([]);
    expect((await ver(dra(), a.atencionId).expect(200)).body).toMatchObject({
      estado: 'BORRADOR',
      servicios: [expect.objectContaining({ precioBase: null })],
    });

    // Falla el outbox con la primera vacuna ya creada: también se revierte la vacuna aplicada.
    m1.dobles.outbox.falloAlAgregar = new Error('outbox caído');
    expect((await finalizar(dra(), a.atencionId, v)).status).not.toBe(200);
    m1.dobles.outbox.falloAlAgregar = null;
    expect(m1.dobles.vacunas.vacunas).toEqual([]);
    expect(m1.dobles.outbox.filas).toEqual([]);

    await finalizar(dra(), a.atencionId, v).expect(200);
    expect(m1.dobles.vacunas.vacunas).toHaveLength(2);
    expect(avisos('VACUNA_APLICADA')).toHaveLength(2);
    expect(avisos('ATENCION_FINALIZADA')).toHaveLength(1);
  });

  it('Si la dosis de una vacuna ya no está en el esquema al finalizar (dato inconsistente), la finalización se rechaza y no cambia nada', async () => {
    const a = await atencionConServicio();
    await agregarInsumo(dra(), a.atencionId, vacuna()).expect(201);
    // Se fuerza el dato inconsistente con el acceso a datos: una línea con una dosis que no existe.
    m1.dobles.atenciones.insumosDeAtencion = m1.dobles.atenciones.insumosDeAtencion.map(
      (l) => ({ ...l, dosisCodigo: 'FANTASMA' }) as typeof l,
    );
    const res = await finalizar(dra(), a.atencionId, await version(a.atencionId));
    expect(res.status).toBe(409);
    expect(res.body.codigoError).toBe('DOSIS_NO_CORRESPONDE');
    expect(m1.dobles.outbox.filas).toEqual([]);
    expect(m1.dobles.vacunas.vacunas).toEqual([]);
  });
});

describe('Quién puede y cuándo', () => {
  it('Solo el veterinario autor agrega y quita líneas: otro rol es PROHIBIDO y otro veterinario es NO_ES_AUTOR', async () => {
    const a = await atencionConServicio();
    const servicio = await servicioNuevo();
    const insumo = {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    };
    for (const token of [recepcion(), admin(), tokenDe(['CAJERO'])]) {
      const intentos = [
        agregarServicio(token, a.atencionId, { servicioId: servicio.servicioId, cantidad: 1 }),
        quitarServicio(token, a.atencionId, a.lineaServicioId),
        agregarInsumo(token, a.atencionId, insumo),
        quitarInsumo(token, a.atencionId, a.lineaServicioId),
      ];
      for (const intento of intentos) {
        const res = await intento.expect(403);
        expect(res.body.codigoError).toBe('PROHIBIDO');
      }
    }
    const lineaInsumo = (await agregarInsumo(dra(), a.atencionId, insumo).expect(201)).body.lineaId;
    for (const intento of [
      agregarServicio(colega(), a.atencionId, { servicioId: servicio.servicioId, cantidad: 1 }),
      quitarServicio(colega(), a.atencionId, a.lineaServicioId),
      agregarInsumo(colega(), a.atencionId, insumo),
      quitarInsumo(colega(), a.atencionId, lineaInsumo),
    ]) {
      const res = await intento.expect(403);
      expect(res.body).toMatchObject({ codigoError: 'NO_ES_AUTOR', mensaje: MENSAJE_NO_ES_AUTOR });
    }
    const detalle = (await ver(dra(), a.atencionId).expect(200)).body;
    expect(detalle.servicios).toHaveLength(1);
    expect(detalle.insumos).toHaveLength(1);
    // Solo el autor llamó a Farmacia (una vez): los demás se rechazan antes de consultarla.
    expect(m1.farmacia.llamadas).toHaveLength(1);
  });

  it('Una atención finalizada no se edita: ATENCION_NO_EDITABLE al agregar o quitar (antes de NO_ES_AUTOR y sin llamar a Farmacia)', async () => {
    const a = await atencionConServicio();
    const lineaInsumo = (
      await agregarInsumo(dra(), a.atencionId, {
        productoId: PRODUCTO_MELOXICAM,
        loteId: LOTE_MELOXICAM,
        cantidad: '1',
      }).expect(201)
    ).body.lineaId;
    await finalizar(dra(), a.atencionId, await version(a.atencionId)).expect(200);
    m1.farmacia.llamadas = [];
    const servicio = await servicioNuevo();
    for (const token of [dra(), colega()]) {
      for (const intento of [
        agregarServicio(token, a.atencionId, { servicioId: servicio.servicioId, cantidad: 1 }),
        quitarServicio(token, a.atencionId, a.lineaServicioId),
        agregarInsumo(token, a.atencionId, {
          productoId: PRODUCTO_MELOXICAM,
          loteId: LOTE_MELOXICAM,
          cantidad: '1',
        }),
        quitarInsumo(token, a.atencionId, lineaInsumo),
      ]) {
        const res = await intento.expect(409);
        expect(res.body).toMatchObject({
          codigoError: 'ATENCION_NO_EDITABLE',
          mensaje: MENSAJE_NO_EDITABLE,
        });
      }
    }
    expect(m1.farmacia.llamadas).toEqual([]);
    const detalle = (await ver(dra(), a.atencionId).expect(200)).body;
    expect(detalle.servicios).toHaveLength(1);
    expect(detalle.insumos).toHaveLength(1);
  });

  it('Una atención inexistente o de otra clínica es ATENCION_NO_ENCONTRADA', async () => {
    const a = await atencionNueva();
    const servicio = await servicioNuevo();
    const deOtraClinica = tokenDe(['VETERINARIO'], CLINICA_B);
    for (const [token, id] of [
      [dra(), ID_INEXISTENTE],
      [dra(), 'no-es-uuid'],
      [deOtraClinica, a.atencionId],
    ] as const) {
      for (const intento of [
        agregarServicio(token, id, { servicioId: servicio.servicioId, cantidad: 1 }),
        quitarServicio(token, id, ID_INEXISTENTE),
        agregarInsumo(token, id, {
          productoId: PRODUCTO_MELOXICAM,
          loteId: LOTE_MELOXICAM,
          cantidad: '1',
        }),
        quitarInsumo(token, id, ID_INEXISTENTE),
      ]) {
        const res = await intento.expect(404);
        expect(res.body.codigoError).toBe('ATENCION_NO_ENCONTRADA');
      }
    }
  });

  it('Agregar un insumo exige la sede activa (X-Sede-Id) y la de un token ajeno es SEDE_NO_PERMITIDA; los servicios no la piden', async () => {
    const a = await atencionNueva();
    const cuerpo = { productoId: PRODUCTO_MELOXICAM, loteId: LOTE_MELOXICAM, cantidad: '1' };
    const sinSede = await agregarInsumo(dra(), a.atencionId, cuerpo, null).expect(403);
    expect(sinSede.body.codigoError).toBe('SEDE_NO_PERMITIDA');
    const ajena = await agregarInsumo(dra(), a.atencionId, cuerpo, SEDE_2).expect(403);
    expect(ajena.body.codigoError).toBe('SEDE_NO_PERMITIDA');
    const servicio = await servicioNuevo();
    await agregarServicio(dra(), a.atencionId, {
      servicioId: servicio.servicioId,
      cantidad: 1,
    }).expect(201);
    expect(m1.farmacia.llamadas).toEqual([]);
  });

  it('Sin token es NO_AUTENTICADO', async () => {
    for (const r of [
      request(m1.url).post(`/api/atenciones/${ID_INEXISTENTE}/servicios`),
      request(m1.url).delete(`/api/atenciones/${ID_INEXISTENTE}/servicios/${ID_INEXISTENTE}`),
      request(m1.url).post(`/api/atenciones/${ID_INEXISTENTE}/insumos`),
      request(m1.url).delete(`/api/atenciones/${ID_INEXISTENTE}/insumos/${ID_INEXISTENTE}`),
    ]) {
      const res = await r.expect(401);
      expect(res.body.codigoError).toBe('NO_AUTENTICADO');
    }
  });

  it('Una atención que se finaliza entre la consulta a Farmacia y el guardado de la línea no recibe la línea (ATENCION_NO_EDITABLE)', async () => {
    const a = await atencionConServicio();
    const v = await version(a.atencionId);
    // Farmacia responde, pero justo antes de guardar la línea otra petición finaliza la atención.
    m1.farmacia.forzar = (req, res) => {
      const producto = m1.farmacia.productos.find((p) => req.url?.endsWith(p.productoId));
      void finalizar(dra(), a.atencionId, v).then(() => {
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(producto));
      });
    };
    const res = await agregarInsumo(dra(), a.atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    }).expect(409);
    expect(res.body.codigoError).toBe('ATENCION_NO_EDITABLE');
    m1.farmacia.forzar = undefined;
    expect((await ver(dra(), a.atencionId).expect(200)).body).toMatchObject({
      estado: 'FINALIZADA',
      insumos: [],
    });
    expect((avisos('ATENCION_FINALIZADA')[0].sobre.datos as any).insumos).toEqual([]);
  });

  it('Una atención que otra petición finaliza justo antes de que esta tome el bloqueo no se finaliza dos veces: ATENCION_NO_EDITABLE y ningún aviso', async () => {
    const a = await atencionConServicio();
    await agregarInsumo(dra(), a.atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1',
    }).expect(201);
    const v = await version(a.atencionId);
    // Otra transacción la deja finalizada entre la lectura de la atención y el bloqueo de su fila.
    m1.dobles.atenciones.antesDeBloquear = () => {
      const actual = m1.dobles.atenciones.atenciones.get(a.atencionId)!;
      m1.dobles.atenciones.atenciones.set(
        a.atencionId,
        Object.assign(Object.create(Object.getPrototypeOf(actual)), actual, {
          estado: 'FINALIZADA',
        }),
      );
    };
    const res = await finalizar(dra(), a.atencionId, v);
    expect(res.status).toBe(409);
    expect(res.body.codigoError).toBe('ATENCION_NO_EDITABLE');
    expect(m1.dobles.vacunas.vacunas).toEqual([]);
    expect(m1.dobles.outbox.filas).toEqual([]);
  });
});

// Tramo de integración: M3 rechaza el aviso completo si una línea pasa de los topes de
// `docs/contratos-integracion.md` (cantidad 99999999.99; precio y total 9999999999.99). M1 los aplica al
// agregar la línea (y, en un servicio, otra vez al congelar el precio al finalizar). Límite exacto del
// total: 3 x 3333333333.33 = 9999999999.99.
describe('Topes de las líneas que consume Facturación (tramo de integración)', () => {
  const MENSAJE_TOTAL =
    'El total de la línea (cantidad por precio) no puede pasar de 9999999999.99';

  it.each([100_000_000, 0])(
    'indica el rango de la cantidad del servicio para %i',
    async (cantidad) => {
      const { atencionId } = await atencionNueva();
      const { servicioId } = await servicioNuevo({ precioBase: '0' });
      const res = await agregarServicio(dra(), atencionId, { servicioId, cantidad }).expect(400);
      expect(res.body).toMatchObject({
        codigoError: 'DATOS_INVALIDOS',
        detalles: [{ campo: 'cantidad', problema: 'Debe ser un número entero de 1 a 99999999' }],
      });
    },
  );

  it('Servicio: la cantidad llega hasta 99999999 y 100000000 es DATOS_INVALIDOS en cantidad', async () => {
    const { atencionId } = await atencionNueva();
    const gratis = await servicioNuevo({ precioBase: '0' });
    const res = await agregarServicio(dra(), atencionId, {
      servicioId: gratis.servicioId,
      cantidad: 100_000_000,
    }).expect(400);
    expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(res.body.detalles?.[0]?.campo).toBe('cantidad');
    await agregarServicio(dra(), atencionId, {
      servicioId: gratis.servicioId,
      cantidad: 99_999_999,
    }).expect(201);
  });

  it('Servicio: el total (cantidad por precio) de 9999999999.99 exactos pasa y un centavo más por unidad es DATOS_INVALIDOS sin guardar nada', async () => {
    const { atencionId } = await atencionNueva();
    const justo = await servicioNuevo({ precioBase: '3333333333.33' });
    const pasado = await servicioNuevo({ precioBase: '3333333333.34' });
    const res = await agregarServicio(dra(), atencionId, {
      servicioId: pasado.servicioId,
      cantidad: 3,
    }).expect(400);
    expect(res.body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'cantidad', problema: MENSAJE_TOTAL }],
    });
    expect((await ver(dra(), atencionId).expect(200)).body.servicios).toEqual([]);
    await agregarServicio(dra(), atencionId, {
      servicioId: justo.servicioId,
      cantidad: 3,
    }).expect(201);
    await agregarServicio(dra(), atencionId, {
      servicioId: justo.servicioId,
      cantidad: 4,
    }).expect(400);
    expect((await ver(dra(), atencionId).expect(200)).body.servicios).toHaveLength(1);
  });

  it('Servicio: el tope usa el precio del tamaño de la mascota', async () => {
    const { atencionId } = await atencionNueva();
    const porTamano = await servicioNuevo({
      precioBase: '1000',
      preciosPorTamano: { MEDIANO: '3333333333.34' },
    });
    await agregarServicio(dra(), atencionId, {
      servicioId: porTamano.servicioId,
      cantidad: 3,
    }).expect(400);
    const pequeno = await mascotaNueva(await tutorNuevo(), { nombre: 'Toby', tamano: 'PEQUENO' });
    const otra = await atencionNueva({}, pequeno);
    await agregarServicio(dra(), otra.atencionId, {
      servicioId: porTamano.servicioId,
      cantidad: 3,
    }).expect(201);
  });

  it('Servicio: si el precio sube después de agregar la línea y el total pasa el tope, finalizar es DATOS_INVALIDOS y la atención sigue en borrador; al quitar la línea se finaliza', async () => {
    const { atencionId } = await atencionNueva();
    const caro = await servicioNuevo({ precioBase: '3333333333.33' });
    const normal = await servicioNuevo();
    const linea = (
      await agregarServicio(dra(), atencionId, { servicioId: caro.servicioId, cantidad: 3 }).expect(
        201,
      )
    ).body.lineaId;
    await agregarServicio(dra(), atencionId, { servicioId: normal.servicioId, cantidad: 1 }).expect(
      201,
    );
    await cambiarPrecio(caro, '3333333333.34');

    const res = await finalizar(dra(), atencionId, 1).expect(400);
    expect(res.body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'servicios', problema: MENSAJE_TOTAL }],
    });
    const borrador = (await ver(dra(), atencionId).expect(200)).body;
    expect(borrador.estado).toBe('BORRADOR');
    expect(borrador.servicios.map((l: any) => l.precioBase)).toEqual([null, null]);
    expect(avisos('ATENCION_FINALIZADA')).toEqual([]);

    await quitarServicio(dra(), atencionId, linea).expect(204);
    await finalizar(dra(), atencionId, 1).expect(200);
    expect(avisos('ATENCION_FINALIZADA')).toHaveLength(1);
  });

  it('Insumo: la cantidad llega hasta 99999999.99 y 100000000.00 es DATOS_INVALIDOS', async () => {
    const { atencionId } = await atencionNueva();
    m1.farmacia.productos = [meloxicam({ precioBase: '0.00' })];
    const base = { productoId: PRODUCTO_MELOXICAM, loteId: LOTE_MELOXICAM };
    const res = await agregarInsumo(dra(), atencionId, {
      ...base,
      cantidad: '100000000.00',
    }).expect(400);
    expect(res.body.detalles?.[0]?.campo).toBe('cantidad');
    await agregarInsumo(dra(), atencionId, { ...base, cantidad: '99999999.99' }).expect(201);
  });

  it('Insumo: el precio unitario tiene su propio tope incluso con media unidad', async () => {
    const { atencionId } = await atencionNueva();
    const base = { productoId: PRODUCTO_MELOXICAM, loteId: LOTE_MELOXICAM, cantidad: '0.50' };
    m1.farmacia.productos = [meloxicam({ precioBase: '10000000000.00' })];
    const res = await agregarInsumo(dra(), atencionId, base).expect(400);
    expect(res.body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      detalles: [
        { campo: 'precioBase', problema: 'El precio unitario no puede pasar de 9999999999.99' },
      ],
    });
    expect((await ver(dra(), atencionId).expect(200)).body.insumos).toEqual([]);
    m1.farmacia.productos = [meloxicam({ precioBase: '9999999999.99' })];
    await agregarInsumo(dra(), atencionId, base).expect(201);
  });

  it('Rechaza un centavo sobre el total máximo de un servicio y de un insumo', async () => {
    const { atencionId } = await atencionNueva();
    const precioBase = '5000000000.00';
    const { servicioId } = await servicioNuevo({ precioBase });
    m1.farmacia.productos = [meloxicam({ precioBase })];
    const rechazo = {
      codigoError: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'cantidad', problema: MENSAJE_TOTAL }],
    };
    const servicio = await agregarServicio(dra(), atencionId, { servicioId, cantidad: 2 }).expect(
      400,
    );
    expect(servicio.body).toMatchObject(rechazo);
    const insumo = await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '2.00',
    }).expect(400);
    expect(insumo.body).toMatchObject(rechazo);
    expect((await ver(dra(), atencionId).expect(200)).body).toMatchObject({
      servicios: [],
      insumos: [],
    });
  });

  it('Un borrador anterior con cantidad o total fuera de tope no publica la atención', async () => {
    const { atencionId } = await atencionNueva();
    const { servicioId } = await servicioNuevo({ precioBase: '0.00' });
    await agregarServicio(dra(), atencionId, { servicioId, cantidad: 1 }).expect(201);
    m1.farmacia.productos = [meloxicam({ precioBase: '5000000000.00' })];
    await agregarInsumo(dra(), atencionId, {
      productoId: PRODUCTO_MELOXICAM,
      loteId: LOTE_MELOXICAM,
      cantidad: '1.00',
    }).expect(201);
    // Simula líneas que se podían guardar antes de aplicar los topes de Facturación.
    const { serviciosDeAtencion, insumosDeAtencion } = m1.dobles.atenciones;
    Object.assign(serviciosDeAtencion[0], { cantidad: 100_000_000 });
    const servicio = await finalizar(dra(), atencionId, 1).expect(400);
    expect(servicio.body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'servicios' }],
    });
    Object.assign(serviciosDeAtencion[0], { cantidad: 1 });
    Object.assign(insumosDeAtencion[0], { cantidad: '2.00' });
    const insumo = await finalizar(dra(), atencionId, 1).expect(400);
    expect(insumo.body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'insumos' }],
    });
    expect((await ver(dra(), atencionId).expect(200)).body.estado).toBe('BORRADOR');
    expect(avisos('ATENCION_FINALIZADA')).toHaveLength(0);
  });

  it('Insumo: el total de 9999999999.99 exactos pasa y un centavo más por unidad es DATOS_INVALIDOS sin guardar nada', async () => {
    const { atencionId } = await atencionNueva();
    const base = { productoId: PRODUCTO_MELOXICAM, loteId: LOTE_MELOXICAM, cantidad: '3' };
    m1.farmacia.productos = [meloxicam({ precioBase: '3333333333.34' })];
    const res = await agregarInsumo(dra(), atencionId, base).expect(400);
    expect(res.body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'cantidad', problema: MENSAJE_TOTAL }],
    });
    expect((await ver(dra(), atencionId).expect(200)).body.insumos).toEqual([]);
    m1.farmacia.productos = [meloxicam({ precioBase: '3333333333.33' })];
    await agregarInsumo(dra(), atencionId, base).expect(201);
    expect((await ver(dra(), atencionId).expect(200)).body.insumos).toHaveLength(1);
  });
});

describe('OpenAPI', () => {
  it('Los 4 endpoints están documentados con su rol, la sede activa y sus errores', async () => {
    const doc = (await request(m1.url).get('/docs-json').expect(200)).body;
    const base = '/api/atenciones/{atencionId}';
    const rutas = [
      [`${base}/servicios`, 'post'],
      [`${base}/servicios/{lineaId}`, 'delete'],
      [`${base}/insumos`, 'post'],
      [`${base}/insumos/{lineaId}`, 'delete'],
    ] as const;
    for (const [ruta, metodo] of rutas) {
      const operacion = doc.paths[ruta]?.[metodo];
      expect(operacion).toBeDefined();
      expect(operacion.description).toContain('VETERINARIO');
      expect(Object.keys(operacion.responses)).toEqual(
        expect.arrayContaining([metodo === 'post' ? '201' : '204', '401', '403', '404', '409']),
      );
    }
    const insumo = doc.paths[`${base}/insumos`].post;
    expect(insumo.parameters.map((p: any) => p.name)).toContain('X-Sede-Id');
    expect(insumo.responses['424']).toBeDefined();
    expect(insumo.description).toContain('EXISTENCIA_INSUFICIENTE');
    expect(insumo.description).toContain('FARMACIA_NO_DISPONIBLE');
  });
});
