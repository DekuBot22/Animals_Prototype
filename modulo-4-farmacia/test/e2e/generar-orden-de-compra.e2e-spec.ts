// Feature M4-012
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { calcularDigitoDeVerificacion } from '../../src/domain/model/catalogo/nit';
import { crearAppInventario, type AppInventario } from '../support/app-inventario';
import { claimsBase, firmarToken, SEDE_1, SEDE_2 } from '../support/tokens';

const RUTA = '/api/ordenes-compra';
const DIRECCION = 'Carrera 7 # 45-18, Bogotá';
let m4: AppInventario;
const como = (token: string, peticion: request.Test) => peticion.auth(token, { type: 'bearer' });
const tokenDe = (clinicaId: string, rol: string, sedes = [SEDE_1, SEDE_2]) =>
  firmarToken(m4.par, claimsBase({ clinicaId, roles: [rol], sedes }));

async function escenario(email = 'pedidos@proveedor.example') {
  const clinicaId = randomUUID();
  const admin = tokenDe(clinicaId, 'ADMIN_CLINICA');
  const aux = tokenDe(clinicaId, 'AUX_FARMACIA');
  const crearProveedor = async (nit: string, correo?: string) =>
    (
      await como(admin, request(m4.url).post('/admin/proveedores'))
        .send({
          nit,
          digitoVerificacion: calcularDigitoDeVerificacion(nit),
          razonSocial: 'Distribuidora Veterinaria',
          ...(correo ? { email: correo } : {}),
        })
        .expect(201)
    ).body.proveedorId as string;

  const proveedorId = await crearProveedor('900123456', email);
  const crearProducto = async (codigo: string, preferido = proveedorId, categoria = 'INSUMO') =>
    (
      await como(admin, request(m4.url).post('/admin/productos'))
        .send({
          codigo,
          nombre: codigo,
          presentacion: 'Caja',
          categoria,
          unidad: 'UNIDAD',
          facturableEnAtencion: false,
          precioBase: '1200.00',
          categoriaImpuesto: 'EXCLUIDO',
          proveedorPreferidoId: preferido,
        })
        .expect(201)
    ).body.productoId as string;

  const p1 = await crearProducto('A-01');
  const p2 = await crearProducto('B-01', proveedorId, 'MEDICAMENTO');
  const borrador = {
    sedeId: SEDE_1,
    proveedorId,
    direccionEntrega: DIRECCION,
    items: [
      { productoId: p1, cantidad: '100.00', costoEstimado: '850.20' },
      { productoId: p2, cantidad: '50' },
    ],
  };
  const crear = async (cambios: object = {}) =>
    (
      await como(admin, request(m4.url).post(RUTA))
        .send({ ...borrador, ...cambios })
        .expect(201)
    ).body.ordenId as string;
  const enviar = (id: string, version = 1, reenviar = false) =>
    como(admin, request(m4.url).post(`${RUTA}/${id}/envio`)).send({
      version,
      ...(reenviar ? { reenviar } : {}),
    });
  const recibir = (id: string, items: object[], sede: string | null = SEDE_1, token = aux) => {
    const peticion = como(token, request(m4.url).post(`${RUTA}/${id}/recepciones`)).send({
      documentoProveedor: 'FV-001',
      items,
    });
    return sede ? peticion.set('X-Sede-Id', sede) : peticion;
  };
  const item = (productoId: string, cantidad: string, cambios: object = {}) => ({
    productoId,
    cantidad,
    costoUnitario: '850.20',
    ...(productoId === p2 ? { codigoLote: 'LOTE-1', fechaVencimiento: '2027-06-01' } : {}),
    ...cambios,
  });
  return {
    clinicaId,
    admin,
    aux,
    proveedorId,
    p1,
    p2,
    borrador,
    crearProveedor,
    crearProducto,
    crear,
    enviar,
    recibir,
    item,
  };
}

async function leer(token: string, id: string) {
  const { body } = await como(token, request(m4.url).get(RUTA)).expect(200);
  return body.items.find((orden: { ordenId: string }) => orden.ordenId === id);
}

beforeAll(async () => {
  m4 = await crearAppInventario({ compras: true });
});
afterAll(async () => {
  await m4.app?.close();
});

describe('M4-012 · Generar orden de compra', () => {
  it('Sugerencia: tres productos bajo el mínimo, con existencia negativa y sin guardar un borrador', async () => {
    const e = await escenario();
    const p3 = await e.crearProducto('C-01');
    const otroProveedor = await e.crearProveedor('101010101', 'otro@proveedor.example');
    const ajeno = await e.crearProducto('D-01', otroProveedor);
    const archivado = await e.crearProducto('E-01');
    for (const productoId of [e.p1, e.p2, p3, ajeno, archivado]) {
      await como(e.admin, request(m4.url).put(`/admin/productos/${productoId}/stock-minimo`))
        .send({ version: 1, items: [{ sedeId: SEDE_1, stockMinimo: '10.25' }] })
        .expect(200);
    }
    await como(e.admin, request(m4.url).patch(`/admin/productos/${archivado}/archivar`))
      .send({ version: 2 })
      .expect(200);
    for (const lote of [
      {
        productoId: e.p1,
        sedeId: SEDE_1,
        codigoLote: 'SIN-LOTE',
        fechaVencimiento: null,
        cantidadDisponible: '-2.75',
      },
      {
        productoId: e.p2,
        sedeId: SEDE_1,
        codigoLote: 'LOTE-1',
        fechaVencimiento: '2026-12-04',
        cantidadDisponible: '4.50',
      },
      {
        productoId: e.p2,
        sedeId: SEDE_1,
        codigoLote: 'VENCIDO',
        fechaVencimiento: '2026-12-03',
        cantidadDisponible: '30.00',
      },
      {
        productoId: p3,
        sedeId: SEDE_2,
        codigoLote: 'SIN-LOTE',
        fechaVencimiento: null,
        cantidadDisponible: '30.00',
      },
    ]) {
      m4.inventario.sembrarLote({ id: randomUUID(), clinicaId: e.clinicaId, ...lote });
    }
    const { body } = await como(e.admin, request(m4.url).get(`${RUTA}/sugerencia`))
      .query({ proveedorId: e.proveedorId, sedeId: SEDE_1 })
      .expect(200);
    expect(body.items).toEqual([
      {
        productoId: e.p1,
        nombre: 'A-01',
        existencia: '-2.75',
        stockMinimo: '10.25',
        cantidadSugerida: '23.25',
      },
      {
        productoId: e.p2,
        nombre: 'B-01',
        existencia: '4.50',
        stockMinimo: '10.25',
        cantidadSugerida: '16.00',
      },
      {
        productoId: p3,
        nombre: 'C-01',
        existencia: '0.00',
        stockMinimo: '10.25',
        cantidadSugerida: '20.50',
      },
    ]);
    expect((await como(e.admin, request(m4.url).get(RUTA)).expect(200)).body.total).toBe(0);
  });

  it('Sugerencia: redondea hacia arriba si la fórmula da más de dos decimales', async () => {
    const e = await escenario();
    // El alta de mínimos admite dos decimales. Se inyecta un mínimo de mayor precisión
    // en el acceso a datos en memoria para ejercitar el redondeo del endpoint.
    m4.productos.minimos.set(e.p1, new Map([[SEDE_1, { sedeId: SEDE_1, stockMinimo: '10.251' }]]));

    const { body } = await como(e.admin, request(m4.url).get(`${RUTA}/sugerencia`))
      .query({ proveedorId: e.proveedorId, sedeId: SEDE_1 })
      .expect(200);
    expect(body.items).toEqual([
      {
        productoId: e.p1,
        nombre: 'A-01',
        existencia: '0.00',
        stockMinimo: '10.251',
        cantidadSugerida: '20.51',
      },
    ]);
  });

  it('Enviar: guarda OC-000001, estado y dirección antes de despachar el detalle del correo', async () => {
    const e = await escenario();
    const ordenId = await e.crear();
    const { correo, ordenes, transaccion } = m4.compras!;
    let confirmadaAntesDelCorreo = false;
    correo.alEnviar = () => {
      const datos = ordenes.leer(e.clinicaId, ordenId)?.datos;
      confirmadaAntesDelCorreo =
        !transaccion.enCurso && datos?.estado === 'ENVIADA' && datos.direccionEntrega === DIRECCION;
    };
    try {
      const { body } = await e.enviar(ordenId).expect(200);
      expect(body).toEqual({ numero: 'OC-000001', estado: 'ENVIADA', correoPendiente: false });
      expect(confirmadaAntesDelCorreo).toBe(true);
      expect(correo.intentos.at(-1)).toMatchObject({
        numero: 'OC-000001',
        destino: 'pedidos@proveedor.example',
        direccionEntrega: DIRECCION,
        items: [
          { productoNombre: 'A-01', cantidad: '100.00', costoEstimado: '850.20' },
          { productoNombre: 'B-01', cantidad: '50.00' },
        ],
      });
      expect(await leer(e.aux, ordenId)).toMatchObject({
        estado: 'ENVIADA',
        version: 2,
        enviadaEn: '2026-12-04T10:30:00-05:00',
      });
    } finally {
      correo.alEnviar = undefined;
    }
  });

  it('Sin correo: rechaza antes de solicitar el consecutivo y conserva OC-000001 para el siguiente envío', async () => {
    const e = await escenario('');
    const ordenId = await e.crear();
    const { correo, ordenes } = m4.compras!;
    const intentos = correo.intentos.length;
    const solicitudes = ordenes.solicitudesDeConsecutivo.length;
    const rechazo = await e.enviar(ordenId).expect(409);
    expect(rechazo.body).toMatchObject({
      codigoError: 'PROVEEDOR_SIN_EMAIL',
      mensaje: 'El proveedor no tiene correo para enviar la orden.',
    });
    expect(ordenes.solicitudesDeConsecutivo).toHaveLength(solicitudes);
    expect(correo.intentos).toHaveLength(intentos);
    expect(await leer(e.admin, ordenId)).toMatchObject({
      estado: 'BORRADOR',
      numero: null,
      version: 1,
    });
    const proveedorId = await e.crearProveedor('101010101', 'otro@proveedor.example');
    expect((await e.enviar(await e.crear({ proveedorId })).expect(200)).body.numero).toBe(
      'OC-000001',
    );
  });

  it('Editar enviada: rechaza cualquier versión de una orden ya enviada', async () => {
    const e = await escenario();
    const id = await e.crear();
    await e.enviar(id).expect(200);
    const { body } = await como(e.admin, request(m4.url).put(`${RUTA}/${id}`))
      .send({ ...e.borrador, version: 2 })
      .expect(409);
    expect(body).toMatchObject({
      codigoError: 'ORDEN_NO_EDITABLE',
      mensaje: 'La orden ya no está en borrador o está cerrada.',
    });
  });

  it.each([false, true])(
    'Cancelar: el motivo es obligatorio y la orden cancelada no se reabre ni se recibe (enviada=%s)',
    async (enviada) => {
      const e = await escenario();
      const id = await e.crear();
      if (enviada) await e.enviar(id).expect(200);
      const version = enviada ? 2 : 1;
      const cancelar = (motivo: string) =>
        como(e.admin, request(m4.url).post(`${RUTA}/${id}/cancelacion`)).send({ motivo, version });
      expect((await cancelar(' ').expect(400)).body.codigoError).toBe('DATOS_INVALIDOS');
      expect((await cancelar('Pedido reemplazado').expect(200)).body).toMatchObject({
        estado: 'CANCELADA',
        motivoCancelacion: 'Pedido reemplazado',
      });
      expect((await e.recibir(id, [e.item(e.p1, '1')]).expect(409)).body.codigoError).toBe(
        'ORDEN_NO_EDITABLE',
      );
      expect((await e.enviar(id, version + 1).expect(409)).body.codigoError).toBe(
        'ORDEN_NO_EDITABLE',
      );
    },
  );

  it('Recepción parcial: crea la entrada vinculada y acumula 100 y 20 de las 100 y 50 pedidas', async () => {
    const e = await escenario();
    const id = await e.crear();
    await e.enviar(id).expect(200);
    const { body } = await e.recibir(id, [e.item(e.p1, '100'), e.item(e.p2, '20')]).expect(201);
    expect(body).toEqual({
      entradaId: expect.any(String),
      estadoOrden: 'RECIBIDA_PARCIAL',
      advertencias: [],
    });
    expect(m4.inventario.entradas.get(body.entradaId)).toMatchObject({
      ordenCompraId: id,
      sedeId: SEDE_1,
    });
    expect(m4.inventario.lote(e.clinicaId, SEDE_1, e.p1, 'SIN-LOTE')?.cantidadDisponible).toBe(
      '100.00',
    );
    expect(
      (await leer(e.aux, id)).items.map(
        (item: { cantidadRecibida: string }) => item.cantidadRecibida,
      ),
    ).toEqual(['100.00', '20.00']);
    const cancelar = await como(e.admin, request(m4.url).post(`${RUTA}/${id}/cancelacion`))
      .send({ motivo: 'Error', version: 3 })
      .expect(409);
    expect(cancelar.body.codigoError).toBe('ORDEN_NO_EDITABLE');
  });

  it('Completa: dos recepciones acumulan lo que faltaba y cierran todos los ítems; la sobre-recepción advierte', async () => {
    const e = await escenario();
    const id = await e.crear();
    await e.enviar(id).expect(200);
    const parcial = await e
      .recibir(id, [e.item(e.p1, '101'), e.item(e.p2, '20')], SEDE_1, e.admin)
      .expect(201);
    expect(parcial.body).toMatchObject({
      estadoOrden: 'RECIBIDA_PARCIAL',
      advertencias: [{ codigo: 'CANTIDAD_SUPERA_PEDIDO', productoId: e.p1 }],
    });
    const completa = await e
      .recibir(id, [e.item(e.p2, '12'), e.item(e.p2, '18', { codigoLote: 'LOTE-2' })])
      .expect(201);
    expect(completa.body).toMatchObject({ estadoOrden: 'RECIBIDA', advertencias: [] });
    expect(
      (await leer(e.aux, id)).items.map(
        (item: { cantidadRecibida: string }) => item.cantidadRecibida,
      ),
    ).toEqual(['101.00', '50.00']);
    expect(
      [parcial, completa].every(
        ({ body }) => m4.inventario.entradas.get(body.entradaId)?.ordenCompraId === id,
      ),
    ).toBe(true);
  });

  it('Recepción con proveedor inactivo: una orden enviada admite la entrega parcial y la entrega final', async () => {
    const e = await escenario();
    const id = await e.crear();
    await e.enviar(id).expect(200);
    await como(e.admin, request(m4.url).put(`/admin/proveedores/${e.proveedorId}`))
      .send({
        nit: '900123456',
        digitoVerificacion: calcularDigitoDeVerificacion('900123456'),
        razonSocial: 'Distribuidora Veterinaria',
        email: 'pedidos@proveedor.example',
        activo: false,
        version: 1,
      })
      .expect(200);

    const parcial = await e.recibir(id, [e.item(e.p1, '100'), e.item(e.p2, '20')]).expect(201);
    expect(parcial.body.estadoOrden).toBe('RECIBIDA_PARCIAL');
    const completa = await e.recibir(id, [e.item(e.p2, '30')]).expect(201);
    expect(completa.body.estadoOrden).toBe('RECIBIDA');
    for (const { body } of [parcial, completa]) {
      expect(m4.inventario.entradas.get(body.entradaId)).toMatchObject({
        ordenCompraId: id,
        proveedorId: e.proveedorId,
      });
    }
    expect(m4.inventario.lote(e.clinicaId, SEDE_1, e.p2, 'LOTE-1')?.cantidadDisponible).toBe(
      '50.00',
    );
    expect(await leer(e.aux, id)).toMatchObject({ estado: 'RECIBIDA' });
  });

  it('Producto ajeno: rechaza un producto activo de la clínica que no pertenece a la orden', async () => {
    const e = await escenario();
    const p3 = await e.crearProducto('C-01');
    const id = await e.crear();
    await e.enviar(id).expect(200);
    const entradas = m4.inventario.entradas.size;
    const { body } = await e.recibir(id, [e.item(e.p1, '5'), e.item(p3, '1')]).expect(409);
    expect(body).toMatchObject({
      codigoError: 'PRODUCTO_NO_ESTA_EN_LA_ORDEN',
      mensaje: 'El producto recibido no está en la orden.',
    });
    expect(m4.inventario.entradas.size).toBe(entradas);
    expect((await leer(e.aux, id)).estado).toBe('ENVIADA');
  });

  it('Reenviar correo: SMTP puede fallar y dejar la orden pendiente; reintenta con el mismo número', async () => {
    const e = await escenario();
    const id = await e.crear();
    const { correo, ordenes } = m4.compras!;
    const solicitudes = ordenes.solicitudesDeConsecutivo.length;
    correo.fallosPendientes = 1;
    expect((await e.enviar(id).expect(200)).body).toMatchObject({
      numero: 'OC-000001',
      estado: 'ENVIADA',
      correoPendiente: true,
    });
    expect(await leer(e.admin, id)).toMatchObject({ version: 2, correoPendiente: true });
    expect((await e.enviar(id, 2, true).expect(200)).body).toMatchObject({
      numero: 'OC-000001',
      correoPendiente: false,
    });
    expect(await leer(e.admin, id)).toMatchObject({ version: 3, correoPendiente: false });
    expect(ordenes.solicitudesDeConsecutivo).toHaveLength(solicitudes + 1);
  });

  it('Borrador: valida los datos y guarda la dirección editada con control de versión', async () => {
    const e = await escenario();
    const crear = (cambios: object) =>
      como(e.admin, request(m4.url).post(RUTA)).send({ ...e.borrador, ...cambios });
    expect((await crear({ items: [] }).expect(400)).body.codigoError).toBe('ORDEN_SIN_ITEMS');
    expect((await crear({ items: [[e.borrador.items[0]]] }).expect(400)).body.codigoError).toBe(
      'DATOS_INVALIDOS',
    );
    const id = await e.crear();
    const editar = (version: number) =>
      como(e.admin, request(m4.url).put(`${RUTA}/${id}`)).send({
        ...e.borrador,
        direccionEntrega: 'Calle 4 # 30-25',
        version,
      });
    expect((await editar(1).expect(200)).body).toMatchObject({
      version: 2,
      direccionEntrega: 'Calle 4 # 30-25',
    });
    expect((await editar(1).expect(409)).body.codigoError).toBe('VERSION_EN_CONFLICTO');
  });

  it('Roles y aislamiento por clínica y sede en consulta, sugerencia, edición y recepción', async () => {
    const e = await escenario();
    const otro = await escenario();
    const id = await e.crear();
    const otraSede = tokenDe(e.clinicaId, 'ADMIN_CLINICA', [SEDE_2]);
    const cajero = tokenDe(e.clinicaId, 'CAJERO');
    await request(m4.url).get(RUTA).expect(401);
    await como(cajero, request(m4.url).get(RUTA)).expect(403);
    await como(e.aux, request(m4.url).post(RUTA)).send(e.borrador).expect(403);
    for (const token of [otraSede, otro.admin]) {
      expect(await leer(token, id)).toBeUndefined();
      await como(token, request(m4.url).put(`${RUTA}/${id}`))
        .send({ ...e.borrador, version: 1 })
        .expect(404);
    }
    const sugerencia = (token: string) =>
      como(token, request(m4.url).get(`${RUTA}/sugerencia`)).query({
        proveedorId: e.proveedorId,
        sedeId: SEDE_1,
      });
    expect((await sugerencia(otraSede).expect(403)).body.codigoError).toBe('SEDE_NO_PERMITIDA');
    expect((await sugerencia(otro.admin).expect(404)).body.codigoError).toBe(
      'PROVEEDOR_NO_ENCONTRADO',
    );
    await e.enviar(id).expect(200);
    expect((await e.recibir(id, [e.item(e.p1, '1')], null).expect(403)).body.codigoError).toBe(
      'SEDE_NO_PERMITIDA',
    );
    expect((await e.recibir(id, [e.item(e.p1, '1')], SEDE_2).expect(404)).body.codigoError).toBe(
      'ORDEN_NO_ENCONTRADA',
    );
    await e.recibir(id, [e.item(e.p1, '1')], SEDE_1, cajero).expect(403);
    expect(
      (
        await como(e.aux, request(m4.url).get(RUTA))
          .query({
            desde: '2026-12-04',
            hasta: '2026-12-04',
            estado: 'ENVIADA',
            proveedorId: e.proveedorId,
            tamanoPagina: 1,
          })
          .expect(200)
      ).body,
    ).toMatchObject({ total: 1, items: [{ ordenId: id }] });
  });

  it('Recepción: hereda los errores de cantidad, lote y vencimiento y revierte si falla la actualización de la orden', async () => {
    const e = await escenario();
    const id = await e.crear();
    await e.enviar(id).expect(200);
    const entradas = m4.inventario.entradas.size;
    const movimientos = m4.inventario.movimientos.length;
    for (const [entrada, http, codigo] of [
      [e.item(e.p1, '0'), 400, 'CANTIDAD_INVALIDA'],
      [e.item(e.p2, '5', { codigoLote: '', fechaVencimiento: '' }), 400, 'LOTE_OBLIGATORIO'],
      [e.item(e.p2, '5', { fechaVencimiento: '2026-12-03' }), 409, 'LOTE_VENCIDO'],
    ] as const) {
      expect((await e.recibir(id, [entrada]).expect(http)).body.codigoError).toBe(codigo);
    }
    m4.compras!.ordenes.fallarAcumulacion = true;
    try {
      await e.recibir(id, [e.item(e.p1, '10')]).expect(422);
      expect(await leer(e.admin, id)).toMatchObject({ estado: 'ENVIADA', version: 2 });
      expect(m4.inventario.entradas.size).toBe(entradas);
      expect(m4.inventario.movimientos).toHaveLength(movimientos);
      expect(m4.inventario.lote(e.clinicaId, SEDE_1, e.p1, 'SIN-LOTE')).toBeUndefined();
    } finally {
      m4.compras!.ordenes.fallarAcumulacion = false;
    }
    await e.recibir(id, [e.item(e.p2, '5')]).expect(201);
    expect(
      (await e.recibir(id, [e.item(e.p2, '5', { fechaVencimiento: '2027-06-02' })]).expect(409))
        .body.codigoError,
    ).toBe('LOTE_CON_OTRO_VENCIMIENTO');
  });

  it('OpenAPI documenta los siete endpoints, sus roles y la sede de la recepción', async () => {
    const {
      body: { paths },
    } = await request(m4.url).get('/docs-json').expect(200);
    expect(Object.keys(paths).filter((path) => path.startsWith(RUTA))).toHaveLength(6);
    expect(Object.keys(paths[RUTA])).toEqual(expect.arrayContaining(['get', 'post']));
    const recepcion = paths[`${RUTA}/{ordenId}/recepciones`].post;
    expect(recepcion.description).toContain('AUX_FARMACIA');
    expect(recepcion.parameters).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'X-Sede-Id', required: true })]),
    );
    expect(paths[`${RUTA}/{ordenId}/envio`].post.responses['409'].description).toContain(
      'PROVEEDOR_SIN_EMAIL',
    );
  });
});
