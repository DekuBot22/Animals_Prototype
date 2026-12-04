// Feature M4-003
// Registrar entrada de mercancía, de punta a punta: la app de M4 con los módulos REALES de catálogo
// e inventario (controllers, casos de uso, guards RS256, guard de sede) y el acceso a datos en
// memoria, con reloj fijo (2026-12-04 10:30 en Bogotá). Cada escenario y caso límite de la spec lleva
// su nombre. La existencia por lote se lee del almacén en memoria: la consulta de existencias es M4-004.
import request from 'supertest';
import { AHORA_FIJO, crearAppInventario, type AppInventario } from '../support/app-inventario';
import { claimsBase, firmarToken, SEDE_1, SEDE_2 } from '../support/tokens';

const MENSAJE_OTRO_VENCIMIENTO = 'Ese código de lote ya existe con otra fecha de vencimiento';
const MENSAJE_SIN_LOTE = 'Este producto exige código de lote y fecha de vencimiento.';
const MENSAJE_VENCIDO = 'El lote está vencido.';
const MENSAJE_CANTIDAD = 'La cantidad debe ser > 0 con máximo 2 decimales.';
const MENSAJE_PROVEEDOR_INACTIVO = 'El proveedor está inactivo.';
const MENSAJE_PROVEEDOR_NO_EXISTE = 'El proveedor no existe en la clínica.';
const MENSAJE_PRODUCTO_NO_EXISTE = 'El producto no existe en la clínica o está archivado.';
const MENSAJE_SEDE = 'No tiene acceso a la sede seleccionada.';
const MENSAJE_DATOS = 'Uno o más datos no cumplen las reglas; revise los campos marcados.';
const MENSAJE_CAMBIO =
  'No se puede cambiar el manejo de lote ni la unidad de un producto con movimientos.';

let m4: AppInventario;

const nuevaClinica = (() => {
  let n = 0;
  return () => `d6d6d6d6-0000-4000-8000-${String(++n).padStart(12, '0')}`;
})();
const tokenDe = (roles: string[], clinicaId: string, sedes = [SEDE_1]) =>
  firmarToken(m4.par, claimsBase({ roles, clinicaId, sedes }));
const aux = (clinicaId: string, sedes = [SEDE_1]) => tokenDe(['AUX_FARMACIA'], clinicaId, sedes);
const admin = (clinicaId: string, sedes = [SEDE_1]) => tokenDe(['ADMIN_CLINICA'], clinicaId, sedes);

const como = (token: string, r: request.Test, sede: string | null = SEDE_1) => {
  r.set('Authorization', `Bearer ${token}`);
  return sede ? r.set('X-Sede-Id', sede) : r;
};
const registrar = (token: string, cuerpo: object, sede: string | null = SEDE_1) =>
  como(token, request(m4.url).post('/api/entradas'), sede).send(cuerpo);
const listar = (token: string, consulta = '', sede: string | null = SEDE_1) =>
  como(token, request(m4.url).get(`/api/entradas${consulta}`), sede);
const detalle = (token: string, id: string) =>
  como(token, request(m4.url).get(`/api/entradas/${id}`), null);
const crearProducto = (token: string, cuerpo: object) =>
  como(token, request(m4.url).post('/admin/productos'), null).send(cuerpo);
const editarProducto = (token: string, id: string, cuerpo: object) =>
  como(token, request(m4.url).put(`/admin/productos/${id}`), null).send(cuerpo);
const archivarProducto = (token: string, id: string, version: number) =>
  como(token, request(m4.url).patch(`/admin/productos/${id}/archivar`), null).send({ version });

const productoBase = (cambios: object = {}) => ({
  codigo: 'AMX-250',
  nombre: 'Amoxicilina 250 mg',
  presentacion: 'Caja x 20 tabletas',
  categoria: 'MEDICAMENTO',
  unidad: 'TABLETA',
  facturableEnAtencion: true,
  precioBase: '1200.00',
  categoriaImpuesto: 'EXCLUIDO',
  ...cambios,
});
const vacunaBase = () =>
  productoBase({
    codigo: 'RAB-01',
    nombre: 'Vacuna antirrábica',
    categoria: 'VACUNA',
    unidad: 'DOSIS',
  });
const gasasBase = () =>
  productoBase({
    codigo: 'GAS-01',
    nombre: 'Gasas estériles',
    categoria: 'INSUMO',
    unidad: 'UNIDAD',
    facturableEnAtencion: false,
  });

interface Escenario {
  clinicaId: string;
  auxiliar: string;
  administrador: string;
  proveedorId: string;
  amoxicilina: { productoId: string; version: number };
  vacuna: { productoId: string; version: number };
  gasas: { productoId: string; version: number };
}

/** Una clínica nueva con un proveedor activo y tres productos (medicamento, vacuna, insumo). */
async function escenario(): Promise<Escenario> {
  const clinicaId = nuevaClinica();
  const administrador = admin(clinicaId, [SEDE_1, SEDE_2]);
  const prov = await como(administrador, request(m4.url).post('/admin/proveedores'), null)
    .send({
      nit: '900123456',
      digitoVerificacion: '8',
      razonSocial: 'Distribuidora Veterinaria del Caribe S.A.S.',
      email: 'pedidos@proveedor.example',
    })
    .expect(201);
  const p = async (cuerpo: object) => {
    const r = await crearProducto(administrador, cuerpo).expect(201);
    return { productoId: r.body.productoId as string, version: r.body.version as number };
  };
  return {
    clinicaId,
    auxiliar: aux(clinicaId, [SEDE_1, SEDE_2]),
    administrador,
    proveedorId: prov.body.proveedorId,
    amoxicilina: await p(productoBase()),
    vacuna: await p(vacunaBase()),
    gasas: await p(gasasBase()),
  };
}

const item = (e: Escenario, cambios: object = {}) => ({
  productoId: e.amoxicilina.productoId,
  codigoLote: 'AMX0925',
  fechaVencimiento: '2027-09-30',
  cantidad: '100',
  costoUnitario: '850.00',
  ...cambios,
});
const entrada = (e: Escenario, items: object[], cambios: object = {}) => ({
  proveedorId: e.proveedorId,
  documentoProveedor: 'FV-10234',
  items,
  ...cambios,
});
const loteDe = (e: Escenario, productoId: string, codigo: string, sede = SEDE_1) =>
  m4.inventario.lote(e.clinicaId, sede, productoId, codigo);

beforeAll(async () => {
  m4 = await crearAppInventario();
});
afterAll(async () => {
  await m4.app.close();
});

describe('M4-003 · Registrar entrada de mercancía (e2e)', () => {
  it('Entrada: factura con 100 tabletas del lote AMX0925 → 201, el lote queda con 100 y el kardex muestra la ENTRADA con su costo', async () => {
    const e = await escenario();
    const r = await registrar(e.auxiliar, entrada(e, [item(e)])).expect(201);
    expect(r.body).toEqual({
      entradaId: expect.any(String),
      lotes: [
        {
          productoId: e.amoxicilina.productoId,
          loteId: expect.any(String),
          cantidadDisponible: '100.00',
        },
      ],
    });
    const lote = loteDe(e, e.amoxicilina.productoId, 'AMX0925');
    expect(lote).toMatchObject({
      id: r.body.lotes[0].loteId,
      cantidadDisponible: '100.00',
      fechaVencimiento: '2027-09-30',
    });
    const kardex = m4.inventario.movimientos.filter((m) => m.clinicaId === e.clinicaId);
    expect(kardex).toHaveLength(1);
    expect(kardex[0]).toMatchObject({
      tipo: 'ENTRADA',
      sedeId: SEDE_1,
      cantidad: '100.00',
      saldoLote: '100.00',
      costoUnitario: '850.00',
      origenId: r.body.entradaId,
    });
  });

  it('Lote existente: el lote AMX0925 tenía 20 y llegan 50 → queda con 70', async () => {
    const e = await escenario();
    await registrar(e.auxiliar, entrada(e, [item(e, { cantidad: '20' })])).expect(201);
    const r = await registrar(e.auxiliar, entrada(e, [item(e, { cantidad: '50' })])).expect(201);
    expect(r.body.lotes[0].cantidadDisponible).toBe('70.00');
    expect(loteDe(e, e.amoxicilina.productoId, 'AMX0925')?.cantidadDisponible).toBe('70.00');
    expect(
      m4.inventario.movimientos.filter((m) => m.clinicaId === e.clinicaId).map((m) => m.saldoLote),
    ).toEqual(['20.00', '70.00']);
  });

  it('Otro vencimiento: el lote AMX0925 con vencimiento 2027-09 llega con 2027-10 → 409 y nada cambia', async () => {
    const e = await escenario();
    await registrar(e.auxiliar, entrada(e, [item(e, { cantidad: '20' })])).expect(201);
    const r = await registrar(
      e.auxiliar,
      entrada(e, [item(e, { fechaVencimiento: '2027-10-31' })]),
    ).expect(409);
    expect(r.body).toMatchObject({ codigoError: 'LOTE_CON_OTRO_VENCIMIENTO' });
    expect(r.body.mensaje).toContain(MENSAJE_OTRO_VENCIMIENTO);
    expect(loteDe(e, e.amoxicilina.productoId, 'AMX0925')?.cantidadDisponible).toBe('20.00');
    expect(m4.inventario.movimientos.filter((m) => m.clinicaId === e.clinicaId)).toHaveLength(1);
  });

  it('Sin lote: una vacuna sin código de lote → 400 LOTE_OBLIGATORIO', async () => {
    const e = await escenario();
    const r = await registrar(
      e.auxiliar,
      entrada(e, [item(e, { productoId: e.vacuna.productoId, codigoLote: undefined })]),
    ).expect(400);
    expect(r.body).toMatchObject({ codigoError: 'LOTE_OBLIGATORIO', mensaje: MENSAJE_SIN_LOTE });
    expect(
      [...m4.inventario.entradas.values()].filter((x) => x.clinicaId === e.clinicaId),
    ).toHaveLength(0);
  });

  it('Vencido: un lote que ya venció → 409 LOTE_VENCIDO', async () => {
    const e = await escenario();
    const r = await registrar(
      e.auxiliar,
      entrada(e, [item(e, { fechaVencimiento: '2026-12-03' })]),
    ).expect(409);
    expect(r.body).toMatchObject({ codigoError: 'LOTE_VENCIDO', mensaje: MENSAJE_VENCIDO });
    // El día de hoy todavía sirve.
    await registrar(e.auxiliar, entrada(e, [item(e, { fechaVencimiento: '2026-12-04' })])).expect(
      201,
    );
  });

  it('caso límite 1: un producto que no maneja lote se registra en el lote técnico SIN-LOTE de la sede', async () => {
    const e = await escenario();
    const g = e.gasas.productoId;
    const sinLote = { productoId: g, codigoLote: undefined, fechaVencimiento: undefined };
    await registrar(
      e.auxiliar,
      entrada(e, [item(e, { ...sinLote, cantidad: '40', costoUnitario: '500' })]),
    ).expect(201);
    const r = await registrar(
      e.auxiliar,
      entrada(e, [item(e, { ...sinLote, cantidad: '10', costoUnitario: '520' })]),
    ).expect(201);
    expect(r.body.lotes[0].cantidadDisponible).toBe('50.00');
    expect(loteDe(e, g, 'SIN-LOTE')).toMatchObject({ esTecnico: true, fechaVencimiento: null });
    expect(loteDe(e, g, 'SIN-LOTE', SEDE_2)).toBeUndefined();
  });

  it('caso límite 2: si el lote tenía existencia negativa, la entrada la compensa', async () => {
    const e = await escenario();
    m4.inventario.sembrarLote({
      id: 'aa000000-0000-4000-8000-0000000000e2',
      clinicaId: e.clinicaId,
      sedeId: SEDE_1,
      productoId: e.amoxicilina.productoId,
      codigoLote: 'AMX0925',
      fechaVencimiento: '2027-09-30',
      cantidadDisponible: '-8.00',
    });
    const r = await registrar(e.auxiliar, entrada(e, [item(e, { cantidad: '30' })])).expect(201);
    expect(r.body.lotes[0].cantidadDisponible).toBe('22.00');
  });

  it('caso límite 3: una entrada no se edita ni se borra: no hay rutas PUT, PATCH ni DELETE', async () => {
    const e = await escenario();
    const r = await registrar(e.auxiliar, entrada(e, [item(e)])).expect(201);
    for (const metodo of ['put', 'patch', 'delete'] as const) {
      await como(e.auxiliar, request(m4.url)[metodo](`/api/entradas/${r.body.entradaId}`)).expect(
        404,
      );
    }
    expect((await detalle(e.auxiliar, r.body.entradaId).expect(200)).body.items).toHaveLength(1);
  });

  it('FR-001: auxiliar de farmacia y administrador pueden registrar; otros roles no (403 PROHIBIDO)', async () => {
    const e = await escenario();
    await registrar(e.administrador, entrada(e, [item(e)])).expect(201);
    for (const rol of ['RECEPCIONISTA', 'VETERINARIO']) {
      const token = tokenDe([rol], e.clinicaId, [SEDE_1]);
      expect((await registrar(token, entrada(e, [item(e)])).expect(403)).body.codigoError).toBe(
        'PROHIBIDO',
      );
      await listar(token).expect(403);
    }
    await request(m4.url).post('/api/entradas').set('X-Sede-Id', SEDE_1).send({}).expect(401);
  });

  it('FR-001: exige X-Sede-Id y que sea una de las sedes del token (403 SEDE_NO_PERMITIDA)', async () => {
    const e = await escenario();
    const sinCabecera = await registrar(e.auxiliar, entrada(e, [item(e)]), null).expect(403);
    expect(sinCabecera.body).toMatchObject({
      codigoError: 'SEDE_NO_PERMITIDA',
      mensaje: MENSAJE_SEDE,
    });
    const ajena = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    expect(
      (await registrar(e.auxiliar, entrada(e, [item(e)]), ajena).expect(403)).body.codigoError,
    ).toBe('SEDE_NO_PERMITIDA');
    expect((await listar(e.auxiliar, '', ajena).expect(403)).body.codigoError).toBe(
      'SEDE_NO_PERMITIDA',
    );
    expect(m4.inventario.movimientos.filter((m) => m.clinicaId === e.clinicaId)).toHaveLength(0);
  });

  it('la existencia es de la sede: la misma entrada en otra sede crea otro lote', async () => {
    const e = await escenario();
    await registrar(e.auxiliar, entrada(e, [item(e, { cantidad: '10' })]), SEDE_1).expect(201);
    await registrar(e.auxiliar, entrada(e, [item(e, { cantidad: '7' })]), SEDE_2).expect(201);
    expect(loteDe(e, e.amoxicilina.productoId, 'AMX0925', SEDE_1)?.cantidadDisponible).toBe(
      '10.00',
    );
    expect(loteDe(e, e.amoxicilina.productoId, 'AMX0925', SEDE_2)?.cantidadDisponible).toBe('7.00');
  });

  it('proveedor: inexistente o de otra clínica → 404; inactivo → 409', async () => {
    const e = await escenario();
    const otra = await escenario();
    const ajeno = await registrar(
      e.auxiliar,
      entrada(e, [item(e)], { proveedorId: otra.proveedorId }),
    ).expect(404);
    expect(ajeno.body).toMatchObject({
      codigoError: 'PROVEEDOR_NO_ENCONTRADO',
      mensaje: MENSAJE_PROVEEDOR_NO_EXISTE,
    });
    const prov = m4.proveedores.proveedores.get(e.proveedorId);
    await como(e.administrador, request(m4.url).put(`/admin/proveedores/${e.proveedorId}`), null)
      .send({
        nit: '900123456',
        digitoVerificacion: '8',
        razonSocial: prov?.razonSocial,
        activo: false,
        version: prov?.version,
      })
      .expect(200);
    const inactivo = await registrar(e.auxiliar, entrada(e, [item(e)])).expect(409);
    expect(inactivo.body).toMatchObject({
      codigoError: 'PROVEEDOR_INACTIVO',
      mensaje: MENSAJE_PROVEEDOR_INACTIVO,
    });
  });

  it('producto: inexistente, de otra clínica o archivado → 404 PRODUCTO_NO_ENCONTRADO', async () => {
    const e = await escenario();
    const otra = await escenario();
    for (const productoId of [
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      otra.amoxicilina.productoId,
    ]) {
      const r = await registrar(e.auxiliar, entrada(e, [item(e, { productoId })])).expect(404);
      expect(r.body).toMatchObject({
        codigoError: 'PRODUCTO_NO_ENCONTRADO',
        mensaje: MENSAJE_PRODUCTO_NO_EXISTE,
      });
    }
    await archivarProducto(e.administrador, e.gasas.productoId, e.gasas.version).expect(200);
    await registrar(e.auxiliar, entrada(e, [item(e, { productoId: e.gasas.productoId })])).expect(
      404,
    );
  });

  it('cantidad inválida → 400 CANTIDAD_INVALIDA con el campo; número JSON incluido', async () => {
    const e = await escenario();
    for (const cantidad of ['0', '-5', '1.234', 10, 'abc']) {
      const r = await registrar(e.auxiliar, entrada(e, [item(e, { cantidad })])).expect(400);
      expect(r.body).toMatchObject({ codigoError: 'CANTIDAD_INVALIDA', mensaje: MENSAJE_CANTIDAD });
      expect(r.body.detalles[0].campo).toBe('items[0].cantidad');
    }
  });

  it('datos inválidos → 400 DATOS_INVALIDOS con todos los campos marcados', async () => {
    const e = await escenario();
    const r = await registrar(e.auxiliar, {
      proveedorId: 'x',
      items: [{ productoId: 'y', costoUnitario: '-1', cantidad: '1' }],
    }).expect(400);
    expect(r.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', mensaje: MENSAJE_DATOS });
    expect(r.body.detalles.map((d: { campo: string }) => d.campo).sort()).toEqual([
      'documentoProveedor',
      'items[0].costoUnitario',
      'items[0].productoId',
      'proveedorId',
    ]);
    // Campos que no existen se rechazan; sin ítems también.
    expect(
      (await registrar(e.auxiliar, { ...entrada(e, [item(e)]), extra: 1 }).expect(400)).body
        .codigoError,
    ).toBe('DATOS_INVALIDOS');
    expect((await registrar(e.auxiliar, entrada(e, [])).expect(400)).body.codigoError).toBe(
      'DATOS_INVALIDOS',
    );
  });

  it('importes con decimal.js: cantidad y costo como texto; el detalle da subtotal y total sin error binario', async () => {
    const e = await escenario();
    const r = await registrar(
      e.auxiliar,
      entrada(e, [
        item(e, { cantidad: '3', costoUnitario: '0.10' }),
        item(e, { codigoLote: 'AMX0926', cantidad: '2.50', costoUnitario: '0.15' }),
      ]),
    ).expect(201);
    const d = (await detalle(e.auxiliar, r.body.entradaId).expect(200)).body;
    expect(d.items.map((i: { subtotal: string }) => i.subtotal)).toEqual(['0.30', '0.38']);
    expect(d.valorTotal).toBe('0.68');
    expect(typeof d.items[0].cantidad).toBe('string');
    expect(typeof d.items[0].costoUnitario).toBe('string');
  });

  it('NFR-001: todo o nada: si un ítem se rechaza, ningún ítem de la entrada queda', async () => {
    const e = await escenario();
    await registrar(e.auxiliar, entrada(e, [item(e, { cantidad: '20' })])).expect(201);
    await registrar(
      e.auxiliar,
      entrada(e, [
        item(e, {
          productoId: e.gasas.productoId,
          codigoLote: undefined,
          fechaVencimiento: undefined,
          cantidad: '9',
        }),
        item(e, { fechaVencimiento: '2027-10-31' }),
      ]),
    ).expect(409);
    expect(loteDe(e, e.gasas.productoId, 'SIN-LOTE')).toBeUndefined();
    expect(m4.inventario.movimientos.filter((m) => m.clinicaId === e.clinicaId)).toHaveLength(1);
  });

  it('NFR-001: entradas simultáneas al mismo lote no pierden cantidades', async () => {
    const e = await escenario();
    const respuestas = await Promise.all(
      Array.from({ length: 8 }, () =>
        registrar(e.auxiliar, entrada(e, [item(e, { cantidad: '5' })])),
      ),
    );
    expect(respuestas.map((r) => r.status)).toEqual(Array(8).fill(201));
    expect(loteDe(e, e.amoxicilina.productoId, 'AMX0925')?.cantidadDisponible).toBe('40.00');
  });

  it('SC-001: el 100% de las entradas deja un movimiento por ítem', async () => {
    const e = await escenario();
    const lotes = ['A1', 'A2', 'A3'].map((codigoLote) => item(e, { codigoLote, cantidad: '4' }));
    const r = await registrar(e.auxiliar, entrada(e, lotes)).expect(201);
    const movimientos = m4.inventario.movimientos.filter((m) => m.origenId === r.body.entradaId);
    expect(movimientos).toHaveLength(3);
    expect(m4.inventario.items.filter((i) => i.entradaId === r.body.entradaId)).toHaveLength(3);
    expect(r.body.lotes).toHaveLength(3);
  });

  it('FR-004: lista las entradas de la sede (recientes primero) con filtros y paginación; el detalle trae los ítems', async () => {
    const e = await escenario();
    const una = await registrar(e.auxiliar, entrada(e, [item(e)])).expect(201);
    await registrar(
      e.auxiliar,
      entrada(e, [item(e, { cantidad: '1' })], { documentoProveedor: 'FV-2' }),
    ).expect(201);
    await registrar(e.auxiliar, entrada(e, [item(e, { cantidad: '1' })]), SEDE_2).expect(201);
    const lista = (await listar(e.auxiliar).expect(200)).body;
    expect(lista).toMatchObject({ pagina: 1, tamanoPagina: 20, total: 2 });
    expect(lista.items[0]).toMatchObject({
      proveedor: 'Distribuidora Veterinaria del Caribe S.A.S.',
      recibidaEn: '2026-12-04T10:30:00-05:00',
      sedeId: SEDE_1,
      totalItems: 1,
    });
    expect(
      (await listar(e.auxiliar, '?tamanoPagina=1&pagina=2').expect(200)).body.items,
    ).toHaveLength(1);
    expect(
      (await listar(e.auxiliar, '?desde=2026-12-04&hasta=2026-12-04').expect(200)).body.total,
    ).toBe(2);
    expect((await listar(e.auxiliar, '?hasta=2026-12-03').expect(200)).body.total).toBe(0);
    expect((await listar(e.auxiliar, `?proveedorId=${e.proveedorId}`).expect(200)).body.total).toBe(
      2,
    );
    expect((await listar(e.auxiliar, '?desde=hoy').expect(400)).body.codigoError).toBe(
      'DATOS_INVALIDOS',
    );
    expect((await listar(e.auxiliar, '?tamanoPagina=500').expect(400)).body.codigoError).toBe(
      'DATOS_INVALIDOS',
    );
    const d = (await detalle(e.auxiliar, una.body.entradaId).expect(200)).body;
    expect(d).toMatchObject({
      entradaId: una.body.entradaId,
      documentoProveedor: 'FV-10234',
      valorTotal: '85000.00',
      items: [
        {
          productoCodigo: 'AMX-250',
          codigoLote: 'AMX0925',
          fechaVencimiento: '2027-09-30',
          cantidad: '100.00',
          costoUnitario: '850.00',
          subtotal: '85000.00',
        },
      ],
    });
  });

  it('aislamiento: el detalle de una entrada de otra clínica, de una sede ajena o con un id que no es uuid es 404 ENTRADA_NO_ENCONTRADA', async () => {
    const e = await escenario();
    const otra = await escenario();
    const r = await registrar(e.auxiliar, entrada(e, [item(e)]), SEDE_2).expect(201);
    expect((await detalle(otra.auxiliar, r.body.entradaId).expect(404)).body.codigoError).toBe(
      'ENTRADA_NO_ENCONTRADA',
    );
    const soloSede1 = aux(e.clinicaId, [SEDE_1]);
    expect((await detalle(soloSede1, r.body.entradaId).expect(404)).body.mensaje).toBe(
      'La entrada no existe en la clínica.',
    );
    await detalle(e.auxiliar, 'no-es-uuid').expect(404);
    await detalle(e.auxiliar, r.body.entradaId).expect(200);
    expect((await listar(otra.auxiliar).expect(200)).body.total).toBe(0);
  });

  it('T025 de M4-002: con movimientos reales de esta feature no se cambia el manejo de lote ni la unidad (409 CAMBIO_NO_PERMITIDO); lo demás sí', async () => {
    const e = await escenario();
    // Sin movimientos todavía, la unidad se puede cambiar.
    const antes = await editarProducto(e.administrador, e.gasas.productoId, {
      ...gasasBase(),
      codigo: undefined,
      version: e.gasas.version,
      unidad: 'CAJA',
    }).expect(200);
    await registrar(
      e.auxiliar,
      entrada(e, [
        item(e, {
          productoId: e.gasas.productoId,
          codigoLote: undefined,
          fechaVencimiento: undefined,
        }),
      ]),
    ).expect(201);
    const base = { ...gasasBase(), codigo: undefined, version: antes.body.version };
    const unidad = await editarProducto(e.administrador, e.gasas.productoId, {
      ...base,
      unidad: 'UNIDAD',
    }).expect(409);
    expect(unidad.body).toMatchObject({
      codigoError: 'CAMBIO_NO_PERMITIDO',
      mensaje: MENSAJE_CAMBIO,
    });
    await editarProducto(e.administrador, e.gasas.productoId, { ...base, manejaLote: true }).expect(
      409,
    );
    const precio = await editarProducto(e.administrador, e.gasas.productoId, {
      ...base,
      unidad: 'CAJA',
      precioBase: '900.00',
    }).expect(200);
    expect(precio.body.precioBase).toBe('900.00');
  });

  it('T026 de M4-002: archivar un producto no borra su kardex ni sus lotes, y las entradas siguen consultables', async () => {
    const e = await escenario();
    const r = await registrar(e.auxiliar, entrada(e, [item(e)])).expect(201);
    await archivarProducto(e.administrador, e.amoxicilina.productoId, e.amoxicilina.version).expect(
      200,
    );
    expect(
      m4.inventario.movimientos.filter((m) => m.productoId === e.amoxicilina.productoId),
    ).toHaveLength(1);
    expect(loteDe(e, e.amoxicilina.productoId, 'AMX0925')?.cantidadDisponible).toBe('100.00');
    const d = (await detalle(e.auxiliar, r.body.entradaId).expect(200)).body;
    expect(d.items[0]).toMatchObject({ productoCodigo: 'AMX-250', cantidad: '100.00' });
    // Pero ya no se le registran entradas nuevas.
    await registrar(e.auxiliar, entrada(e, [item(e)])).expect(404);
  });

  it('/docs-json documenta las 3 rutas con roles, cabecera de sede y errores', async () => {
    const docs = (await request(m4.url).get('/docs-json').expect(200)).body;
    expect(Object.keys(docs.paths['/api/entradas']).sort()).toEqual(['get', 'post']);
    expect(Object.keys(docs.paths['/api/entradas/{entradaId}'])).toEqual(['get']);
    const post = docs.paths['/api/entradas'].post;
    expect(post.description).toContain('AUX_FARMACIA');
    expect(post.parameters.map((p: { name: string }) => p.name)).toContain('X-Sede-Id');
    expect(post.responses['409'].description).toContain('LOTE_CON_OTRO_VENCIMIENTO');
    expect(post.responses['400'].description).toContain('LOTE_OBLIGATORIO');
    expect(docs.paths['/api/entradas/{entradaId}'].get.responses['404'].description).toContain(
      'ENTRADA_NO_ENCONTRADA',
    );
  });

  it('el reloj es el fijo de la app: recibidaEn es 2026-12-04T15:30Z', async () => {
    const e = await escenario();
    const r = await registrar(e.auxiliar, entrada(e, [item(e)])).expect(201);
    expect(m4.inventario.entradas.get(r.body.entradaId)?.recibidaEn).toEqual(AHORA_FIJO);
  });
});
