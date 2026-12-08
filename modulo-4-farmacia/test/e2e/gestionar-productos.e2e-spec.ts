// Feature M4-002
// Feature M4-012
// Gestionar productos, de punta a punta: la app de M4 con el módulo REAL de catálogo (controller, caso
// de uso, guards RS256) y el acceso a datos en memoria, con reloj fijo. El escenario de stock bajo
// también usa los módulos de inventario y alertas. Cada escenario de la spec lleva su nombre.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { calcularDigitoDeVerificacion } from '../../src/domain/model/catalogo/nit';
import { AHORA_FIJO, crearAppInventario, type AppInventario } from '../support/app-inventario';
import { claimsBase, firmarToken, SEDE_1, SEDE_2 } from '../support/tokens';

const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MENSAJE_DUPLICADO = 'Ya existe un producto con ese código.';
const MENSAJE_PRECIO = 'El precio debe ser un decimal >= 0 con máximo 2 decimales.';
const MENSAJE_NO_ENCONTRADO = 'El producto no existe en la clínica o está archivado.';
const MENSAJE_CAMBIO =
  'No se puede cambiar el manejo de lote ni la unidad de un producto con movimientos.';
const MENSAJE_VERSION = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';
const MENSAJE_SEDE = 'No tiene acceso a la sede seleccionada.';
const MENSAJE_DATOS = 'Uno o más datos no cumplen las reglas; revise los campos marcados.';

let m4: AppInventario;

const nuevaClinica = (() => {
  let n = 0;
  return () => `d5d5d5d5-0000-4000-8000-${String(++n).padStart(12, '0')}`;
})();
const tokenDe = (roles: string[], clinicaId: string, sedes = [SEDE_1]) =>
  firmarToken(m4.par, claimsBase({ roles, clinicaId, sedes }));
const admin = (clinicaId: string, sedes = [SEDE_1]) => tokenDe(['ADMIN_CLINICA'], clinicaId, sedes);

const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
const listar = (token: string, consulta = '') =>
  como(token, request(m4.url).get(`/admin/productos${consulta}`));
const crear = (token: string, cuerpo: object) =>
  como(token, request(m4.url).post('/admin/productos')).send(cuerpo);
const editar = (token: string, id: string, cuerpo: object) =>
  como(token, request(m4.url).put(`/admin/productos/${id}`)).send(cuerpo);
const archivar = (token: string, id: string, cuerpo: object) =>
  como(token, request(m4.url).patch(`/admin/productos/${id}/archivar`)).send(cuerpo);
const historial = (token: string, id: string) =>
  como(token, request(m4.url).get(`/admin/productos/${id}/historial-precios`));
const minimo = (token: string, id: string, cuerpo: object) =>
  como(token, request(m4.url).put(`/admin/productos/${id}/stock-minimo`)).send(cuerpo);

interface ProductoApi {
  productoId: string;
  codigo: string;
  nombre: string;
  presentacion: string;
  categoria: string;
  unidad: string;
  requiereReceta: boolean;
  facturableEnAtencion: boolean;
  manejaLote: boolean;
  precioBase: string;
  categoriaImpuesto: string;
  proveedorPreferidoId: string | null;
  estado: string;
  version: number;
  stockMinimo: Array<{ sedeId: string; stockMinimo: string }>;
  actualizadoEn: string | null;
}

const amoxicilina = (cambios: object = {}) => ({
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
const gasas = (cambios: object = {}) =>
  amoxicilina({
    codigo: 'GAS-01',
    nombre: 'Gasas estériles',
    presentacion: 'Paquete x 10',
    categoria: 'INSUMO',
    unidad: 'UNIDAD',
    facturableEnAtencion: false,
    precioBase: '800.00',
    categoriaImpuesto: 'GENERAL',
    ...cambios,
  });
/** Cuerpo de PUT a partir de un producto leído: todos los campos editables + versión. */
const aEdicion = (p: ProductoApi, cambios: object = {}) => ({
  nombre: p.nombre,
  presentacion: p.presentacion,
  categoria: p.categoria,
  unidad: p.unidad,
  requiereReceta: p.requiereReceta,
  facturableEnAtencion: p.facturableEnAtencion,
  manejaLote: p.manejaLote,
  precioBase: p.precioBase,
  categoriaImpuesto: p.categoriaImpuesto,
  proveedorPreferidoId: p.proveedorPreferidoId,
  version: p.version,
  ...cambios,
});

async function crearOk(token: string, cuerpo: object = amoxicilina()): Promise<ProductoApi> {
  const creado = (await crear(token, cuerpo).expect(201)).body as { productoId: string };
  const lista = (await listar(token, '?tamanoPagina=100&incluirArchivados=true').expect(200)).body
    .items as ProductoApi[];
  return lista.find((p) => p.productoId === creado.productoId)!;
}
async function leer(token: string, id: string): Promise<ProductoApi> {
  const lista = (await listar(token, '?tamanoPagina=100&incluirArchivados=true').expect(200)).body
    .items as ProductoApi[];
  return lista.find((p) => p.productoId === id)!;
}

beforeAll(async () => {
  m4 = await crearAppInventario();
});

afterAll(async () => {
  await m4.app.close();
});

describe('US1 · El administrador crea y edita productos', () => {
  it('Medicamento: dado un código que no existe, al crear amoxicilina 250 mg en tabletas con precio 1.200 y impuesto excluido queda activo, con receta obligatoria y manejo de lote', async () => {
    const token = admin(nuevaClinica());
    const r = await crear(token, amoxicilina()).expect(201);
    expect(r.body).toEqual({ productoId: expect.stringMatching(/^[0-9a-f-]{36}$/), version: 1 });
    const p = await leer(token, r.body.productoId);
    expect(p).toEqual({
      productoId: r.body.productoId,
      codigo: 'AMX-250',
      nombre: 'Amoxicilina 250 mg',
      presentacion: 'Caja x 20 tabletas',
      categoria: 'MEDICAMENTO',
      unidad: 'TABLETA',
      requiereReceta: true,
      facturableEnAtencion: true,
      manejaLote: true,
      precioBase: '1200.00',
      categoriaImpuesto: 'EXCLUIDO',
      proveedorPreferidoId: null,
      estado: 'ACTIVO',
      version: 1,
      stockMinimo: [],
      actualizadoEn: '2026-12-04T10:30:00-05:00',
    });
    expect(new Date(p.actualizadoEn!).getTime()).toBe(AHORA_FIJO.getTime());
  });

  it('Insumo incluido: unas gasas estériles sin cobro aparte quedan con facturableEnAtencion falso y sin lote ni receta por defecto', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token, gasas());
    expect(p).toMatchObject({
      facturableEnAtencion: false,
      manejaLote: false,
      requiereReceta: false,
      estado: 'ACTIVO',
    });
  });

  it('Cambio de precio: un producto a 1.200 que pasa a 1.300 queda en el historial; la fila anterior se conserva', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    const r = await editar(token, p.productoId, aEdicion(p, { precioBase: '1300.00' })).expect(200);
    expect(r.body).toMatchObject({ precioBase: '1300.00', version: 2 });
    const h = (await historial(token, p.productoId).expect(200)).body.items;
    expect(h).toHaveLength(2);
    expect(h[0]).toMatchObject({
      precioAnterior: '1200.00',
      precioNuevo: '1300.00',
      categoriaImpuestoAnterior: 'EXCLUIDO',
      categoriaImpuestoNueva: 'EXCLUIDO',
    });
    expect(h[1]).toMatchObject({ precioAnterior: null, precioNuevo: '1200.00' });
    expect(h[0].cambiadoEn).toBe('2026-12-04T10:30:00-05:00');
    expect(h[0].cambiadoPor).toBe('44444444-4444-4444-8444-444444444444');
  });

  it('FR-003: un cambio solo de categoría de impuesto también queda en el historial; uno solo de nombre, no', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    const a = (
      await editar(token, p.productoId, aEdicion(p, { categoriaImpuesto: 'GENERAL' })).expect(200)
    ).body as ProductoApi;
    await editar(
      token,
      p.productoId,
      aEdicion(a, { nombre: 'Amoxicilina 250 mg genérica' }),
    ).expect(200);
    const h = (await historial(token, p.productoId).expect(200)).body.items;
    expect(h).toHaveLength(2);
    expect(h[0]).toMatchObject({
      precioAnterior: '1200.00',
      precioNuevo: '1200.00',
      categoriaImpuestoAnterior: 'EXCLUIDO',
      categoriaImpuestoNueva: 'GENERAL',
    });
  });

  it('Código repetido: dado un producto AMX-250, crear otro igual se rechaza con «Ya existe un producto con ese código»', async () => {
    const token = admin(nuevaClinica());
    await crearOk(token);
    const r = await crear(token, amoxicilina({ codigo: 'amx-250' })).expect(409);
    expect(r.body).toMatchObject({
      codigoError: 'CODIGO_PRODUCTO_DUPLICADO',
      mensaje: MENSAJE_DUPLICADO,
    });
    expect((await listar(token).expect(200)).body.total).toBe(1);
  });

  it('el mismo código en otra clínica se permite y cada una ve solo lo suyo', async () => {
    const a = admin(nuevaClinica());
    const b = admin(nuevaClinica());
    const pa = await crearOk(a);
    await crearOk(b);
    expect((await listar(b).expect(200)).body.total).toBe(1);
    const r = await editar(b, pa.productoId, aEdicion(pa)).expect(404);
    expect(r.body.codigoError).toBe('PRODUCTO_NO_ENCONTRADO');
    await historial(b, pa.productoId).expect(404);
    await archivar(b, pa.productoId, { version: 1 }).expect(404);
    await minimo(b, pa.productoId, {
      items: [{ sedeId: SEDE_1, stockMinimo: '5' }],
      version: 1,
    }).expect(404);
  });

  it('FR-002: precio con 3 decimales, negativo o número JSON es 400 PRECIO_INVALIDO; sin precio, DATOS_INVALIDOS', async () => {
    const token = admin(nuevaClinica());
    for (const precioBase of ['1200.555', '-5', 1200, 'abc']) {
      const r = await crear(token, amoxicilina({ precioBase })).expect(400);
      expect(r.body).toMatchObject({ codigoError: 'PRECIO_INVALIDO', mensaje: MENSAJE_PRECIO });
    }
    const sin = await crear(token, { ...amoxicilina(), precioBase: undefined }).expect(400);
    expect(sin.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(sin.body.detalles).toEqual([
      { campo: 'precioBase', problema: 'El precio base es obligatorio' },
    ]);
    expect((await listar(token).expect(200)).body.total).toBe(0);
  });

  it('FR-002: DATOS_INVALIDOS junta todas las faltas con su campo y no usa mensajes técnicos', async () => {
    const token = admin(nuevaClinica());
    const r = await crear(token, {
      codigo: '',
      nombre: '',
      presentacion: '',
      categoria: 'X',
      unidad: 'Y',
      facturableEnAtencion: 'si',
      precioBase: '1',
      categoriaImpuesto: 'Z',
    }).expect(400);
    expect(r.body.mensaje).toBe(MENSAJE_DATOS);
    expect(r.body.detalles.map((d: { campo: string }) => d.campo).sort()).toEqual([
      'categoria',
      'categoriaImpuesto',
      'codigo',
      'facturableEnAtencion',
      'nombre',
      'presentacion',
      'unidad',
    ]);
    const extra = await crear(token, { ...amoxicilina(), campoInventado: 1 }).expect(400);
    expect(extra.body.codigoError).toBe('DATOS_INVALIDOS');
  });

  it('proveedor preferido: uno de la clínica se acepta; uno inexistente o de otra clínica es 404 PROVEEDOR_NO_ENCONTRADO', async () => {
    const clinica = nuevaClinica();
    const token = admin(clinica);
    const prov = (
      await como(token, request(m4.url).post('/admin/proveedores'))
        .send({ nit: '900123456', digitoVerificacion: '8', razonSocial: 'Distribuidora' })
        .expect(201)
    ).body.proveedorId;
    const p = await crearOk(token, amoxicilina({ proveedorPreferidoId: prov }));
    expect(p.proveedorPreferidoId).toBe(prov);
    const r = await crear(
      token,
      amoxicilina({ codigo: 'OTRO', proveedorPreferidoId: ID_INEXISTENTE }),
    ).expect(404);
    expect(r.body).toMatchObject({
      codigoError: 'PROVEEDOR_NO_ENCONTRADO',
      mensaje: 'El proveedor no existe en la clínica.',
    });
    await crear(admin(nuevaClinica()), amoxicilina({ proveedorPreferidoId: prov })).expect(404);
    const quitado = (
      await editar(token, p.productoId, aEdicion(p, { proveedorPreferidoId: null })).expect(200)
    ).body;
    expect(quitado.proveedorPreferidoId).toBeNull();
  });

  it('editar con versión vieja es 409 VERSION_EN_CONFLICTO y no cambia nada ni deja historial', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    await editar(token, p.productoId, aEdicion(p, { precioBase: '1300.00' })).expect(200);
    const r = await editar(token, p.productoId, aEdicion(p, { precioBase: '9999.00' })).expect(409);
    expect(r.body).toMatchObject({ codigoError: 'VERSION_EN_CONFLICTO', mensaje: MENSAJE_VERSION });
    expect((await leer(token, p.productoId)).precioBase).toBe('1300.00');
    expect((await historial(token, p.productoId).expect(200)).body.items).toHaveLength(2);
  });

  it('el código no se edita: si se envía en el PUT, se rechaza como campo desconocido', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    const r = await editar(token, p.productoId, aEdicion(p, { codigo: 'OTRO' })).expect(400);
    expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
    expect((await leer(token, p.productoId)).codigo).toBe('AMX-250');
  });

  it('el catálogo filtra por texto y categoría, pagina y oculta los archivados por defecto', async () => {
    const token = admin(nuevaClinica());
    await crearOk(token);
    const g = await crearOk(token, gasas());
    await archivar(token, g.productoId, { version: 1 }).expect(200);
    expect((await listar(token).expect(200)).body.items.map((p: ProductoApi) => p.codigo)).toEqual([
      'AMX-250',
    ]);
    expect((await listar(token, '?incluirArchivados=true').expect(200)).body.total).toBe(2);
    expect((await listar(token, '?q=amoxi&categoria=MEDICAMENTO').expect(200)).body.total).toBe(1);
    expect((await listar(token, '?q=zzz').expect(200)).body.total).toBe(0);
    expect(
      (await listar(token, '?incluirArchivados=true&tamanoPagina=1&pagina=2').expect(200)).body
        .items,
    ).toHaveLength(1);
    expect((await listar(token, '?categoria=JUGUETE').expect(400)).body.codigoError).toBe(
      'DATOS_INVALIDOS',
    );
    expect((await listar(token, '?tamanoPagina=500').expect(400)).body.codigoError).toBe(
      'DATOS_INVALIDOS',
    );
  });
});

describe('US2 · El administrador define el stock mínimo por sede', () => {
  it('Mínimo: dada amoxicilina en la sede A, al definir mínimo 50 queda definido y el catálogo lo devuelve', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    const r = await minimo(token, p.productoId, {
      items: [{ sedeId: SEDE_1, stockMinimo: '50' }],
      version: 1,
    }).expect(200);
    expect(r.body).toMatchObject({
      version: 2,
      stockMinimo: [{ sedeId: SEDE_1, stockMinimo: '50.00' }],
    });
    expect((await leer(token, p.productoId)).stockMinimo).toEqual([
      { sedeId: SEDE_1, stockMinimo: '50.00' },
    ]);
    const otra = await minimo(token, p.productoId, {
      items: [{ sedeId: SEDE_1, stockMinimo: '60.5' }],
      version: 2,
    }).expect(200);
    expect(otra.body.stockMinimo).toEqual([{ sedeId: SEDE_1, stockMinimo: '60.50' }]);
  });

  it('Mínimo: al bajar la existencia de amoxicilina de 50 a 30 aparece STOCK_BAJO en la sede A', async () => {
    const clinicaId = nuevaClinica();
    const token = admin(clinicaId);
    const { productoId, version } = await crearOk(token);
    await minimo(token, productoId, {
      version,
      items: [{ sedeId: SEDE_1, stockMinimo: '50' }],
    }).expect(200);
    const loteId = randomUUID();
    m4.inventario.sembrarLote({
      id: loteId,
      clinicaId,
      sedeId: SEDE_1,
      productoId,
      codigoLote: 'AMX-001',
      fechaVencimiento: '2027-06-30',
      cantidadDisponible: '50.00',
    });
    const alertas = () =>
      como(token, request(m4.url).get('/api/alertas'))
        .set('X-Sede-Id', SEDE_1)
        .query({ tipo: 'STOCK_BAJO' })
        .expect(200);

    expect((await alertas()).body.items).toEqual([]);
    await como(token, request(m4.url).post('/api/ajustes'))
      .set('X-Sede-Id', SEDE_1)
      .send({ productoId, loteId, tipo: 'NEGATIVO', cantidad: '20', motivo: 'DANO' })
      .expect(201);
    expect((await alertas()).body.items).toEqual([
      expect.objectContaining({
        tipo: 'STOCK_BAJO',
        producto: expect.objectContaining({ productoId }),
        cantidad: '30.00',
        stockMinimo: '50.00',
      }),
    ]);
  });

  it('Otra sede: una sede que no está entre las sedes del usuario se rechaza con 403 SEDE_NO_PERMITIDA y no guarda nada', async () => {
    const token = admin(nuevaClinica(), [SEDE_1]);
    const p = await crearOk(token);
    const r = await minimo(token, p.productoId, {
      items: [
        { sedeId: SEDE_1, stockMinimo: '5' },
        { sedeId: SEDE_2, stockMinimo: '5' },
      ],
      version: 1,
    }).expect(403);
    expect(r.body).toMatchObject({ codigoError: 'SEDE_NO_PERMITIDA', mensaje: MENSAJE_SEDE });
    const actual = await leer(token, p.productoId);
    expect(actual.stockMinimo).toEqual([]);
    expect(actual.version).toBe(1);
  });

  it('un administrador con dos sedes define el mínimo de ambas en una llamada', async () => {
    const token = admin(nuevaClinica(), [SEDE_1, SEDE_2]);
    const p = await crearOk(token);
    const r = await minimo(token, p.productoId, {
      items: [
        { sedeId: SEDE_1, stockMinimo: '5' },
        { sedeId: SEDE_2, stockMinimo: '0' },
      ],
      version: 1,
    }).expect(200);
    expect(r.body.stockMinimo).toHaveLength(2);
  });

  it('mínimo negativo, con 3 decimales, número JSON, lista vacía o sede repetida es 400 DATOS_INVALIDOS', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    for (const items of [
      [{ sedeId: SEDE_1, stockMinimo: '-1' }],
      [{ sedeId: SEDE_1, stockMinimo: '1.234' }],
      [{ sedeId: SEDE_1, stockMinimo: 5 }],
      [],
      [
        { sedeId: SEDE_1, stockMinimo: '1' },
        { sedeId: SEDE_1, stockMinimo: '2' },
      ],
    ]) {
      const r = await minimo(token, p.productoId, { items, version: 1 }).expect(400);
      expect(r.body.codigoError).toBe('DATOS_INVALIDOS');
    }
    await minimo(token, p.productoId, { version: 1 }).expect(400);
  });

  it('con versión vieja es 409 VERSION_EN_CONFLICTO', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    const r = await minimo(token, p.productoId, {
      items: [{ sedeId: SEDE_1, stockMinimo: '5' }],
      version: 4,
    }).expect(409);
    expect(r.body.codigoError).toBe('VERSION_EN_CONFLICTO');
  });
});

describe('Casos límite', () => {
  it('medicamento y vacuna siempre manejan lote: pedir lo contrario es 400 DATOS_INVALIDOS en manejaLote', async () => {
    const token = admin(nuevaClinica());
    for (const [categoria, unidad] of [
      ['MEDICAMENTO', 'TABLETA'],
      ['VACUNA', 'DOSIS'],
    ]) {
      const r = await crear(token, amoxicilina({ categoria, unidad, manejaLote: false })).expect(
        400,
      );
      expect(r.body.detalles).toEqual([
        { campo: 'manejaLote', problema: 'Los medicamentos y las vacunas siempre manejan lote' },
      ]);
    }
    const vacuna = await crearOk(
      token,
      amoxicilina({ codigo: 'VAC-1', categoria: 'VACUNA', unidad: 'DOSIS' }),
    );
    expect(vacuna).toMatchObject({ manejaLote: true, requiereReceta: false });
    const editado = (
      await editar(token, vacuna.productoId, aEdicion(vacuna, { manejaLote: false }))
    ).status;
    expect(editado).toBe(400);
  });

  it('el medicamento requiere receta por defecto y es editable', async () => {
    const token = admin(nuevaClinica());
    const sin = await crearOk(token, amoxicilina({ codigo: 'M-1', requiereReceta: false }));
    expect(sin.requiereReceta).toBe(false);
    const con = await crearOk(token, amoxicilina({ codigo: 'M-2' }));
    expect(con.requiereReceta).toBe(true);
    const cambiado = (
      await editar(token, con.productoId, aEdicion(con, { requiereReceta: false })).expect(200)
    ).body;
    expect(cambiado.requiereReceta).toBe(false);
  });

  it('con movimientos no se cambia el manejo de lote ni la unidad: 409 CAMBIO_NO_PERMITIDO; lo demás sí cambia', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token, gasas());
    const nit = '900123456';
    const { body: proveedor } = await como(token, request(m4.url).post('/admin/proveedores'))
      .send({
        nit,
        digitoVerificacion: calcularDigitoDeVerificacion(nit),
        razonSocial: 'Proveedor',
      })
      .expect(201);
    await como(token, request(m4.url).post('/api/entradas'))
      .set('X-Sede-Id', SEDE_1)
      .send({
        proveedorId: proveedor.proveedorId,
        documentoProveedor: 'FV-001',
        items: [{ productoId: p.productoId, cantidad: '1', costoUnitario: '800.00' }],
      })
      .expect(201);
    const lote = await editar(token, p.productoId, aEdicion(p, { manejaLote: true })).expect(409);
    expect(lote.body).toMatchObject({
      codigoError: 'CAMBIO_NO_PERMITIDO',
      mensaje: MENSAJE_CAMBIO,
    });
    await editar(token, p.productoId, aEdicion(p, { unidad: 'CAJA' })).expect(409);
    const precio = await editar(token, p.productoId, aEdicion(p, { precioBase: '900.00' })).expect(
      200,
    );
    expect(precio.body).toMatchObject({
      precioBase: '900.00',
      unidad: 'UNIDAD',
      manejaLote: false,
    });
  });

  it('sin movimientos sí se cambian el manejo de lote y la unidad', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token, gasas());
    const r = await editar(
      token,
      p.productoId,
      aEdicion(p, { manejaLote: true, unidad: 'CAJA' }),
    ).expect(200);
    expect(r.body).toMatchObject({ manejaLote: true, unidad: 'CAJA' });
  });

  it('archivar no borra: el producto sale del catálogo activo, no se puede editar y su historial ya no se ofrece, pero el código sigue ocupado', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    const r = await archivar(token, p.productoId, { version: 1 }).expect(200);
    expect(r.body).toMatchObject({ estado: 'ARCHIVADO', version: 2, precioBase: '1200.00' });
    expect((await listar(token).expect(200)).body.total).toBe(0);
    expect((await leer(token, p.productoId)).estado).toBe('ARCHIVADO');
    expect(m4.productos.productos.has(p.productoId)).toBe(true);
    expect(m4.productos.historial.filter((h) => h.productoId === p.productoId)).toHaveLength(1);
    for (const llamada of [
      editar(token, p.productoId, aEdicion(r.body)),
      archivar(token, p.productoId, { version: 2 }),
      historial(token, p.productoId),
      minimo(token, p.productoId, { items: [{ sedeId: SEDE_1, stockMinimo: '1' }], version: 2 }),
    ]) {
      const e = await llamada.expect(404);
      expect(e.body).toMatchObject({
        codigoError: 'PRODUCTO_NO_ENCONTRADO',
        mensaje: MENSAJE_NO_ENCONTRADO,
      });
    }
    expect((await crear(token, amoxicilina()).expect(409)).body.codigoError).toBe(
      'CODIGO_PRODUCTO_DUPLICADO',
    );
  });

  it('archivar con versión vieja es 409 VERSION_EN_CONFLICTO', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token);
    expect((await archivar(token, p.productoId, { version: 3 }).expect(409)).body.codigoError).toBe(
      'VERSION_EN_CONFLICTO',
    );
    expect((await leer(token, p.productoId)).estado).toBe('ACTIVO');
  });

  it('un identificador que no es UUID es 404 PRODUCTO_NO_ENCONTRADO', async () => {
    const token = admin(nuevaClinica());
    expect((await historial(token, 'no-es-uuid').expect(404)).body.codigoError).toBe(
      'PRODUCTO_NO_ENCONTRADO',
    );
    const cuerpo = { ...amoxicilina(), codigo: undefined, version: 1 };
    await editar(token, 'no-es-uuid', cuerpo).expect(404);
  });
});

describe('Roles, OpenAPI e importes', () => {
  it('sin token: 401 NO_AUTENTICADO en las 6 rutas', async () => {
    for (const r of [
      request(m4.url).get('/admin/productos'),
      request(m4.url).post('/admin/productos').send({}),
      request(m4.url).put(`/admin/productos/${ID_INEXISTENTE}`).send({}),
      request(m4.url).patch(`/admin/productos/${ID_INEXISTENTE}/archivar`).send({}),
      request(m4.url).get(`/admin/productos/${ID_INEXISTENTE}/historial-precios`),
      request(m4.url).put(`/admin/productos/${ID_INEXISTENTE}/stock-minimo`).send({}),
    ]) {
      expect((await r.expect(401)).body.codigoError).toBe('NO_AUTENTICADO');
    }
  });

  it('todas las rutas son solo del administrador: otros roles reciben 403 PROHIBIDO', async () => {
    for (const rol of ['AUX_FARMACIA', 'CAJERO', 'VETERINARIO', 'RECEPCIONISTA']) {
      const t = tokenDe([rol], nuevaClinica());
      for (const r of [
        listar(t),
        crear(t, amoxicilina()),
        editar(t, ID_INEXISTENTE, {}),
        archivar(t, ID_INEXISTENTE, { version: 1 }),
        historial(t, ID_INEXISTENTE),
        minimo(t, ID_INEXISTENTE, { items: [], version: 1 }),
      ]) {
        expect((await r.expect(403)).body.codigoError).toBe('PROHIBIDO');
      }
    }
  });

  it('NFR-001: el precio y el mínimo viajan como texto decimal con 2 decimales, nunca como número, y sin error de coma flotante', async () => {
    const token = admin(nuevaClinica());
    const p = await crearOk(token, amoxicilina({ precioBase: '0.10' }));
    const m = (
      await minimo(token, p.productoId, {
        items: [{ sedeId: SEDE_1, stockMinimo: '0.2' }],
        version: 1,
      }).expect(200)
    ).body as ProductoApi;
    expect(typeof m.precioBase).toBe('string');
    expect(m.precioBase).toBe('0.10');
    expect(m.stockMinimo[0].stockMinimo).toBe('0.20');
    const grande = await crearOk(
      token,
      amoxicilina({ codigo: 'GRANDE', precioBase: '9999999999.99' }),
    );
    expect(grande.precioBase).toBe('9999999999.99');
    const h = (await historial(token, p.productoId).expect(200)).body.items[0];
    expect(typeof h.precioNuevo).toBe('string');
  });

  it('/docs-json documenta las 6 rutas con roles y errores', async () => {
    const docs = (await request(m4.url).get('/docs-json').expect(200)).body;
    const rutas = Object.keys(docs.paths).filter((r) => r.startsWith('/admin/productos'));
    expect(rutas.sort()).toEqual([
      '/admin/productos',
      '/admin/productos/{productoId}',
      '/admin/productos/{productoId}/archivar',
      '/admin/productos/{productoId}/historial-precios',
      '/admin/productos/{productoId}/stock-minimo',
    ]);
    expect(Object.keys(docs.paths['/admin/productos'])).toEqual(
      expect.arrayContaining(['get', 'post']),
    );
    expect(docs.paths['/admin/productos/{productoId}'].put.responses['409'].description).toContain(
      'CAMBIO_NO_PERMITIDO',
    );
    expect(docs.paths['/admin/productos/{productoId}/stock-minimo'].put.description).toContain(
      'ADMIN_CLINICA',
    );
  });

  it('SC-001: todo cambio de precio o de impuesto de una serie queda en el historial, uno por cambio', async () => {
    const token = admin(nuevaClinica());
    let p = await crearOk(token);
    const precios = ['1300.00', '1300.00', '1450.50', '1450.50'];
    let cambios = 0;
    for (const precio of precios) {
      const antes = p.precioBase;
      p = (await editar(token, p.productoId, aEdicion(p, { precioBase: precio })).expect(200)).body;
      if (precio !== antes) cambios += 1;
    }
    p = (
      await editar(token, p.productoId, aEdicion(p, { categoriaImpuesto: 'REDUCIDA' })).expect(200)
    ).body;
    cambios += 1;
    const h = (await historial(token, p.productoId).expect(200)).body.items;
    expect(h).toHaveLength(1 + cambios);
    expect(h[0]).toMatchObject({ precioNuevo: '1450.50', categoriaImpuestoNueva: 'REDUCIDA' });
  });
});
