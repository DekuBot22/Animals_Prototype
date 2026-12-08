// Feature M4-009
// Dispensar receta, de punta a punta: la app de M4 con los módulos REALES de catálogo, inventario y
// dispensación (controllers, casos de uso, guards RS256, guard de sede) y el acceso a datos en memoria con
// rollback real. Las recetas llegan por el consumidor REAL de `RECETA_EMITIDA` (M4-008); los lotes se
// siembran en el almacén; el aviso `PRODUCTOS_DISPENSADOS` se lee del outbox (con el sobre real que arma
// `FabricaSobres`). Reloj fijo (2026-12-04 10:30 en Bogotá): nada depende de la hora de la corrida.
// Cada escenario, caso límite, FR, BR, NFR y SC de la spec lleva su nombre.
import request from 'supertest';
import { Producto } from '../../src/domain/model/catalogo/producto';
import { construirSobre } from '../../src/domain/model/shared/sobre-evento';
import { crearAppDispensacion, type AppDispensacion } from '../support/app-dispensacion';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { datosDeReceta, itemDeReceta } from '../support/receta-emitida';
import { claimsBase, firmarToken, SEDE_1, SEDE_2, USUARIO_1 } from '../support/tokens';

const MENSAJE_VENCIDA = 'La receta venció; el veterinario debe emitir una nueva.';
const MENSAJE_EXCEDE = 'La cantidad supera lo pendiente por dispensar.';
const MENSAJE_COMPLETA = 'La receta ya se dispensó completa.';
const MENSAJE_NO_DISPENSABLE = 'El ítem no está en el catálogo de la farmacia (se compra afuera).';
const MENSAJE_ITEM = 'El ítem no pertenece a la receta.';
const MENSAJE_RECETA = 'La receta no existe.';
const MENSAJE_LOTE = 'El lote no pertenece al producto, no está en la sede o está vencido.';
const MENSAJE_CANTIDAD = 'La cantidad debe ser > 0 con máximo 2 decimales.';
const MENSAJE_DATOS = 'Uno o más datos no cumplen las reglas; revise los campos marcados.';
const MENSAJE_SEDE = 'No tiene acceso a la sede seleccionada.';
const MENSAJE_PROHIBIDO =
  'El rol del usuario no permite esta operación o el recurso no le corresponde.';

jest.setTimeout(30000);
let m4: AppDispensacion;
let contador = 0;
const nuevoUuid = () => `ee900000-0000-4000-8000-${String(++contador).padStart(12, '0')}`;
const nuevaClinica = () => `d9d9d9d9-0000-4000-8000-${String(++contador).padStart(12, '0')}`;
let consecutivo = 0;
const nuevoCodigo = () => `RX-${String(100000 + ++consecutivo)}`;

const tokenDe = (roles: string[], clinicaId: string, sedes = [SEDE_1, SEDE_2]) =>
  firmarToken(m4.par, claimsBase({ roles, clinicaId, sedes, sub: USUARIO_1 }));
const como = (token: string, r: request.Test, sede: string | null = SEDE_1) => {
  r.set('Authorization', `Bearer ${token}`);
  return sede ? r.set('X-Sede-Id', sede) : r;
};

interface Escenario {
  clinicaId: string;
  auxiliar: string;
  administrador: string;
  cajero: string;
  /** Medicamento (maneja lote), precio 1200, impuesto EXCLUIDO. */
  amoxicilina: string;
  /** Insumo (no maneja lote), precio 500, impuesto GENERAL. */
  gasas: string;
}

const productoDe = (
  id: string,
  clinicaId: string,
  categoria: 'MEDICAMENTO' | 'INSUMO',
  precioBase: string,
  categoriaImpuesto: 'EXCLUIDO' | 'GENERAL' = 'EXCLUIDO',
) =>
  Producto.crear(
    {
      id,
      clinicaId,
      codigo: `P-${id.slice(-6)}`,
      nombre: categoria === 'MEDICAMENTO' ? 'Amoxicilina 250 mg tabletas' : 'Gasas estériles',
      presentacion: 'Caja',
      categoria,
      unidad: categoria === 'MEDICAMENTO' ? 'TABLETA' : 'UNIDAD',
      facturableEnAtencion: true,
      precioBase,
      categoriaImpuesto,
    },
    new Date('2026-12-04T15:30:00Z'),
  );

/** Una clínica nueva con su amoxicilina y sus gasas en el catálogo. */
function escenario(): Escenario {
  const clinicaId = nuevaClinica();
  const amoxicilina = nuevoUuid();
  const gasas = nuevoUuid();
  m4.productos.productos.set(
    amoxicilina,
    productoDe(amoxicilina, clinicaId, 'MEDICAMENTO', '1200'),
  );
  m4.productos.productos.set(gasas, productoDe(gasas, clinicaId, 'INSUMO', '500', 'GENERAL'));
  return {
    clinicaId,
    auxiliar: tokenDe(['AUX_FARMACIA'], clinicaId),
    administrador: tokenDe(['ADMIN_CLINICA'], clinicaId),
    cajero: tokenDe(['CAJERO'], clinicaId),
    amoxicilina,
    gasas,
  };
}

const sembrar = (
  e: Escenario,
  codigoLote: string,
  fechaVencimiento: string | null,
  cantidadDisponible: string,
  opciones: { sedeId?: string; productoId?: string; clinicaId?: string } = {},
) =>
  m4.inventario.sembrarLote({
    id: nuevoUuid(),
    clinicaId: opciones.clinicaId ?? e.clinicaId,
    sedeId: opciones.sedeId ?? SEDE_1,
    productoId: opciones.productoId ?? e.amoxicilina,
    codigoLote,
    fechaVencimiento,
    cantidadDisponible,
  });
const saldoDe = (loteId: string) => {
  const v = m4.inventario.lotes.get(loteId)?.cantidadDisponible;
  return v === undefined ? undefined : Number(v).toFixed(2);
};

interface Sembrada {
  recetaId: string;
  /** `itemId` de M1 de cada ítem, en el orden recibido. */
  itemIds: string[];
}

/** La receta llega por el consumidor real de M4-008 (identificadores propios para cada una). */
async function sembrarReceta(
  e: Escenario,
  items: Array<{ productoId: string | null; cantidad: string; itemId?: string }>,
  cambios: Record<string, unknown> = {},
): Promise<Sembrada> {
  const recetaId = nuevoUuid();
  const itemIds = items.map((i) => i.itemId ?? nuevoUuid());
  const datos = datosDeReceta({
    recetaId,
    codigo: nuevoCodigo(),
    items: items.map((i, n) =>
      itemDeReceta({ itemId: itemIds[n], productoId: i.productoId, cantidad: i.cantidad }),
    ),
    ...cambios,
  });
  const sobre = construirSobre({
    tipoEvento: 'RECETA_EMITIDA',
    moduloOrigen: 'PACIENTES',
    clinicaId: e.clinicaId,
    zonaHoraria: 'America/Bogota',
    correlacionId: nuevoUuid(),
    ocurridoEn: new Date('2026-12-04T15:20:00Z'),
    eventoId: nuevoUuid(),
    datos,
  });
  const canal = new CanalFalso();
  await m4.consumidor.manejarMensaje(canal as never, mensajeFalso(sobre) as never);
  expect(canal.publicaciones).toHaveLength(0);
  return { recetaId, itemIds };
}

const dispensar = (
  token: string,
  recetaId: string,
  cuerpo: unknown,
  sede: string | null = SEDE_1,
) =>
  como(
    token,
    request(m4.url).post(`/api/recetas-por-dispensar/${recetaId}/dispensaciones`),
    sede,
  ).send(cuerpo as object);
const detalle = (token: string, recetaId: string, sede: string | null = SEDE_1) =>
  como(token, request(m4.url).get(`/api/recetas-por-dispensar/${recetaId}`), sede);
const listar = (token: string, consulta = '', sede: string | null = null) =>
  como(token, request(m4.url).get(`/api/recetas-por-dispensar${consulta}`), sede);
const linea = (itemId: string, loteId: string | null, cantidad: string) =>
  loteId === null ? { itemId, cantidad } : { itemId, loteId, cantidad };

const avisos = (clinicaId: string) =>
  m4.outbox.filas.filter((f) => f.sobre.clinicaId === clinicaId);
const movimientosDe = (clinicaId: string, productoId?: string) =>
  m4.inventario.movimientos.filter(
    (m) => m.clinicaId === clinicaId && (!productoId || m.productoId === productoId),
  );
const estadoDe = (recetaId: string) => m4.recetas.recetas.get(recetaId)?.estado;
const pendienteDe = (recetaId: string, n = 0) => m4.recetas.itemsDe(recetaId)[n].cantidadPendiente;

beforeAll(async () => {
  m4 = await crearAppDispensacion();
});
afterAll(async () => {
  await m4.app.close();
});

describe('M4-009 · Dispensar receta (e2e) · escenarios de la spec', () => {
  it('Escenario «Dispensar»: RX con 14 tabletas, se entregan 14 del lote que vence primero: queda «Dispensada», se descuenta el lote y se avisa con precio 1.200', async () => {
    const e = escenario();
    const primero = sembrar(e, 'AMX0925', '2027-03-31', '20');
    const segundo = sembrar(e, 'AMX1226', '2027-09-30', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);

    const r = await dispensar(e.auxiliar, recetaId, {
      items: [linea(itemIds[0], primero.id, '14')],
    });

    expect(r.status).toBe(201);
    expect(r.body).toEqual({
      dispensacionId: expect.any(String),
      estadoReceta: 'DISPENSADA',
      advertencias: [],
    });
    expect(estadoDe(recetaId)).toBe('DISPENSADA');
    expect(pendienteDe(recetaId)).toBe('0.00');
    expect(saldoDe(primero.id)).toBe('6.00');
    expect(saldoDe(segundo.id)).toBe('20.00');
    const [mov] = movimientosDe(e.clinicaId, e.amoxicilina);
    expect(mov).toMatchObject({
      tipo: 'SALIDA_DISPENSACION',
      origenTipo: 'DISPENSACION',
      origenId: r.body.dispensacionId,
      cantidad: '-14.00',
      saldoLote: '6.00',
      loteId: primero.id,
      sedeId: SEDE_1,
      registradoPor: USUARIO_1,
    });
    const [aviso] = avisos(e.clinicaId);
    expect(aviso.routingKey).toBe('farmacia.productos.dispensados');
    expect(aviso.sobre).toMatchObject({
      tipoEvento: 'PRODUCTOS_DISPENSADOS',
      moduloOrigen: 'FARMACIA',
      clinicaId: e.clinicaId,
      zonaHoraria: 'America/Bogota',
      ocurridoEn: '2026-12-04T10:30:00-05:00',
    });
    expect(aviso.sobre.datos).toMatchObject({
      dispensacionId: r.body.dispensacionId,
      recetaId,
      sedeId: SEDE_1,
      dispensadaEn: '2026-12-04T10:30:00-05:00',
      mascota: { nombre: 'Luna' },
      tutor: { nombre: 'Ana Pérez', tipoDocumento: 'CC', numeroDocumento: '1082345678' },
      items: [
        {
          productoId: e.amoxicilina,
          nombre: 'Amoxicilina 250 mg tabletas',
          loteId: primero.id,
          codigoLote: 'AMX0925',
          cantidad: '14.00',
          unidad: 'TABLETA',
          precioBase: '1200.00',
          categoriaImpuesto: 'EXCLUIDO',
        },
      ],
    });
  });

  it('Escenario «Parcial»: 14 tabletas recetadas y 10 en existencia, se entregan 10: queda «Parcial» con 4 pendientes', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '10');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);

    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '10')] });

    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ estadoReceta: 'PARCIAL', advertencias: [] });
    expect(estadoDe(recetaId)).toBe('PARCIAL');
    expect(pendienteDe(recetaId)).toBe('4.00');
    expect(saldoDe(lote.id)).toBe('0.00');
    const d = await detalle(e.auxiliar, recetaId);
    expect(d.body.receta.estado).toBe('PARCIAL');
    expect(d.body.items[0]).toMatchObject({
      cantidadPrescrita: '14.00',
      cantidadDispensada: '10.00',
      pendiente: '4.00',
    });
    expect(avisos(e.clinicaId)).toHaveLength(1);
  });

  it('Escenario «Dos lotes»: un lote con 6 y otro con 20, se entregan 14: se sugieren 6 del primero y 8 del segundo (FEFO) y se dispensa así', async () => {
    const e = escenario();
    const segundo = sembrar(e, 'AMX1226', '2027-09-30', '20');
    const primero = sembrar(e, 'AMX0925', '2027-03-31', '6');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);

    const d = await detalle(e.auxiliar, recetaId);
    expect(d.status).toBe(200);
    expect(d.body.items[0]).toMatchObject({
      itemId: itemIds[0],
      dispensable: true,
      manejaLote: true,
      pendiente: '14.00',
      sinCubrir: '0.00',
      lotesSugeridos: [
        {
          loteId: primero.id,
          codigoLote: 'AMX0925',
          fechaVencimiento: '2027-03-31',
          cantidad: '6.00',
          existencia: '6.00',
        },
        {
          loteId: segundo.id,
          codigoLote: 'AMX1226',
          fechaVencimiento: '2027-09-30',
          cantidad: '8.00',
          existencia: '20.00',
        },
      ],
    });

    const r = await dispensar(e.auxiliar, recetaId, {
      items: [linea(itemIds[0], primero.id, '6'), linea(itemIds[0], segundo.id, '8')],
    });
    expect(r.status).toBe(201);
    expect(r.body.estadoReceta).toBe('DISPENSADA');
    expect(saldoDe(primero.id)).toBe('0.00');
    expect(saldoDe(segundo.id)).toBe('12.00');
    const items = (
      avisos(e.clinicaId)[0].sobre.datos as {
        items: Array<{ codigoLote: string; cantidad: string }>;
      }
    ).items;
    expect(items.map((i) => [i.codigoLote, i.cantidad])).toEqual([
      ['AMX0925', '6.00'],
      ['AMX1226', '8.00'],
    ]);
    expect(new Set(items.map((i) => (i as { lineaId?: string }).lineaId)).size).toBe(2);
  });

  it('Escenario «Vencida»: una receta vencida se rechaza con «La receta venció; el veterinario debe emitir una nueva.» y no cambia nada', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '20');
    const { recetaId, itemIds } = await sembrarReceta(
      e,
      [{ productoId: e.amoxicilina, cantidad: '14' }],
      { venceEn: '2026-12-03' },
    );

    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '14')] });

    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ codigoError: 'RECETA_VENCIDA', mensaje: MENSAJE_VENCIDA });
    expect(saldoDe(lote.id)).toBe('20.00');
    expect(estadoDe(recetaId)).toBe('PENDIENTE');
    expect(avisos(e.clinicaId)).toHaveLength(0);
  });

  it('Escenario «Excede»: con 4 pendientes, entregar 5 se rechaza con «La cantidad supera lo pendiente por dispensar.»', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '10')] }).expect(
      201,
    );
    expect(pendienteDe(recetaId)).toBe('4.00');

    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '5')] });

    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({
      codigoError: 'CANTIDAD_EXCEDE_PENDIENTE',
      mensaje: MENSAJE_EXCEDE,
    });
    expect(saldoDe(lote.id)).toBe('10.00');
    expect(pendienteDe(recetaId)).toBe('4.00');
    expect(avisos(e.clinicaId)).toHaveLength(1);
  });

  it('Escenario «Excede» en varias líneas: lo que cuenta es la suma de las líneas del ítem', async () => {
    const e = escenario();
    const a = sembrar(e, 'AMX0925', '2027-03-31', '20');
    const b = sembrar(e, 'AMX1226', '2027-09-30', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    const r = await dispensar(e.auxiliar, recetaId, {
      items: [linea(itemIds[0], a.id, '8'), linea(itemIds[0], b.id, '7')],
    });
    expect(r.status).toBe(409);
    expect(r.body.codigoError).toBe('CANTIDAD_EXCEDE_PENDIENTE');
    expect(saldoDe(a.id)).toBe('20.00');
    expect(saldoDe(b.id)).toBe('20.00');
  });
});

describe('M4-009 · Dispensar receta (e2e) · casos límite', () => {
  it('Caso límite 1: un ítem que se compra afuera no se dispensa (ITEM_NO_DISPENSABLE, 409)', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
      { productoId: null, cantidad: '2' },
    ]);
    const r = await dispensar(e.auxiliar, recetaId, {
      items: [linea(itemIds[0], lote.id, '1'), linea(itemIds[1], lote.id, '1')],
    });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({
      codigoError: 'ITEM_NO_DISPENSABLE',
      mensaje: MENSAJE_NO_DISPENSABLE,
    });
    expect(saldoDe(lote.id)).toBe('20.00');
    expect(avisos(e.clinicaId)).toHaveLength(0);
    const d = await detalle(e.auxiliar, recetaId);
    expect(d.body.items[1]).toMatchObject({
      dispensable: false,
      seCompraAfuera: true,
      productoId: null,
      manejaLote: null,
      lotesSugeridos: [],
    });
  });

  it('Caso límite 1: un ítem que no es de la receta se rechaza (ITEM_NO_ENCONTRADO, 404), también el de otra receta', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '20');
    const una = await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '14' }]);
    const otra = await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '14' }]);
    for (const itemId of [nuevoUuid(), otra.itemIds[0]]) {
      const r = await dispensar(e.auxiliar, una.recetaId, { items: [linea(itemId, lote.id, '1')] });
      expect(r.status).toBe(404);
      expect(r.body).toMatchObject({ codigoError: 'ITEM_NO_ENCONTRADO', mensaje: MENSAJE_ITEM });
    }
    expect(saldoDe(lote.id)).toBe('20.00');
  });

  it('Caso límite 1: un lote de otro producto no sirve para el ítem (LOTE_NO_VALIDO, 409)', async () => {
    const e = escenario();
    const otroProducto = nuevoUuid();
    m4.productos.productos.set(
      otroProducto,
      productoDe(otroProducto, e.clinicaId, 'MEDICAMENTO', '900'),
    );
    const ajeno = sembrar(e, 'OTRO01', '2027-03-31', '20', { productoId: otroProducto });
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], ajeno.id, '1')] });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ codigoError: 'LOTE_NO_VALIDO', mensaje: MENSAJE_LOTE });
    expect(saldoDe(ajeno.id)).toBe('20.00');
  });

  it('Caso límite 2: si el lote no alcanza se entrega con advertencia y el lote queda negativo (FR-005)', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '5');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);

    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '8')] });

    expect(r.status).toBe(201);
    expect(r.body.advertencias).toEqual([
      { itemId: itemIds[0], loteId: lote.id, codigo: 'EXISTENCIA_INSUFICIENTE' },
    ]);
    expect(saldoDe(lote.id)).toBe('-3.00');
    expect(estadoDe(recetaId)).toBe('PARCIAL');
    expect(pendienteDe(recetaId)).toBe('6.00');
    expect(avisos(e.clinicaId)).toHaveLength(1);
  });

  it('Caso límite 2: con lo justo no hay advertencia (el lote queda en 0)', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '8');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '8')] });
    expect(r.status).toBe(201);
    expect(r.body.advertencias).toEqual([]);
    expect(saldoDe(lote.id)).toBe('0.00');
  });

  it('Caso límite 3 / SC-002: nunca se entrega de un lote vencido (LOTE_NO_VALIDO) y el lote no se mueve', async () => {
    const e = escenario();
    const vencido = sembrar(e, 'AMX0125', '2026-12-03', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    const r = await dispensar(e.auxiliar, recetaId, {
      items: [linea(itemIds[0], vencido.id, '14')],
    });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ codigoError: 'LOTE_NO_VALIDO', mensaje: MENSAJE_LOTE });
    expect(saldoDe(vencido.id)).toBe('20.00');
    expect(movimientosDe(e.clinicaId)).toHaveLength(0);
    expect(avisos(e.clinicaId)).toHaveLength(0);
    expect(estadoDe(recetaId)).toBe('PENDIENTE');
  });

  it('Caso límite 3: el día del vencimiento del lote todavía se entrega (como en M4-003 y M4-004)', async () => {
    const e = escenario();
    const hoy = sembrar(e, 'AMX1204', '2026-12-04', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], hoy.id, '14')] }).expect(201);
    expect(saldoDe(hoy.id)).toBe('6.00');
  });

  it('Caso límite 3: en la sugerencia el lote vencido y el técnico no aparecen; los lotes vigentes van en FEFO', async () => {
    const e = escenario();
    sembrar(e, 'AMX0125', '2026-12-03', '50');
    sembrar(e, 'SIN-LOTE', null, '99');
    const vigente = sembrar(e, 'AMX0925', '2027-03-31', '5');
    const { recetaId } = await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '14' }]);
    const d = await detalle(e.auxiliar, recetaId);
    expect(d.body.items[0].lotesSugeridos).toEqual([
      {
        loteId: vigente.id,
        codigoLote: 'AMX0925',
        fechaVencimiento: '2027-03-31',
        cantidad: '5.00',
        existencia: '5.00',
      },
    ]);
    expect(d.body.items[0].sinCubrir).toBe('9.00');
  });

  it('Caso límite 2 / FR-005: el detalle ofrece, después de los sugeridos, los lotes vigentes en 0 o negativos (nunca vencidos ni el técnico) y se entrega de uno en 0 con advertencia', async () => {
    const e = escenario();
    sembrar(e, 'AMX0125', '2026-12-03', '0');
    sembrar(e, 'SIN-LOTE', null, '-5');
    const agotado = sembrar(e, 'AMX0825', '2027-01-31', '0');
    const negativo = sembrar(e, 'AMX0725', '2027-02-28', '-2');
    const conSaldo = sembrar(e, 'AMX0925', '2027-03-31', '5');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);

    const d = await detalle(e.auxiliar, recetaId);

    expect(d.body.items[0].lotesSugeridos.map((l: { loteId: string }) => l.loteId)).toEqual([
      conSaldo.id,
    ]);
    expect(d.body.items[0].lotesSinExistencia).toEqual([
      {
        loteId: agotado.id,
        codigoLote: 'AMX0825',
        fechaVencimiento: '2027-01-31',
        existencia: '0.00',
      },
      {
        loteId: negativo.id,
        codigoLote: 'AMX0725',
        fechaVencimiento: '2027-02-28',
        existencia: '-2.00',
      },
    ]);

    const r = await dispensar(e.auxiliar, recetaId, {
      items: [linea(itemIds[0], agotado.id, '4')],
    });
    expect(r.status).toBe(201);
    expect(r.body.advertencias).toEqual([
      { itemId: itemIds[0], loteId: agotado.id, codigo: 'EXISTENCIA_INSUFICIENTE' },
    ]);
    expect(saldoDe(agotado.id)).toBe('-4.00');
  });

  it('Caso límite 3: el lote técnico no se puede elegir para un producto con lote (LOTE_NO_VALIDO)', async () => {
    const e = escenario();
    const tecnico = sembrar(e, 'SIN-LOTE', null, '99');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    const r = await dispensar(e.auxiliar, recetaId, {
      items: [linea(itemIds[0], tecnico.id, '1')],
    });
    expect(r.status).toBe(409);
    expect(r.body.codigoError).toBe('LOTE_NO_VALIDO');
    expect(saldoDe(tecnico.id)).toBe('99.00');
  });

  it('un lote de otra sede o de otra clínica no sirve (LOTE_NO_VALIDO)', async () => {
    const e = escenario();
    const otraSede = sembrar(e, 'AMX0925', '2027-03-31', '20', { sedeId: SEDE_2 });
    const otraClinica = escenario();
    const deOtra = sembrar(otraClinica, 'AMX0925', '2027-03-31', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    for (const lote of [otraSede, deOtra]) {
      const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '1')] });
      expect(r.status).toBe(409);
      expect(r.body.codigoError).toBe('LOTE_NO_VALIDO');
    }
    expect(saldoDe(otraSede.id)).toBe('20.00');
    expect(saldoDe(deOtra.id)).toBe('20.00');
  });

  it('un lote que no existe es LOTE_NO_VALIDO', async () => {
    const e = escenario();
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    const r = await dispensar(e.auxiliar, recetaId, {
      items: [linea(itemIds[0], nuevoUuid(), '1')],
    });
    expect(r.status).toBe(409);
    expect(r.body.codigoError).toBe('LOTE_NO_VALIDO');
  });
});

describe('M4-009 · Dispensar receta (e2e) · decisiones del orquestador', () => {
  it('decisión 1: un producto sin manejo de lote se dispensa sin lote, sale del lote técnico de la sede y el aviso lleva loteId y codigoLote en null', async () => {
    const e = escenario();
    const tecnico = sembrar(e, 'SIN-LOTE', null, '30', { productoId: e.gasas });
    const { recetaId, itemIds } = await sembrarReceta(e, [{ productoId: e.gasas, cantidad: '10' }]);

    const d = await detalle(e.auxiliar, recetaId);
    expect(d.body.items[0]).toMatchObject({ manejaLote: false, lotesSugeridos: [] });
    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], null, '10')] });

    expect(r.status).toBe(201);
    expect(r.body.estadoReceta).toBe('DISPENSADA');
    expect(saldoDe(tecnico.id)).toBe('20.00');
    const [item] = (avisos(e.clinicaId)[0].sobre.datos as { items: unknown[] }).items;
    expect(item).toMatchObject({
      productoId: e.gasas,
      loteId: null,
      codigoLote: null,
      cantidad: '10.00',
      precioBase: '500.00',
      categoriaImpuesto: 'GENERAL',
    });
    expect(movimientosDe(e.clinicaId, e.gasas)[0]).toMatchObject({
      tipo: 'SALIDA_DISPENSACION',
      loteId: tecnico.id,
    });
  });

  it('decisión 1: si la sede no tiene lote técnico del producto, se crea en la misma transacción y queda negativo con advertencia', async () => {
    const e = escenario();
    const { recetaId, itemIds } = await sembrarReceta(e, [{ productoId: e.gasas, cantidad: '4' }]);
    expect(m4.inventario.lote(e.clinicaId, SEDE_1, e.gasas, 'SIN-LOTE')).toBeUndefined();

    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], null, '4')] });

    expect(r.status).toBe(201);
    const tecnico = m4.inventario.lote(e.clinicaId, SEDE_1, e.gasas, 'SIN-LOTE')!;
    expect(tecnico).toMatchObject({ esTecnico: true, fechaVencimiento: null });
    expect(tecnico.cantidadDisponible).toBe('-4.00');
    expect(r.body.advertencias).toEqual([
      { itemId: itemIds[0], loteId: null, codigo: 'EXISTENCIA_INSUFICIENTE' },
    ]);
  });

  it('decisión 1: mandar un loteId para un producto sin manejo de lote es DATOS_INVALIDOS (400)', async () => {
    const e = escenario();
    const lote = sembrar(e, 'GAS01', '2027-03-31', '30', { productoId: e.gasas });
    const { recetaId, itemIds } = await sembrarReceta(e, [{ productoId: e.gasas, cantidad: '10' }]);
    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '10')] });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', mensaje: MENSAJE_DATOS });
    expect(r.body.detalles[0].campo).toBe('items[0].loteId');
    expect(saldoDe(lote.id)).toBe('30.00');
  });

  it('decisión 1: un producto con lote sin loteId es DATOS_INVALIDOS (400)', async () => {
    const e = escenario();
    sembrar(e, 'AMX0925', '2027-03-31', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], null, '14')] });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', mensaje: MENSAJE_DATOS });
    expect(r.body.detalles[0].campo).toBe('items[0].loteId');
  });

  it('decisión 3: un producto archivado se dispensa si hay lote válido, con el precio y el impuesto vigentes', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    // El producto cambia de precio y se archiva después de recibida la receta.
    m4.productos.productos.set(
      e.amoxicilina,
      productoDe(e.amoxicilina, e.clinicaId, 'MEDICAMENTO', '1500.50', 'GENERAL').archivar(
        new Date('2026-12-04T15:00:00Z'),
      ),
    );
    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '14')] });
    expect(r.status).toBe(201);
    const [item] = (avisos(e.clinicaId)[0].sobre.datos as { items: unknown[] }).items;
    expect(item).toMatchObject({ precioBase: '1500.50', categoriaImpuesto: 'GENERAL' });
    expect(m4.dispensaciones.lineas[m4.dispensaciones.lineas.length - 1]).toMatchObject({
      precioBase: '1500.50',
      categoriaImpuesto: 'GENERAL',
    });
  });

  it('decisión 4: dos entregas seguidas de lo mismo no entregan dos veces: la segunda ve la receta completa (RECETA_COMPLETA)', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '40');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '14')] }).expect(
      201,
    );
    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '14')] });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ codigoError: 'RECETA_COMPLETA', mensaje: MENSAJE_COMPLETA });
    expect(saldoDe(lote.id)).toBe('26.00');
    expect(avisos(e.clinicaId)).toHaveLength(1);
  });

  it('decisión 4: una receta «Parcial» cuyo ítem ya se entregó entero rechaza más de ese ítem (CANTIDAD_EXCEDE_PENDIENTE)', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '40');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
      { productoId: e.amoxicilina, cantidad: '6' },
    ]);
    await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '14')] }).expect(
      201,
    );
    expect(estadoDe(recetaId)).toBe('PARCIAL');
    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '1')] });
    expect(r.status).toBe(409);
    expect(r.body.codigoError).toBe('CANTIDAD_EXCEDE_PENDIENTE');
  });

  it('decisión 5: los ítems «se compra afuera» no cuentan para el estado: al entregar todo lo dispensable queda «Dispensada»', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '40');
    sembrar(e, 'SIN-LOTE', null, '10', { productoId: e.gasas });
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
      { productoId: null, cantidad: '2' },
      { productoId: e.gasas, cantidad: '3' },
    ]);
    const primera = await dispensar(e.auxiliar, recetaId, {
      items: [linea(itemIds[0], lote.id, '14')],
    });
    expect(primera.body.estadoReceta).toBe('PARCIAL');
    const segunda = await dispensar(e.auxiliar, recetaId, {
      items: [linea(itemIds[2], null, '3')],
    });
    expect(segunda.status).toBe(201);
    expect(segunda.body.estadoReceta).toBe('DISPENSADA');
    expect(m4.recetas.itemsDe(recetaId)[1].cantidadPendiente).toBe('2.00');
    expect(avisos(e.clinicaId)).toHaveLength(2);
  });

  it('decisión 6: el día del vencimiento todavía se puede dispensar; un día después, no', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '40');
    const hoy = await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '2' }], {
      venceEn: '2026-12-04',
    });
    const ayer = await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '2' }], {
      venceEn: '2026-12-03',
    });
    await dispensar(e.auxiliar, hoy.recetaId, {
      items: [linea(hoy.itemIds[0], lote.id, '2')],
    }).expect(201);
    const r = await dispensar(e.auxiliar, ayer.recetaId, {
      items: [linea(ayer.itemIds[0], lote.id, '2')],
    });
    expect(r.body.codigoError).toBe('RECETA_VENCIDA');
    const d = await detalle(e.auxiliar, ayer.recetaId);
    expect(d.body.receta.vencida).toBe(true);
    expect((await detalle(e.auxiliar, hoy.recetaId)).body.receta.vencida).toBe(false);
  });

  it('M4-008: el mismo itemId de M1 en dos recetas se resuelve por (clínica, receta, itemId) y se guarda la PK del ítem', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '40');
    const itemComun = nuevoUuid();
    const una = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '5', itemId: itemComun },
    ]);
    const otra = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '7', itemId: itemComun },
    ]);
    await dispensar(e.auxiliar, otra.recetaId, { items: [linea(itemComun, lote.id, '7')] }).expect(
      201,
    );
    expect(estadoDe(otra.recetaId)).toBe('DISPENSADA');
    expect(estadoDe(una.recetaId)).toBe('PENDIENTE');
    expect(pendienteDe(una.recetaId)).toBe('5.00');
    const llave = m4.recetas.itemsDe(otra.recetaId)[0];
    expect(llave.itemId).toBe(itemComun);
    const guardada = m4.dispensaciones.lineas[m4.dispensaciones.lineas.length - 1];
    expect(guardada.itemId).toBe(llave.id);
    expect(guardada.itemId).not.toBe(itemComun);
  });

  it('dispensar en una sede distinta a la que emitió la receta es válido (la receta no tiene sede)', async () => {
    const e = escenario();
    const loteSede2 = sembrar(e, 'AMX0925', '2027-03-31', '20', { sedeId: SEDE_2 });
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '4' },
    ]);
    const r = await dispensar(
      e.auxiliar,
      recetaId,
      { items: [linea(itemIds[0], loteSede2.id, '4')] },
      SEDE_2,
    );
    expect(r.status).toBe(201);
    expect(saldoDe(loteSede2.id)).toBe('16.00');
    expect((avisos(e.clinicaId)[0].sobre.datos as { sedeId: string }).sedeId).toBe(SEDE_2);
  });
});

describe('M4-009 · Dispensar receta (e2e) · errores y autorización', () => {
  it('RECETA_NO_ENCONTRADA (404): receta inexistente, id que no es uuid y receta de otra clínica', async () => {
    const e = escenario();
    const ajena = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '20');
    const deOtra = await sembrarReceta(ajena, [{ productoId: ajena.amoxicilina, cantidad: '4' }]);
    for (const recetaId of [nuevoUuid(), 'no-es-un-uuid', deOtra.recetaId]) {
      const cuerpo = { items: [linea(nuevoUuid(), lote.id, '1')] };
      for (const r of [
        await dispensar(e.auxiliar, recetaId, cuerpo),
        await detalle(e.auxiliar, recetaId),
      ]) {
        expect(r.status).toBe(404);
        expect(r.body).toMatchObject({
          codigoError: 'RECETA_NO_ENCONTRADA',
          mensaje: MENSAJE_RECETA,
        });
      }
    }
  });

  it('DATOS_INVALIDOS (400): cuerpo sin ítems, línea sin itemId o con loteId que no es uuid; todas las faltas juntas', async () => {
    const e = escenario();
    const { recetaId } = await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '4' }]);
    for (const cuerpo of [{}, { items: [] }, { items: 'x' }, { items: ['x'] }]) {
      const r = await dispensar(e.auxiliar, recetaId, cuerpo);
      expect(r.status).toBe(400);
      expect(r.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', mensaje: MENSAJE_DATOS });
    }
    const r = await dispensar(e.auxiliar, recetaId, {
      items: [{ itemId: 'x', loteId: 'y', cantidad: '1' }],
    });
    expect(r.status).toBe(400);
    expect(r.body.detalles.map((d: { campo: string }) => d.campo)).toEqual([
      'items[0].itemId',
      'items[0].loteId',
    ]);
    const extra = await dispensar(e.auxiliar, recetaId, { items: [], otro: 1 });
    expect(extra.status).toBe(400);
  });

  it('CANTIDAD_INVALIDA (400): cero, negativa, con más de 2 decimales, número o ausente', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '4' },
    ]);
    for (const cantidad of ['0', '-1', '1.234', 1, null, undefined, '', 'abc']) {
      const r = await dispensar(e.auxiliar, recetaId, {
        items: [{ itemId: itemIds[0], loteId: lote.id, cantidad }],
      });
      expect(r.status).toBe(400);
      expect(r.body).toMatchObject({ codigoError: 'CANTIDAD_INVALIDA', mensaje: MENSAJE_CANTIDAD });
    }
    expect(saldoDe(lote.id)).toBe('20.00');
  });

  it('autorización: solo AUX_FARMACIA dispensa; ADMIN_CLINICA consulta; otros roles y sin sede se rechazan', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '4' },
    ]);
    const cuerpo = { items: [linea(itemIds[0], lote.id, '1')] };
    for (const token of [e.administrador, e.cajero]) {
      const r = await dispensar(token, recetaId, cuerpo);
      expect(r.status).toBe(403);
      expect(r.body).toMatchObject({ codigoError: 'PROHIBIDO', mensaje: MENSAJE_PROHIBIDO });
    }
    expect((await detalle(e.administrador, recetaId)).status).toBe(200);
    expect((await detalle(e.cajero, recetaId)).status).toBe(403);
    expect((await listar(e.administrador)).status).toBe(200);
    expect((await listar(e.cajero)).status).toBe(403);
    const sinToken = await request(m4.url).get('/api/recetas-por-dispensar');
    expect(sinToken.status).toBe(401);
    for (const r of [
      await dispensar(e.auxiliar, recetaId, cuerpo, null),
      await dispensar(e.auxiliar, recetaId, cuerpo, nuevoUuid()),
      await detalle(e.auxiliar, recetaId, null),
    ]) {
      expect(r.status).toBe(403);
      expect(r.body).toMatchObject({ codigoError: 'SEDE_NO_PERMITIDA', mensaje: MENSAJE_SEDE });
    }
    expect(saldoDe(lote.id)).toBe('20.00');
  });

  it('ninguna falla responde 5xx: un error inesperado al guardar sale como 422 y no deja nada', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '4' },
    ]);
    m4.dispensaciones.fallosDeLineasPendientes = 1;
    const r = await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], lote.id, '4')] });
    expect(r.status).toBe(422);
    expect(r.body.codigoError).toBe('ERROR_INESPERADO');
    expect(saldoDe(lote.id)).toBe('20.00');
  });
});

describe('M4-009 · Dispensar receta (e2e) · NFR-001 y SC-001: el aviso sale si y solo si la dispensación quedó guardada', () => {
  it('NFR-001: si el aviso no se puede escribir en el outbox, no se guarda nada (ni dispensación, ni descuento, ni estado)', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    m4.outbox.falloAlAgregar = new Error('outbox caído');
    try {
      const r = await dispensar(e.auxiliar, recetaId, {
        items: [linea(itemIds[0], lote.id, '14')],
      });
      expect(r.status).toBe(422);
    } finally {
      m4.outbox.falloAlAgregar = null;
    }
    expect(avisos(e.clinicaId)).toHaveLength(0);
    expect(saldoDe(lote.id)).toBe('20.00');
    expect(movimientosDe(e.clinicaId)).toHaveLength(0);
    expect(estadoDe(recetaId)).toBe('PENDIENTE');
    expect(pendienteDe(recetaId)).toBe('14.00');
    expect(
      [...m4.dispensaciones.dispensaciones.values()].filter((d) => d.recetaId === recetaId),
    ).toHaveLength(0);
    // Y el reintento, con el outbox sano, entrega normalmente (no quedó nada a medias).
    const otra = await dispensar(e.auxiliar, recetaId, {
      items: [linea(itemIds[0], lote.id, '14')],
    });
    expect(otra.status).toBe(201);
    expect(avisos(e.clinicaId)).toHaveLength(1);
  });

  it('NFR-001: si falla el descuento de una línea a mitad de camino, no queda ninguna y no sale aviso', async () => {
    const e = escenario();
    const a = sembrar(e, 'AMX0925', '2027-03-31', '20');
    const b = sembrar(e, 'AMX1226', '2027-09-30', '20');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    m4.inventario.fallosDeMoverPendientes = 0;
    // La segunda llamada a `mover` falla: se simula con un fallo pendiente tras la primera línea.
    const original = m4.inventario.movimientos.length;
    m4.inventario.fallosDeMoverPendientes = 1;
    const r = await dispensar(e.auxiliar, recetaId, {
      items: [linea(itemIds[0], a.id, '6'), linea(itemIds[0], b.id, '8')],
    });
    expect(r.status).toBe(422);
    expect(m4.inventario.movimientos).toHaveLength(original);
    expect(saldoDe(a.id)).toBe('20.00');
    expect(saldoDe(b.id)).toBe('20.00');
    expect(avisos(e.clinicaId)).toHaveLength(0);
    expect(estadoDe(recetaId)).toBe('PENDIENTE');
  });

  it('SC-001: el 100% de las dispensaciones guardadas envía un aviso (una dispensación, un aviso con su dispensacionId)', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '100');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    const ids: string[] = [];
    for (const cantidad of ['5', '5', '4']) {
      const r = await dispensar(e.auxiliar, recetaId, {
        items: [linea(itemIds[0], lote.id, cantidad)],
      });
      expect(r.status).toBe(201);
      ids.push(r.body.dispensacionId);
    }
    const guardadas = [...m4.dispensaciones.dispensaciones.values()]
      .filter((d) => d.clinicaId === e.clinicaId)
      .map((d) => d.id);
    const avisados = avisos(e.clinicaId).map(
      (f) => (f.sobre.datos as { dispensacionId: string }).dispensacionId,
    );
    expect(guardadas.sort()).toEqual([...ids].sort());
    expect(avisados.sort()).toEqual([...ids].sort());
    expect(estadoDe(recetaId)).toBe('DISPENSADA');
  });

  it('SC-002: ninguna salida del kardex de una dispensación sale de un lote vencido', async () => {
    const e = escenario();
    const vigente = sembrar(e, 'AMX0925', '2027-03-31', '100');
    const vencido = sembrar(e, 'AMX0125', '2026-01-31', '100');
    const { recetaId, itemIds } = await sembrarReceta(e, [
      { productoId: e.amoxicilina, cantidad: '14' },
    ]);
    await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], vencido.id, '4')] }).expect(
      409,
    );
    await dispensar(e.auxiliar, recetaId, { items: [linea(itemIds[0], vigente.id, '4')] }).expect(
      201,
    );
    const salidas = movimientosDe(e.clinicaId).filter((m) => m.tipo === 'SALIDA_DISPENSACION');
    expect(salidas.map((m) => m.loteId)).toEqual([vigente.id]);
    expect(saldoDe(vencido.id)).toBe('100.00');
  });
});

describe('M4-009 · Dispensar receta (e2e) · FR-001 listar las recetas por dispensar', () => {
  it('FR-001: lista solo «Pendiente» y «Parcial» no vencidas de la clínica, las que vencen antes primero', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '100');
    const tarde = await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '4' }], {
      venceEn: '2026-12-31',
    });
    const pronto = await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '4' }], {
      venceEn: '2026-12-05',
    });
    const parcial = await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '4' }], {
      venceEn: '2026-12-20',
    });
    const completa = await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '4' }]);
    await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '4' }], {
      venceEn: '2026-12-03',
    });
    await dispensar(e.auxiliar, parcial.recetaId, {
      items: [linea(parcial.itemIds[0], lote.id, '1')],
    }).expect(201);
    await dispensar(e.auxiliar, completa.recetaId, {
      items: [linea(completa.itemIds[0], lote.id, '4')],
    }).expect(201);
    const otra = escenario();
    await sembrarReceta(otra, [{ productoId: otra.amoxicilina, cantidad: '4' }]);

    const r = await listar(e.auxiliar);

    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 3 });
    expect(r.body.items.map((i: { recetaId: string }) => i.recetaId)).toEqual([
      pronto.recetaId,
      parcial.recetaId,
      tarde.recetaId,
    ]);
    expect(r.body.items[1]).toMatchObject({
      estado: 'PARCIAL',
      mascotaNombre: 'Luna',
      tutorNombre: 'Ana Pérez',
      tutorNumeroDocumento: '1082345678',
      emitidaEn: '2026-12-01T23:40:00-05:00',
      venceEn: '2026-12-20',
      itemsPorDispensar: 1,
      itemsCompraAfuera: 0,
    });
  });

  it('FR-001: busca por código de la receta, por mascota o por documento del tutor, y filtra por estado', async () => {
    const e = escenario();
    const lote = sembrar(e, 'AMX0925', '2027-03-31', '100');
    const luna = await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '4' }]);
    const rocky = await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '4' }], {
      mascota: {
        mascotaId: nuevoUuid(),
        nombre: 'Rocky',
        especieCodigo: 'CANINO',
      },
      tutor: {
        tutorId: nuevoUuid(),
        nombre: 'Carlos Ruiz',
        tipoDocumento: 'CC',
        numeroDocumento: '7788990011',
      },
    });
    await dispensar(e.auxiliar, rocky.recetaId, {
      items: [linea(rocky.itemIds[0], lote.id, '1')],
    }).expect(201);
    const ids = async (consulta: string) =>
      (await listar(e.auxiliar, consulta)).body.items.map((i: { recetaId: string }) => i.recetaId);

    const codigoLuna = m4.recetas.recetas.get(luna.recetaId)!.codigo;
    expect(await ids(`?q=${codigoLuna}`)).toEqual([luna.recetaId]);
    expect(await ids(`?q=${codigoLuna.toLowerCase()}`)).toEqual([luna.recetaId]);
    expect(await ids('?q=rocky')).toEqual([rocky.recetaId]);
    expect(await ids('?q=7788990011')).toEqual([rocky.recetaId]);
    expect(await ids('?q=77889')).toEqual([rocky.recetaId]);
    expect(await ids('?q=nadie')).toEqual([]);
    expect(await ids('?estado=PARCIAL')).toEqual([rocky.recetaId]);
    expect(await ids('?estado=PENDIENTE')).toEqual([luna.recetaId]);
  });

  it('FR-001: pagina y rechaza filtros inválidos (DATOS_INVALIDOS); «Dispensada» no es un estado de la lista', async () => {
    const e = escenario();
    for (let i = 0; i < 3; i++) {
      await sembrarReceta(e, [{ productoId: e.amoxicilina, cantidad: '4' }], {
        venceEn: `2026-12-1${i}`,
      });
    }
    const r = await listar(e.auxiliar, '?pagina=2&tamanoPagina=2');
    expect(r.body).toMatchObject({ pagina: 2, tamanoPagina: 2, total: 3 });
    expect(r.body.items).toHaveLength(1);
    for (const consulta of [
      '?estado=DISPENSADA',
      '?estado=otra',
      '?pagina=0',
      '?tamanoPagina=101',
    ]) {
      const malo = await listar(e.auxiliar, consulta);
      expect(malo.status).toBe(400);
      expect(malo.body.codigoError).toBe('DATOS_INVALIDOS');
    }
  });

  it('el listado de una clínica sin recetas está vacío (no es un error)', async () => {
    const e = escenario();
    const r = await listar(e.auxiliar);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ items: [], total: 0 });
  });
});

describe('M4-009 · Dispensar receta (e2e) · T026 OpenAPI', () => {
  it('/docs-json documenta los tres endpoints con roles, cabecera de sede y errores', async () => {
    const docs = (await request(m4.url).get('/docs-json').expect(200)).body;
    const lista = docs.paths['/api/recetas-por-dispensar'].get;
    expect(lista.description).toContain('AUX_FARMACIA');
    expect(lista.responses['400'].description).toContain('DATOS_INVALIDOS');
    const detalle = docs.paths['/api/recetas-por-dispensar/{recetaId}'].get;
    expect(detalle.parameters.map((p: { name: string }) => p.name)).toContain('X-Sede-Id');
    expect(detalle.responses['404'].description).toContain('RECETA_NO_ENCONTRADA');
    const post = docs.paths['/api/recetas-por-dispensar/{recetaId}/dispensaciones'].post;
    expect(post.description).toContain('AUX_FARMACIA');
    expect(post.description).toContain('PRODUCTOS_DISPENSADOS');
    expect(post.parameters.map((p: { name: string }) => p.name)).toContain('X-Sede-Id');
    for (const [codigo, error] of [
      ['409', 'CANTIDAD_EXCEDE_PENDIENTE'],
      ['409', 'RECETA_VENCIDA'],
      ['409', 'RECETA_COMPLETA'],
      ['409', 'ITEM_NO_DISPENSABLE'],
      ['409', 'LOTE_NO_VALIDO'],
      ['404', 'ITEM_NO_ENCONTRADO'],
      ['400', 'CANTIDAD_INVALIDA'],
    ]) {
      expect(post.responses[codigo].description).toContain(error);
    }
  });
});
