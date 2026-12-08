// Feature M4-010
// Descontar productos vendidos, de punta a punta: la app de M4 con los módulos REALES de catálogo e
// inventario, el consumidor REAL de `VENTA_MOSTRADOR_REGISTRADA` y el inbox real (ProcesarEventoService)
// sobre acceso a datos en memoria. La mensajería se entrega con el doble de amqplib que usan las pruebas de
// la base (`CanalFalso` y `mensajeFalso`): se prueba ack, reintento y DLQ sin RabbitMQ. El efecto se lee por
// la API de existencias y kardex de M4-004. Reloj fijo (2026-12-04 10:30 en Bogotá).
import request from 'supertest';
import { Producto } from '../../src/domain/model/catalogo/producto';
import { construirSobre, type SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { crearAppInventario, type AppInventario } from '../support/app-inventario';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { claimsBase, firmarToken, SEDE_1, SEDE_2 } from '../support/tokens';

const COLA = 'farmacia.venta-mostrador-registrada';
const DLQ = `${COLA}.dlq`;
const REINTENTO = `${COLA}.retry.30s`;
const REGISTRADA = '2026-12-04T10:20:00-05:00';

let m4: AppInventario;
let contador = 0;
const nuevoUuid = () => `ee100000-0000-4000-8000-${String(++contador).padStart(12, '0')}`;
const nuevaClinica = () => `d1d1d1d1-0000-4000-8000-${String(++contador).padStart(12, '0')}`;

const tokenDe = (roles: string[], clinicaId: string) =>
  firmarToken(m4.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1, SEDE_2] }));
const como = (token: string, r: request.Test, sede: string = SEDE_1) =>
  r.set('Authorization', `Bearer ${token}`).set('X-Sede-Id', sede);
const existencias = (token: string, consulta = '') =>
  como(token, request(m4.url).get(`/api/existencias${consulta}`));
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
  /** Alimento que maneja lote. */
  alimento: string;
  /** Gasas: producto de insumo sin manejo de lote. */
  gasas: string;
}

async function crearProducto(token: string, cuerpo: object): Promise<string> {
  const r = await request(m4.url)
    .post('/admin/productos')
    .set('Authorization', `Bearer ${token}`)
    .send({
      presentacion: 'Bolsa',
      unidad: 'BOLSA',
      facturableEnAtencion: false,
      precioBase: '35000.00',
      categoriaImpuesto: 'GENERAL',
      ...cuerpo,
    })
    .expect(201);
  return r.body.productoId;
}

async function escenario(): Promise<Escenario> {
  const clinicaId = nuevaClinica();
  const administrador = tokenDe(['ADMIN_CLINICA'], clinicaId);
  return {
    clinicaId,
    auxiliar: tokenDe(['AUX_FARMACIA'], clinicaId),
    alimento: await crearProducto(administrador, {
      codigo: 'ALIM-15',
      nombre: 'Alimento perro adulto 15 kg',
      categoria: 'ALIMENTO',
      manejaLote: true,
    }),
    gasas: await crearProducto(administrador, {
      codigo: 'GASAS-1',
      nombre: 'Gasas estériles',
      categoria: 'INSUMO',
      unidad: 'UNIDAD',
    }),
  };
}

const sembrar = (
  e: Escenario,
  productoId: string,
  codigoLote: string,
  fechaVencimiento: string | null,
  cantidadDisponible: string,
  sedeId = SEDE_1,
) =>
  m4.inventario.sembrarLote({
    id: nuevoUuid(),
    clinicaId: e.clinicaId,
    sedeId,
    productoId,
    codigoLote,
    fechaVencimiento,
    cantidadDisponible,
  });
const saldoDe = (loteId: string) => m4.inventario.lotes.get(loteId)?.cantidadDisponible;
const movimientosDe = (e: Escenario) =>
  m4.inventario.movimientos.filter((m) => m.clinicaId === e.clinicaId);

const linea = (e: Escenario, cambios: Record<string, unknown> = {}): Record<string, unknown> => ({
  lineaId: nuevoUuid(),
  productoId: e.alimento,
  cantidad: '2',
  unidad: 'BOLSA',
  ...cambios,
});

const sobreDe = (
  e: Escenario,
  items: unknown[],
  datos: Record<string, unknown> = {},
): SobreEvento =>
  construirSobre({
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
      registradaEn: REGISTRADA,
      items,
      ...datos,
    },
  });

/** Entrega el mensaje al consumidor real y devuelve el canal para ver ack, reintento o DLQ. */
async function entregar(sobre: SobreEvento, headers: Record<string, unknown> = {}) {
  const canal = new CanalFalso();
  const mensaje = mensajeFalso(sobre, headers);
  await m4.consumidorVenta!.manejarMensaje(canal as never, mensaje as never);
  return { canal, mensaje };
}
const enDlq = (canal: CanalFalso) => canal.publicaciones.find((p) => p.routingKey === DLQ);

beforeAll(async () => {
  m4 = await crearAppInventario({ eventos: true });
});
afterAll(async () => {
  await m4.app.close();
});

describe('M4-010 · Descontar productos vendidos (e2e)', () => {
  it('el consumidor escucha la cola del contrato (farmacia.venta-mostrador-registrada) con su .retry.30s y .dlq', () => {
    expect(m4.consumidorVenta!.configuracionCola).toMatchObject({
      cola: COLA,
      routingKey: 'facturacion.venta-mostrador.registrada',
      tipoEvento: 'VENTA_MOSTRADOR_REGISTRADA',
      feature: 'M4-010',
    });
  });

  it('Escenario «Descuento»: alimento con un lote de 10, llega una venta de 2 → el lote queda en 8 con una salida por venta visible en el kardex', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.alimento, 'AL2701', '2027-09-30', '10.00');
    const sobre = sobreDe(e, [linea(e)]);
    const { canal, mensaje } = await entregar(sobre);
    expect(canal.acks).toEqual([mensaje]);
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(lote.id)).toBe('8.00');
    expect(m4.eventosProcesados!.estadoDe(sobre.eventoId)).toBe('PROCESADO');
    const k = (await kardex(e.auxiliar, e.alimento, lote.id).expect(200)).body.items;
    expect(k).toHaveLength(1);
    expect(k[0]).toMatchObject({
      tipo: 'SALIDA_VENTA',
      cantidad: '-2.00',
      saldoLote: '8.00',
      referencia: 'Venta de mostrador',
      origenTipo: 'VENTA_MOSTRADOR',
    });
    const ex = (await existencias(e.auxiliar, '?q=alimento').expect(200)).body.items[0];
    expect(ex.existencia).toBe('8.00');
  });

  it('Escenario «Varios lotes»: lotes de 1 y de 5, llega una venta de 3 → salen 1 del primero y 2 del segundo (FEFO)', async () => {
    const e = await escenario();
    const segundo = sembrar(e, e.alimento, 'AL-B', '2027-06-30', '5.00');
    const primero = sembrar(e, e.alimento, 'AL-A', '2027-01-31', '1.00');
    const { canal } = await entregar(sobreDe(e, [linea(e, { cantidad: '3' })]));
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(primero.id)).toBe('0.00');
    expect(saldoDe(segundo.id)).toBe('3.00');
    const k1 = (await kardex(e.auxiliar, e.alimento, primero.id).expect(200)).body.items;
    const k2 = (await kardex(e.auxiliar, e.alimento, segundo.id).expect(200)).body.items;
    expect(k1[0]).toMatchObject({ tipo: 'SALIDA_VENTA', cantidad: '-1.00' });
    expect(k2[0]).toMatchObject({ tipo: 'SALIDA_VENTA', cantidad: '-2.00' });
  });

  it('Escenario «No alcanza»: un lote con 1, llega una venta de 3 → sale 1 del lote y 2 del lote técnico, que queda en -2 y se ve como negativo (alerta)', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.alimento, 'AL2701', '2027-09-30', '1.00');
    const { canal } = await entregar(sobreDe(e, [linea(e, { cantidad: '3' })]));
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(lote.id)).toBe('0.00');
    const tecnico = [...m4.inventario.lotes.values()].find(
      (l) => l.clinicaId === e.clinicaId && l.esTecnico,
    )!;
    expect(tecnico).toMatchObject({ codigoLote: 'SIN-LOTE', cantidadDisponible: '-2.00' });
    const ex = (await existencias(e.auxiliar, '?q=alimento').expect(200)).body.items[0];
    expect(ex.lotes.find((l: { loteId: string }) => l.loteId === tecnico.id)).toMatchObject({
      cantidadDisponible: '-2.00',
      negativo: true,
    });
    const k = (await kardex(e.auxiliar, e.alimento, tecnico.id).expect(200)).body.items;
    expect(k[0]).toMatchObject({ tipo: 'SALIDA_VENTA', cantidad: '-2.00', saldoLote: '-2.00' });
  });

  it('Escenario «Solo vencidos»: un único lote vencido con existencia, llega una venta de 2 → no se toca el vencido y salen 2 del técnico, en negativo', async () => {
    const e = await escenario();
    const vencido = sembrar(e, e.alimento, 'AL-VIEJO', '2026-12-03', '6.00');
    const tecnico = sembrar(e, e.alimento, 'SIN-LOTE', null, '0.00');
    const { canal } = await entregar(sobreDe(e, [linea(e)]));
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(vencido.id)).toBe('6.00');
    expect(saldoDe(tecnico.id)).toBe('-2.00');
    expect((await kardex(e.auxiliar, e.alimento, vencido.id).expect(200)).body.items).toHaveLength(
      0,
    );
  });

  it('Escenario «Reenvío»: la misma venta llega otra vez → no se descuenta dos veces (por evento)', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.alimento, 'AL2701', '2027-09-30', '10.00');
    const sobre = sobreDe(e, [linea(e)]);
    await entregar(sobre);
    const segunda = await entregar(sobre);
    expect(segunda.canal.acks).toHaveLength(1);
    expect(segunda.canal.publicaciones).toHaveLength(0);
    expect(saldoDe(lote.id)).toBe('8.00');
    expect(m4.inventario.movimientos.filter((m) => m.loteId === lote.id)).toHaveLength(1);
  });

  it('Escenario «Reenvío» por línea: otro evento con la misma línea (eventoId nuevo) no la reparte otra vez, aunque haya salido de dos lotes', async () => {
    const e = await escenario();
    const a = sembrar(e, e.alimento, 'AL-A', '2027-01-31', '1.00');
    const b = sembrar(e, e.alimento, 'AL-B', '2027-06-30', '5.00');
    const repetida = linea(e, { cantidad: '3' });
    const datosFijos = { ventaId: nuevoUuid() };
    await entregar(sobreDe(e, [repetida], datosFijos));
    const { canal } = await entregar(
      sobreDe(e, [repetida, linea(e, { cantidad: '1' })], datosFijos),
    );
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(a.id)).toBe('0.00');
    expect(saldoDe(b.id)).toBe('2.00');
    expect(movimientosDe(e)).toHaveLength(3);
  });

  it('Caso límite: el día del vencimiento todavía cuenta (vence hoy) y el lote que venció ayer no', async () => {
    const e = await escenario();
    const hoy = sembrar(e, e.alimento, 'AL-HOY', '2026-12-04', '5.00');
    const ayer = sembrar(e, e.alimento, 'AL-AYER', '2026-12-03', '5.00');
    await entregar(sobreDe(e, [linea(e)]));
    expect(saldoDe(hoy.id)).toBe('3.00');
    expect(saldoDe(ayer.id)).toBe('5.00');
  });

  it('Caso límite: varias líneas del mismo producto en un aviso reparten sobre el saldo que dejó la anterior', async () => {
    const e = await escenario();
    const a = sembrar(e, e.alimento, 'AL-A', '2027-01-31', '4.00');
    const b = sembrar(e, e.alimento, 'AL-B', '2027-06-30', '10.00');
    await entregar(sobreDe(e, [linea(e, { cantidad: '3' }), linea(e, { cantidad: '3' })]));
    expect(saldoDe(a.id)).toBe('0.00');
    expect(saldoDe(b.id)).toBe('8.00');
  });

  it('producto sin manejo de lote: todo sale del lote técnico SIN-LOTE', async () => {
    const e = await escenario();
    const tecnico = sembrar(e, e.gasas, 'SIN-LOTE', null, '40.00');
    const { canal } = await entregar(
      sobreDe(e, [linea(e, { productoId: e.gasas, cantidad: '5', unidad: 'UNIDAD' })]),
    );
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(tecnico.id)).toBe('35.00');
    const k = (await kardex(e.auxiliar, e.gasas, tecnico.id).expect(200)).body.items;
    expect(k[0]).toMatchObject({ tipo: 'SALIDA_VENTA', cantidad: '-5.00', saldoLote: '35.00' });
  });

  it('producto sin manejo de lote cuyo técnico aún no existe: se crea y la existencia queda negativa, visible en el kárdex (BR-001)', async () => {
    const e = await escenario();
    const { canal } = await entregar(
      sobreDe(e, [
        linea(e, { productoId: e.gasas, cantidad: '3' }),
        linea(e, { productoId: e.gasas, cantidad: '1.50' }),
      ]),
    );
    expect(canal.publicaciones).toHaveLength(0);
    const tecnicos = [...m4.inventario.lotes.values()].filter(
      (l) => l.clinicaId === e.clinicaId && l.productoId === e.gasas,
    );
    expect(tecnicos).toHaveLength(1);
    expect(tecnicos[0]).toMatchObject({
      codigoLote: 'SIN-LOTE',
      esTecnico: true,
      sedeId: SEDE_1,
      cantidadDisponible: '-4.50',
    });
    const k = (await kardex(e.auxiliar, e.gasas, tecnicos[0].id).expect(200)).body.items;
    expect(k.map((m: { saldoLote: string }) => m.saldoLote).sort()).toEqual(['-3.00', '-4.50']);
  });

  it('producto archivado: el hecho ya ocurrió y se descuenta igual (BR-001)', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.alimento, 'AL2701', '2027-09-30', '10.00');
    const administrador = tokenDe(['ADMIN_CLINICA'], e.clinicaId);
    await como(administrador, request(m4.url).patch(`/admin/productos/${e.alimento}/archivar`))
      .send({ version: 1 })
      .expect(200);
    const { canal } = await entregar(sobreDe(e, [linea(e)]));
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(lote.id)).toBe('8.00');
  });

  it('un lote de otra sede no se toca: la venta descuenta de los lotes de su sede', async () => {
    const e = await escenario();
    const otraSede = sembrar(e, e.alimento, 'AL-OTRA', '2027-01-31', '10.00', SEDE_2);
    const propio = sembrar(e, e.alimento, 'AL-PROPIO', '2027-06-30', '10.00');
    await entregar(sobreDe(e, [linea(e)]));
    expect(saldoDe(otraSede.id)).toBe('10.00');
    expect(saldoDe(propio.id)).toBe('8.00');
  });

  it('producto desconocido en la clínica → no se descuenta nada (tampoco las demás líneas) y el aviso va a la DLQ como REVISION_MANUAL con PRODUCTO_NO_ENCONTRADO', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.alimento, 'AL2701', '2027-09-30', '10.00');
    const sobre = sobreDe(e, [
      linea(e),
      linea(e, { productoId: 'ffffffff-ffff-4fff-8fff-ffffffffffff' }),
    ]);
    const { canal, mensaje } = await entregar(sobre);
    expect(canal.acks).toEqual([mensaje]);
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-estado': 'REVISION_MANUAL', 'x-codigo-error': 'PRODUCTO_NO_ENCONTRADO' },
    });
    expect(canal.publicaciones.find((p) => p.routingKey === REINTENTO)).toBeUndefined();
    expect(saldoDe(lote.id)).toBe('10.00');
    expect(movimientosDe(e)).toHaveLength(0);
    expect(m4.eventosProcesados!.estadoDe(sobre.eventoId)).toBe('REVISION_MANUAL');
  });

  it('un REVISION_MANUAL se puede reprocesar: tras corregir el dato (el producto aparece) el mismo aviso descuenta', async () => {
    const e = await escenario();
    const idFuturo = nuevoUuid();
    const lote = sembrar(e, idFuturo, 'FUT-1', '2027-09-30', '10.00');
    const sobre = sobreDe(e, [linea(e, { productoId: idFuturo, cantidad: '1' })]);
    await entregar(sobre);
    expect(m4.eventosProcesados!.estadoDe(sobre.eventoId)).toBe('REVISION_MANUAL');
    expect(saldoDe(lote.id)).toBe('10.00');
    m4.productos.productos.set(
      idFuturo,
      Producto.crear(
        {
          id: idFuturo,
          clinicaId: e.clinicaId,
          codigo: 'FUT-1',
          nombre: 'Producto que llegó después',
          presentacion: 'Bolsa',
          categoria: 'ALIMENTO',
          unidad: 'BOLSA',
          facturableEnAtencion: false,
          manejaLote: true,
          precioBase: '1000',
          categoriaImpuesto: 'EXCLUIDO',
        },
        new Date('2026-12-04T15:30:00Z'),
      ),
    );
    const { canal } = await entregar(sobre);
    expect(canal.publicaciones).toHaveLength(0);
    expect(m4.eventosProcesados!.estadoDe(sobre.eventoId)).toBe('PROCESADO');
    expect(saldoDe(lote.id)).toBe('9.00');
  });

  it('aislamiento por clínica: la venta de una clínica no descuenta lotes de otra aunque compartan sede', async () => {
    const a = await escenario();
    const b = await escenario();
    const loteDeB = sembrar(b, b.alimento, 'AL2701', '2027-09-30', '10.00');
    const { canal } = await entregar(sobreDe(a, [linea(a, { productoId: b.alimento })]));
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-codigo-error': 'PRODUCTO_NO_ENCONTRADO' },
    });
    expect(saldoDe(loteDeB.id)).toBe('10.00');
  });

  it('sobre inválido (sin clinicaId) → RECHAZADO a la DLQ sin reintentos y sin efecto', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.alimento, 'AL2701', '2027-09-30', '10.00');
    const { clinicaId: _omitida, ...sinClinica } = sobreDe(e, [linea(e)]);
    const { canal } = await entregar(sinClinica as SobreEvento);
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'SOBRE_INVALIDO' },
    });
    expect(saldoDe(lote.id)).toBe('10.00');
  });

  it.each([
    ['cantidad 0', (e: Escenario) => [linea(e), linea(e, { cantidad: '0' })]],
    [
      'cantidad con más de 2 decimales',
      (e: Escenario) => [linea(e), linea(e, { cantidad: '0.125' })],
    ],
    ['sin items', (_e: Escenario) => []],
    [
      'la misma lineaId repetida',
      (e: Escenario) => {
        const repetida = linea(e);
        return [repetida, { ...repetida, cantidad: '3' }];
      },
    ],
  ])(
    'datos inválidos (%s) → RECHAZADO con DATOS_INVALIDOS y sin descontar nada',
    async (_nombre, items) => {
      const e = await escenario();
      const lote = sembrar(e, e.alimento, 'AL2701', '2027-09-30', '10.00');
      const { canal } = await entregar(sobreDe(e, items(e)));
      expect(enDlq(canal)!.opciones).toMatchObject({
        headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'DATOS_INVALIDOS' },
      });
      expect(saldoDe(lote.id)).toBe('10.00');
      expect(movimientosDe(e)).toHaveLength(0);
    },
  );

  it('falla transitoria de la base → va a .retry.30s con x-retry-count+1, sin efecto parcial; el reintento lo aplica', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.alimento, 'AL2701', '2027-09-30', '10.00');
    const sobre = sobreDe(e, [linea(e), linea(e)]);
    m4.inventario.fallosDeMoverPendientes = 1;
    const primero = await entregar(sobre);
    expect(primero.canal.publicaciones[0]).toMatchObject({ routingKey: REINTENTO });
    expect(primero.canal.publicaciones[0].opciones).toMatchObject({
      headers: { 'x-retry-count': 1 },
    });
    expect(saldoDe(lote.id)).toBe('10.00');
    const segundo = await entregar(sobre, { 'x-retry-count': 1 });
    expect(segundo.canal.publicaciones).toHaveLength(0);
    expect(saldoDe(lote.id)).toBe('6.00');
  });

  it('NFR-001: el aviso se procesa de inmediato (menos de 5 s)', async () => {
    const e = await escenario();
    sembrar(e, e.alimento, 'AL2701', '2027-09-30', '10.00');
    const inicio = performance.now();
    await entregar(sobreDe(e, [linea(e)]));
    expect(performance.now() - inicio).toBeLessThan(5000);
  });

  it('SC-001: el 100% de lo vendido sale del inventario (5 líneas, 3 lotes, un vencido, con y sin lote, y faltante al técnico)', async () => {
    const e = await escenario();
    const vencido = sembrar(e, e.alimento, 'AL-V', '2026-10-01', '9.00');
    const l1 = sembrar(e, e.alimento, 'AL-A', '2027-01-31', '3.00');
    const l2 = sembrar(e, e.alimento, 'AL-B', '2027-06-30', '2.00');
    const tecnicoGasas = sembrar(e, e.gasas, 'SIN-LOTE', null, '20.00');
    const { canal } = await entregar(
      sobreDe(e, [
        linea(e, { cantidad: '2' }),
        linea(e, { cantidad: '4' }),
        linea(e, { cantidad: '0.50' }),
        linea(e, { productoId: e.gasas, cantidad: '4' }),
        linea(e, { productoId: e.gasas, cantidad: '1' }),
      ]),
    );
    expect(canal.publicaciones).toHaveLength(0);
    // Alimento: 6.50 pedidos; los vigentes tienen 5 → 1.50 sale del técnico.
    expect(saldoDe(vencido.id)).toBe('9.00');
    expect(saldoDe(l1.id)).toBe('0.00');
    expect(saldoDe(l2.id)).toBe('0.00');
    const tecnicoAlimento = [...m4.inventario.lotes.values()].find(
      (l) => l.clinicaId === e.clinicaId && l.productoId === e.alimento && l.esTecnico,
    )!;
    expect(tecnicoAlimento.cantidadDisponible).toBe('-1.50');
    expect(saldoDe(tecnicoGasas.id)).toBe('15.00');
    const salidas = movimientosDe(e).filter((m) => m.tipo === 'SALIDA_VENTA');
    const total = salidas
      .filter((m) => m.productoId === e.alimento)
      .reduce((suma, m) => suma + Number(m.cantidad), 0);
    expect(total).toBeCloseTo(-6.5, 2);
    expect(salidas.filter((m) => m.productoId === e.gasas)).toHaveLength(2);
  });
});
