// Feature M4-005
// Feature M4-012
// Registrar ajuste de inventario, de punta a punta: la app de M4 con los módulos REALES de catálogo e
// inventario (controllers, casos de uso, guards RS256, guard de sede) y el acceso a datos en memoria,
// con reloj fijo (2026-12-04 10:30 en Bogotá). Los lotes se crean por la API de entradas (M4-003) o se
// siembran en el almacén. «Corrige negativo» procesa una venta real de prueba y consulta M4-011. El kardex se lee por
// `GET /api/kardex` de M4-004. Cada escenario, caso límite, FR, BR y NFR de la spec lleva su nombre.
import request from 'supertest';
import { construirSobre } from '../../src/domain/model/shared/sobre-evento';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { crearAppInventario, type AppInventario } from '../support/app-inventario';
import { claimsBase, firmarToken, SEDE_1, SEDE_2 } from '../support/tokens';

const MENSAJE_EXCEDE = 'Un ajuste negativo no puede dejar el lote por debajo de cero.';
const MENSAJE_CANTIDAD = 'La cantidad debe ser > 0 con máximo 2 decimales.';
const MENSAJE_LOTE = 'El lote no existe en la sede.';
const MENSAJE_PRODUCTO = 'El producto no existe en la clínica o está archivado.';
const MENSAJE_SEDE = 'No tiene acceso a la sede seleccionada.';
const MENSAJE_DATOS = 'Uno o más datos no cumplen las reglas; revise los campos marcados.';
const UUID_INEXISTENTE = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

let m4: AppInventario;

const nuevaClinica = (() => {
  let n = 0;
  return () => `d8d8d8d8-0000-4000-8000-${String(++n).padStart(12, '0')}`;
})();
let contador = 0;
const nuevoUuid = () => `ee100000-0000-4000-8000-${String(++contador).padStart(12, '0')}`;

const tokenDe = (roles: string[], clinicaId: string, sedes = [SEDE_1]) =>
  firmarToken(m4.par, claimsBase({ roles, clinicaId, sedes }));
const como = (token: string, r: request.Test, sede: string | null = SEDE_1) => {
  r.set('Authorization', `Bearer ${token}`);
  return sede ? r.set('X-Sede-Id', sede) : r;
};
const ajustar = (token: string, cuerpo: object, sede: string | null = SEDE_1) =>
  como(token, request(m4.url).post('/api/ajustes'), sede).send(cuerpo);
const existencias = (token: string, consulta = '', sede: string | null = SEDE_1) =>
  como(token, request(m4.url).get(`/api/existencias${consulta}`), sede);
const kardex = (token: string, productoId: string, loteId?: string) =>
  como(
    token,
    request(m4.url).get(
      `/api/kardex?productoId=${productoId}&desde=2026-12-01&hasta=2026-12-31${
        loteId ? `&loteId=${loteId}` : ''
      }`,
    ),
  );

interface Escenario {
  clinicaId: string;
  auxiliar: string;
  administrador: string;
  amoxicilina: string;
  version: number;
}

/** Una clínica nueva con amoxicilina (maneja lote), con stock mínimo 0 en la sede. */
async function escenario(): Promise<Escenario> {
  const clinicaId = nuevaClinica();
  const administrador = tokenDe(['ADMIN_CLINICA'], clinicaId, [SEDE_1, SEDE_2]);
  const r = await como(administrador, request(m4.url).post('/admin/productos'), null)
    .send({
      codigo: 'AMX-250',
      nombre: 'Amoxicilina 250 mg',
      presentacion: 'Caja',
      categoria: 'MEDICAMENTO',
      unidad: 'TABLETA',
      facturableEnAtencion: true,
      precioBase: '1200.00',
      categoriaImpuesto: 'EXCLUIDO',
    })
    .expect(201);
  return {
    clinicaId,
    auxiliar: tokenDe(['AUX_FARMACIA'], clinicaId, [SEDE_1, SEDE_2]),
    administrador,
    amoxicilina: r.body.productoId,
    version: r.body.version,
  };
}

const sembrar = (
  e: Escenario,
  codigoLote: string,
  fechaVencimiento: string | null,
  cantidadDisponible: string,
  sedeId = SEDE_1,
) =>
  m4.inventario.sembrarLote({
    id: nuevoUuid(),
    clinicaId: e.clinicaId,
    sedeId,
    productoId: e.amoxicilina,
    codigoLote,
    fechaVencimiento,
    cantidadDisponible,
  });
const saldoDe = (loteId: string) => m4.inventario.lotes.get(loteId)?.cantidadDisponible;
const pedido = (e: Escenario, loteId: string, cambios: Record<string, unknown> = {}) => ({
  productoId: e.amoxicilina,
  loteId,
  tipo: 'NEGATIVO',
  cantidad: '2',
  motivo: 'DANO',
  ...cambios,
});

beforeAll(async () => {
  m4 = await crearAppInventario({ eventos: true });
});
afterAll(async () => {
  await m4.app.close();
});

describe('M4-005 · Registrar ajuste de inventario (e2e)', () => {
  it('Escenario «Conteo»: lote con 10, se cuentan 8 → 201 AJUSTE NEGATIVO de 2 con motivo CONTEO_FISICO y el lote queda en 8', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '10.00');
    const r = await ajustar(e.auxiliar, {
      productoId: e.amoxicilina,
      loteId: lote.id,
      cantidadContada: '8',
      motivo: 'CONTEO_FISICO',
    }).expect(201);
    expect(r.body).toEqual({
      ajusteId: expect.any(String),
      tipo: 'NEGATIVO',
      cantidad: '2.00',
      saldoLote: '8.00',
    });
    expect(saldoDe(lote.id)).toBe('8.00');
    const guardado = m4.inventario.ajustes.find((a) => a.id === r.body.ajusteId);
    expect(guardado).toMatchObject({
      tipo: 'NEGATIVO',
      cantidad: '2.00',
      cantidadContada: '8.00',
      motivo: 'CONTEO_FISICO',
    });
    const linea = (await kardex(e.auxiliar, e.amoxicilina, lote.id).expect(200)).body.items[0];
    expect(linea).toMatchObject({
      tipo: 'AJUSTE_NEGATIVO',
      cantidad: '-2.00',
      saldoLote: '8.00',
      origenTipo: 'AJUSTE',
    });
  });

  it('Escenario «Baja por vencimiento»: lote vencido con 5, se dan de baja → queda en 0 con motivo VENCIMIENTO', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-VIEJO', '2026-12-03', '5.00');
    const r = await ajustar(
      e.auxiliar,
      pedido(e, lote.id, { cantidad: '5', motivo: 'VENCIMIENTO' }),
    ).expect(201);
    expect(r.body).toMatchObject({ tipo: 'NEGATIVO', cantidad: '5.00', saldoLote: '0.00' });
    expect(saldoDe(lote.id)).toBe('0.00');
    expect(m4.inventario.ajustes.find((a) => a.id === r.body.ajusteId)?.motivo).toBe('VENCIMIENTO');
    const linea = m4.inventario.movimientos.find((m) => m.origenId === r.body.ajusteId);
    expect(linea?.referencia).toContain('Vencimiento');
  });

  it('Escenario «Corrige negativo»: lote en −3 tras una venta, se ajusta +3 con motivo CORRECCION → queda en 0 y la alerta desaparece', async () => {
    const e = await escenario();
    const venta = construirSobre({
      tipoEvento: 'VENTA_MOSTRADOR_REGISTRADA',
      moduloOrigen: 'FACTURACION',
      clinicaId: e.clinicaId,
      zonaHoraria: 'America/Bogota',
      correlacionId: nuevoUuid(),
      ocurridoEn: new Date('2026-12-04T15:20:00Z'),
      eventoId: nuevoUuid(),
      datos: {
        ventaId: nuevoUuid(),
        sedeId: SEDE_1,
        registradaEn: '2026-12-04T10:20:00-05:00',
        items: [
          { lineaId: nuevoUuid(), productoId: e.amoxicilina, cantidad: '3', unidad: 'TABLETA' },
        ],
      },
    });
    const canal = new CanalFalso();
    await m4.consumidorVenta!.manejarMensaje(canal as never, mensajeFalso(venta, {}) as never);
    const lote = m4.inventario.lote(e.clinicaId, SEDE_1, e.amoxicilina, 'SIN-LOTE')!;
    expect(lote.cantidadDisponible).toBe('-3.00');
    const negativas = () =>
      como(e.auxiliar, request(m4.url).get('/api/alertas'))
        .query({ tipo: 'EXISTENCIA_NEGATIVA' })
        .expect(200);
    expect((await negativas()).body.items).toEqual([
      expect.objectContaining({
        tipo: 'EXISTENCIA_NEGATIVA',
        producto: expect.objectContaining({ productoId: e.amoxicilina }),
        lote: { loteId: lote.id, codigoLote: 'SIN-LOTE' },
        cantidad: '-3.00',
      }),
    ]);
    const antes = await existencias(e.auxiliar, '?soloBajoMinimo=true').expect(200);
    expect(antes.body.items.map((i: { productoId: string }) => i.productoId)).toEqual([
      e.amoxicilina,
    ]);
    expect(antes.body.items[0].lotes[0]).toMatchObject({ negativo: true });

    const r = await ajustar(
      e.auxiliar,
      pedido(e, lote.id, { tipo: 'POSITIVO', cantidad: '3', motivo: 'CORRECCION' }),
    ).expect(201);
    expect(r.body).toMatchObject({ tipo: 'POSITIVO', cantidad: '3.00', saldoLote: '0.00' });
    expect((await negativas()).body.items).toEqual([]);

    const despues = await existencias(e.auxiliar, '?soloBajoMinimo=true').expect(200);
    expect(despues.body.items).toEqual([]);
    const fila = (await existencias(e.auxiliar, '?q=amox').expect(200)).body.items[0];
    expect(fila).toMatchObject({ existencia: '0.00', bajoMinimo: false });
  });

  it('Escenario «Excede»: lote con 2, ajuste negativo de 5 → 409 AJUSTE_EXCEDE_EXISTENCIA con el aviso de la spec y nada cambia', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '2.00');
    const r = await ajustar(e.auxiliar, pedido(e, lote.id, { cantidad: '5' })).expect(409);
    expect(r.body).toMatchObject({
      codigoError: 'AJUSTE_EXCEDE_EXISTENCIA',
      mensaje: MENSAJE_EXCEDE,
    });
    expect(saldoDe(lote.id)).toBe('2.00');
    expect(m4.inventario.ajustes.filter((a) => a.clinicaId === e.clinicaId)).toHaveLength(0);
    expect(m4.inventario.movimientos.filter((m) => m.clinicaId === e.clinicaId)).toHaveLength(0);
  });

  it('Escenario «Daño»: lote con 10, ajuste negativo de 2 con motivo DANO → el lote queda en 8 y el kardex muestra el ajuste con el motivo daño', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '10.00');
    const r = await ajustar(e.auxiliar, pedido(e, lote.id)).expect(201);
    expect(r.body).toMatchObject({ tipo: 'NEGATIVO', cantidad: '2.00', saldoLote: '8.00' });
    const kx = (await kardex(e.auxiliar, e.amoxicilina, lote.id).expect(200)).body.items;
    expect(kx).toHaveLength(1);
    expect(kx[0]).toMatchObject({
      tipo: 'AJUSTE_NEGATIVO',
      cantidad: '-2.00',
      saldoLote: '8.00',
      origenId: r.body.ajusteId,
      referencia: 'Ajuste · Daño',
    });
  });

  it('caso límite «Un ajuste no se edita ni se borra: se compensa con otro»: no hay rutas PUT, PATCH ni DELETE y un error se compensa con otro ajuste', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '10.00');
    const r = await ajustar(e.auxiliar, pedido(e, lote.id)).expect(201);
    for (const metodo of ['put', 'patch', 'delete'] as const) {
      await como(e.auxiliar, request(m4.url)[metodo](`/api/ajustes/${r.body.ajusteId}`)).expect(
        404,
      );
      await como(e.auxiliar, request(m4.url)[metodo]('/api/ajustes')).expect(404);
    }
    await ajustar(
      e.auxiliar,
      pedido(e, lote.id, { tipo: 'POSITIVO', motivo: 'CORRECCION' }),
    ).expect(201);
    expect(saldoDe(lote.id)).toBe('10.00');
    expect(
      m4.inventario.movimientos.filter((m) => m.loteId === lote.id).map((m) => m.cantidad),
    ).toEqual(['-2.00', '2.00']);
  });

  it('caso límite «El motivo otro exige observación»: OTRO sin observación → 400 DATOS_INVALIDOS con el campo; con observación se registra', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '10.00');
    const r = await ajustar(e.auxiliar, pedido(e, lote.id, { motivo: 'OTRO' })).expect(400);
    expect(r.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', mensaje: MENSAJE_DATOS });
    expect(r.body.detalles.map((d: { campo: string }) => d.campo)).toEqual(['observacion']);
    expect(saldoDe(lote.id)).toBe('10.00');
    await ajustar(
      e.auxiliar,
      pedido(e, lote.id, { motivo: 'OTRO', observacion: 'Muestra para el laboratorio' }),
    ).expect(201);
    expect(saldoDe(lote.id)).toBe('8.00');
  });

  it('FR-001: auxiliar de farmacia y administrador pueden ajustar; otros roles no (403 PROHIBIDO) y sin token 401', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '10.00');
    for (const rol of ['AUX_FARMACIA', 'ADMIN_CLINICA']) {
      await ajustar(tokenDe([rol], e.clinicaId), pedido(e, lote.id, { cantidad: '1' })).expect(201);
    }
    for (const rol of ['RECEPCIONISTA', 'VETERINARIO']) {
      const r = await ajustar(tokenDe([rol], e.clinicaId), pedido(e, lote.id)).expect(403);
      expect(r.body.codigoError).toBe('PROHIBIDO');
    }
    await request(m4.url).post('/api/ajustes').send(pedido(e, lote.id)).expect(401);
    expect(saldoDe(lote.id)).toBe('8.00');
  });

  it('FR-001: exige X-Sede-Id y que sea una de las sedes del token (403 SEDE_NO_PERMITIDA); el lote es de la sede activa', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '10.00');
    const otra = sembrar(e, 'AMX-B', '2027-06-30', '10.00', SEDE_2);
    const sinSede = await ajustar(e.auxiliar, pedido(e, lote.id), null).expect(403);
    expect(sinSede.body.codigoError).toBe('SEDE_NO_PERMITIDA');
    const ajena = await ajustar(
      tokenDe(['AUX_FARMACIA'], e.clinicaId, [SEDE_1]),
      pedido(e, otra.id),
      SEDE_2,
    ).expect(403);
    expect(ajena.body).toMatchObject({ codigoError: 'SEDE_NO_PERMITIDA', mensaje: MENSAJE_SEDE });
    // El lote de la sede 2 no se puede ajustar con la sede 1 activa.
    const r = await ajustar(e.auxiliar, pedido(e, otra.id)).expect(404);
    expect(r.body).toMatchObject({ codigoError: 'LOTE_NO_ENCONTRADO', mensaje: MENSAJE_LOTE });
    expect(saldoDe(otra.id)).toBe('10.00');
    // Con la sede 2 activa sí.
    await ajustar(e.auxiliar, pedido(e, otra.id), SEDE_2).expect(201);
    expect(saldoDe(otra.id)).toBe('8.00');
  });

  it('FR-001: un conteo mayor que el sistema es un ajuste POSITIVO con la diferencia; contar lo mismo no tiene nada que ajustar (400)', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '10.00');
    const cuerpo = { productoId: e.amoxicilina, loteId: lote.id, motivo: 'CONTEO_FISICO' };
    const mas = await ajustar(e.auxiliar, { ...cuerpo, cantidadContada: '12.50' }).expect(201);
    expect(mas.body).toMatchObject({ tipo: 'POSITIVO', cantidad: '2.50', saldoLote: '12.50' });
    const igual = await ajustar(e.auxiliar, { ...cuerpo, cantidadContada: '12.50' }).expect(400);
    expect(igual.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(m4.inventario.movimientos.filter((m) => m.loteId === lote.id)).toHaveLength(1);
  });

  it('FR-001: producto inexistente, de otra clínica o archivado → 404 PRODUCTO_NO_ENCONTRADO; lote inexistente o de otro producto → 404 LOTE_NO_ENCONTRADO', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '10.00');
    const ajeno = await escenario();
    for (const productoId of [UUID_INEXISTENTE, ajeno.amoxicilina]) {
      const r = await ajustar(e.auxiliar, pedido(e, lote.id, { productoId })).expect(404);
      expect(r.body).toMatchObject({
        codigoError: 'PRODUCTO_NO_ENCONTRADO',
        mensaje: MENSAJE_PRODUCTO,
      });
    }
    const sinLote = await ajustar(e.auxiliar, pedido(e, UUID_INEXISTENTE)).expect(404);
    expect(sinLote.body.codigoError).toBe('LOTE_NO_ENCONTRADO');
    // Aislamiento: el lote de otra clínica no se ajusta aunque el producto sea propio.
    const loteAjeno = m4.inventario.sembrarLote({
      id: nuevoUuid(),
      clinicaId: ajeno.clinicaId,
      sedeId: SEDE_1,
      productoId: ajeno.amoxicilina,
      codigoLote: 'X-1',
      fechaVencimiento: '2027-06-30',
      cantidadDisponible: '10.00',
    });
    const r = await ajustar(e.auxiliar, pedido(e, loteAjeno.id)).expect(404);
    expect(r.body.codigoError).toBe('LOTE_NO_ENCONTRADO');
    expect(saldoDe(loteAjeno.id)).toBe('10.00');

    await como(
      e.administrador,
      request(m4.url).patch(`/admin/productos/${e.amoxicilina}/archivar`),
      null,
    )
      .send({ version: e.version })
      .expect(200);
    const archivado = await ajustar(e.auxiliar, pedido(e, lote.id)).expect(404);
    expect(archivado.body.codigoError).toBe('PRODUCTO_NO_ENCONTRADO');
    expect(saldoDe(lote.id)).toBe('10.00');
  });

  it('FR-001: cantidad inválida (cero, negativa, 3 decimales, número JSON) → 400 CANTIDAD_INVALIDA con el campo', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '10.00');
    for (const cantidad of ['0', '-1', '1.234', 'abc', 2]) {
      const r = await ajustar(e.auxiliar, pedido(e, lote.id, { cantidad })).expect(400);
      expect(r.body).toMatchObject({ codigoError: 'CANTIDAD_INVALIDA', mensaje: MENSAJE_CANTIDAD });
      expect(r.body.detalles[0].campo).toBe('cantidad');
    }
    const contada = await ajustar(e.auxiliar, {
      productoId: e.amoxicilina,
      loteId: lote.id,
      cantidadContada: '-1',
      motivo: 'CONTEO_FISICO',
    }).expect(400);
    expect(contada.body.codigoError).toBe('CANTIDAD_INVALIDA');
    expect(saldoDe(lote.id)).toBe('10.00');
  });

  it('FR-001: datos inválidos → 400 DATOS_INVALIDOS con todos los campos marcados (ids, tipo, motivo, campo desconocido)', async () => {
    const e = await escenario();
    const r = await ajustar(e.auxiliar, {
      productoId: 'no-es-uuid',
      loteId: 'tampoco',
      tipo: 'MEDIO',
      cantidad: '1',
      motivo: 'INVENTADO',
    }).expect(400);
    expect(r.body).toMatchObject({ codigoError: 'DATOS_INVALIDOS', mensaje: MENSAJE_DATOS });
    expect(r.body.detalles.map((d: { campo: string }) => d.campo).sort()).toEqual([
      'loteId',
      'motivo',
      'productoId',
      'tipo',
    ]);
    const extra = await ajustar(e.auxiliar, { ...pedido(e, UUID_INEXISTENTE), clinicaId: 'x' });
    expect(extra.status).toBe(400);
    expect(extra.body.codigoError).toBe('DATOS_INVALIDOS');
  });

  it('FR-002: cada motivo se acepta (incluido DEVOLUCION_CLIENTE, que usará M3-014) y sin motivo → 400 DATOS_INVALIDOS', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '100.00');
    const motivos = ['VENCIMIENTO', 'DANO', 'PERDIDA', 'DEVOLUCION_CLIENTE', 'CORRECCION'];
    for (const motivo of motivos) {
      await ajustar(e.auxiliar, pedido(e, lote.id, { cantidad: '1', motivo })).expect(201);
    }
    await ajustar(e.auxiliar, pedido(e, lote.id, { motivo: 'OTRO', observacion: 'x' })).expect(201);
    await ajustar(e.auxiliar, {
      productoId: e.amoxicilina,
      loteId: lote.id,
      cantidadContada: '90',
      motivo: 'CONTEO_FISICO',
    }).expect(201);
    const sin = await ajustar(e.auxiliar, pedido(e, lote.id, { motivo: undefined })).expect(400);
    expect(sin.body.detalles[0].campo).toBe('motivo');
  });

  it('FR-002: DEVOLUCION_CLIENTE como ajuste positivo deja el motivo en el kardex', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '4.00');
    const r = await ajustar(
      e.auxiliar,
      pedido(e, lote.id, { tipo: 'POSITIVO', cantidad: '1', motivo: 'DEVOLUCION_CLIENTE' }),
    ).expect(201);
    expect(r.body.saldoLote).toBe('5.00');
    const linea = (await kardex(e.auxiliar, e.amoxicilina, lote.id).expect(200)).body.items[0];
    expect(linea).toMatchObject({
      tipo: 'AJUSTE_POSITIVO',
      referencia: 'Ajuste · Devolución del cliente',
    });
  });

  it('FR-003: un ajuste negativo igual a la existencia se acepta (queda en 0); un centavo de más se rechaza; un lote negativo no admite otro negativo', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '2.00');
    await ajustar(e.auxiliar, pedido(e, lote.id, { cantidad: '2.01' })).expect(409);
    await ajustar(e.auxiliar, pedido(e, lote.id, { cantidad: '2.00' })).expect(201);
    expect(saldoDe(lote.id)).toBe('0.00');
    const negativo = sembrar(e, 'AMX-NEG', '2027-06-30', '-3.00');
    const r = await ajustar(e.auxiliar, pedido(e, negativo.id, { cantidad: '1' })).expect(409);
    expect(r.body.codigoError).toBe('AJUSTE_EXCEDE_EXISTENCIA');
    expect(saldoDe(negativo.id)).toBe('-3.00');
  });

  it('FR-003 / NFR-001: ajustes negativos simultáneos al mismo lote no lo dejan por debajo de cero (6 de existencia, 5 ajustes de 2 → 3 pasan y 2 se rechazan)', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '6.00');
    const respuestas = await Promise.all(
      Array.from({ length: 5 }, () => ajustar(e.auxiliar, pedido(e, lote.id))),
    );
    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 201, 201, 409, 409]);
    expect(saldoDe(lote.id)).toBe('0.00');
    expect(m4.inventario.ajustes.filter((a) => a.loteId === lote.id)).toHaveLength(3);
  });

  it('FR-004: el ajuste positivo escribe AJUSTE_POSITIVO y el negativo AJUSTE_NEGATIVO en el kardex, con origen AJUSTE, saldo, autor y hora del servidor', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '10.00');
    await ajustar(
      e.auxiliar,
      pedido(e, lote.id, { tipo: 'POSITIVO', cantidad: '1.50', motivo: 'CORRECCION' }),
    ).expect(201);
    await ajustar(e.auxiliar, pedido(e, lote.id, { cantidad: '0.25', motivo: 'PERDIDA' })).expect(
      201,
    );
    const kx = (await kardex(e.auxiliar, e.amoxicilina, lote.id).expect(200)).body.items;
    expect(kx).toHaveLength(2);
    expect(kx[0]).toMatchObject({
      tipo: 'AJUSTE_POSITIVO',
      cantidad: '1.50',
      saldoLote: '11.50',
      origenTipo: 'AJUSTE',
      referencia: 'Ajuste · Corrección',
    });
    expect(kx[1]).toMatchObject({
      tipo: 'AJUSTE_NEGATIVO',
      cantidad: '-0.25',
      saldoLote: '11.25',
      referencia: 'Ajuste · Pérdida',
    });
    expect(kx[0].registradoPor).toBeTruthy();
    expect(kx[0].ocurridoEn).toContain('2026-12-04T10:30:00');
  });

  it('BR-001: todo ajuste lleva motivo y queda en el kardex; uno rechazado no deja nada', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '10.00');
    await ajustar(e.auxiliar, pedido(e, lote.id, { motivo: undefined })).expect(400);
    await ajustar(e.auxiliar, pedido(e, lote.id, { cantidad: '99' })).expect(409);
    expect(m4.inventario.ajustes.filter((a) => a.clinicaId === e.clinicaId)).toHaveLength(0);
    expect(m4.inventario.movimientos.filter((m) => m.clinicaId === e.clinicaId)).toHaveLength(0);
    const r = await ajustar(e.auxiliar, pedido(e, lote.id)).expect(201);
    const ajuste = m4.inventario.ajustes.find((a) => a.id === r.body.ajusteId);
    expect(ajuste?.motivo).toBe('DANO');
    expect(m4.inventario.movimientos.filter((m) => m.origenId === r.body.ajusteId)).toHaveLength(1);
  });

  it('NFR-001: la auditoría guarda quién (token), cuándo (reloj fijo), clínica, sede, producto, lote, tipo, cantidad y motivo', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '10.00');
    const r = await ajustar(
      e.auxiliar,
      pedido(e, lote.id, { observacion: 'Se cayó la caja' }),
    ).expect(201);
    const ajuste = m4.inventario.ajustes.find((a) => a.id === r.body.ajusteId);
    expect(ajuste).toMatchObject({
      clinicaId: e.clinicaId,
      sedeId: SEDE_1,
      productoId: e.amoxicilina,
      loteId: lote.id,
      tipo: 'NEGATIVO',
      cantidad: '2.00',
      motivo: 'DANO',
      observacion: 'Se cayó la caja',
    });
    expect(ajuste?.registradoPor).toBeTruthy();
    expect(ajuste?.registradoEn.toISOString()).toBe('2026-12-04T15:30:00.000Z');
  });

  it('NFR-001: todo o nada: si falla el movimiento del kardex no queda el ajuste ni cambia el lote', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '10.00');
    m4.inventario.fallosDeMoverPendientes = 1;
    const r = await ajustar(e.auxiliar, pedido(e, lote.id));
    expect(r.status).toBeLessThan(600);
    expect(r.status).not.toBe(201);
    expect(saldoDe(lote.id)).toBe('10.00');
    expect(m4.inventario.ajustes.filter((a) => a.loteId === lote.id)).toHaveLength(0);
    expect(m4.inventario.movimientos.filter((m) => m.loteId === lote.id)).toHaveLength(0);
  });

  it('SC-001: el 100% de los ajustes queda en el kardex con su motivo (7 motivos, 7 movimientos)', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-A', '2027-06-30', '50.00');
    const motivos = ['VENCIMIENTO', 'DANO', 'PERDIDA', 'DEVOLUCION_CLIENTE', 'CORRECCION', 'OTRO'];
    for (const motivo of motivos) {
      await ajustar(
        e.auxiliar,
        pedido(e, lote.id, { cantidad: '1', motivo, observacion: 'detalle' }),
      ).expect(201);
    }
    await ajustar(e.auxiliar, {
      productoId: e.amoxicilina,
      loteId: lote.id,
      cantidadContada: '40',
      motivo: 'CONTEO_FISICO',
    }).expect(201);
    const kx = (await kardex(e.auxiliar, e.amoxicilina, lote.id).expect(200)).body.items;
    expect(kx).toHaveLength(7);
    expect(kx.every((l: { referencia: string }) => l.referencia.startsWith('Ajuste · '))).toBe(
      true,
    );
    expect(m4.inventario.ajustes.filter((a) => a.loteId === lote.id)).toHaveLength(7);
  });

  it('Lote en 0: GET /api/ajustes/lotes lista también el lote en 0 (M4-004 no lo lista) y un conteo de 4 lo deja en 4 con un ajuste POSITIVO', async () => {
    const e = await escenario();
    const lote = sembrar(e, 'AMX-CERO', '2027-06-30', '0.00');
    sembrar(e, 'AMX-A', '2027-03-31', '7.00');
    sembrar(e, 'AMX-OTRA-SEDE', '2027-03-31', '9.00', SEDE_2);
    // La lista normal de existencias no cambia: no trae el lote en 0.
    const fila = (await existencias(e.auxiliar, '?q=amox').expect(200)).body.items[0];
    expect(fila.lotes.map((l: { codigoLote: string }) => l.codigoLote)).toEqual(['AMX-A']);

    const r = await como(
      e.auxiliar,
      request(m4.url).get(`/api/ajustes/lotes?productoId=${e.amoxicilina}`),
    ).expect(200);
    expect(r.body.items.map((l: { codigoLote: string }) => l.codigoLote)).toEqual([
      'AMX-A',
      'AMX-CERO',
    ]);
    expect(r.body.items[1]).toEqual({
      loteId: lote.id,
      codigoLote: 'AMX-CERO',
      fechaVencimiento: '2027-06-30',
      cantidadDisponible: '0.00',
      vencido: false,
      negativo: false,
    });
    const ajuste = await ajustar(e.auxiliar, {
      productoId: e.amoxicilina,
      loteId: lote.id,
      cantidadContada: '4',
      motivo: 'CONTEO_FISICO',
    }).expect(201);
    expect(ajuste.body).toMatchObject({ tipo: 'POSITIVO', cantidad: '4.00', saldoLote: '4.00' });
    expect(saldoDe(lote.id)).toBe('4.00');
  });

  it('Lote en 0: GET /api/ajustes/lotes valida el producto (400, 404), la sede (403), el rol (403) y el token (401)', async () => {
    const e = await escenario();
    const lotes = (token: string, consulta: string, sede: string | null = SEDE_1) =>
      como(token, request(m4.url).get(`/api/ajustes/lotes${consulta}`), sede);
    expect((await lotes(e.auxiliar, '').expect(400)).body.codigoError).toBe('DATOS_INVALIDOS');
    expect((await lotes(e.auxiliar, '?productoId=x').expect(400)).body.codigoError).toBe(
      'DATOS_INVALIDOS',
    );
    expect(
      (await lotes(e.auxiliar, `?productoId=${UUID_INEXISTENTE}`).expect(404)).body.codigoError,
    ).toBe('PRODUCTO_NO_ENCONTRADO');
    const ajeno = await escenario();
    await lotes(e.auxiliar, `?productoId=${ajeno.amoxicilina}`).expect(404);
    expect(
      (await lotes(e.auxiliar, `?productoId=${e.amoxicilina}`, null).expect(403)).body.codigoError,
    ).toBe('SEDE_NO_PERMITIDA');
    await lotes(tokenDe(['VETERINARIO'], e.clinicaId), `?productoId=${e.amoxicilina}`).expect(403);
    await request(m4.url).get(`/api/ajustes/lotes?productoId=${e.amoxicilina}`).expect(401);
    await lotes(e.administrador, `?productoId=${e.amoxicilina}`).expect(200);
  });

  it('/docs-json documenta POST /api/ajustes con roles, cabecera de sede y errores', async () => {
    const docs = (await request(m4.url).get('/docs-json').expect(200)).body;
    expect(Object.keys(docs.paths['/api/ajustes'])).toEqual(['post']);
    const post = docs.paths['/api/ajustes'].post;
    expect(post.description).toContain('AUX_FARMACIA');
    expect(post.description).toContain('DEVOLUCION_CLIENTE');
    expect(post.parameters.map((p: { name: string }) => p.name)).toContain('X-Sede-Id');
    expect(post.responses['409'].description).toContain('AJUSTE_EXCEDE_EXISTENCIA');
    expect(post.responses['404'].description).toContain('LOTE_NO_ENCONTRADO');
    expect(post.responses['400'].description).toContain('CANTIDAD_INVALIDA');
  });
});
