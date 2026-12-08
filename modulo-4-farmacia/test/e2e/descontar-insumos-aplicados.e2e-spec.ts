// Feature M4-007
// Descontar insumos aplicados, de punta a punta: la app de M4 con los módulos REALES de catálogo e
// inventario, el consumidor REAL de `ATENCION_FINALIZADA` y el inbox real (ProcesarEventoService) sobre
// acceso a datos en memoria. La mensajería se entrega con el doble de amqplib que usan las pruebas de la
// base (`CanalFalso` y `mensajeFalso`): se prueba ack, reintento y DLQ sin RabbitMQ. El efecto se lee por
// la API de existencias y kardex de M4-004. Reloj fijo (2026-12-04 10:30 en Bogotá).
import request from 'supertest';
import { construirSobre, type SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { crearAppInventario, type AppInventario } from '../support/app-inventario';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { claimsBase, firmarToken, SEDE_1, SEDE_2 } from '../support/tokens';

const COLA = 'farmacia.atencion-finalizada';
const DLQ = `${COLA}.dlq`;
const REINTENTO = `${COLA}.retry.30s`;

let m4: AppInventario;
let contador = 0;
const nuevoUuid = () => `ee700000-0000-4000-8000-${String(++contador).padStart(12, '0')}`;
const nuevaClinica = () => `d7d7d7d7-0000-4000-8000-${String(++contador).padStart(12, '0')}`;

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
  /** Meloxicam inyectable: maneja lote. */
  meloxicam: string;
  /** Gasas: producto de insumo sin manejo de lote. */
  gasas: string;
}

async function crearProducto(token: string, cuerpo: object): Promise<string> {
  const r = await request(m4.url)
    .post('/admin/productos')
    .set('Authorization', `Bearer ${token}`)
    .send({
      presentacion: 'Caja',
      unidad: 'UNIDAD',
      facturableEnAtencion: true,
      precioBase: '1200.00',
      categoriaImpuesto: 'EXCLUIDO',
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
    meloxicam: await crearProducto(administrador, {
      codigo: 'MELOX-2',
      nombre: 'Meloxicam inyectable 2 ml',
      categoria: 'MEDICAMENTO',
      unidad: 'AMPOLLA',
    }),
    gasas: await crearProducto(administrador, {
      codigo: 'GASAS-1',
      nombre: 'Gasas estériles',
      categoria: 'INSUMO',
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

const insumo = (
  e: Escenario,
  loteId: string | null,
  cambios: Record<string, unknown> = {},
): Record<string, unknown> => ({
  lineaId: nuevoUuid(),
  productoId: e.meloxicam,
  loteId,
  codigoLote: loteId === null ? null : 'L2309A',
  nombre: 'Meloxicam inyectable 2 ml',
  cantidad: '1',
  unidad: 'AMPOLLA',
  facturable: true,
  precioBase: '18000.00',
  categoriaImpuesto: 'EXCLUIDO',
  ...cambios,
});

const sobreDe = (
  e: Escenario,
  insumos: unknown[],
  datos: Record<string, unknown> = {},
): SobreEvento =>
  construirSobre({
    tipoEvento: 'ATENCION_FINALIZADA',
    moduloOrigen: 'PACIENTES',
    clinicaId: e.clinicaId,
    zonaHoraria: 'America/Bogota',
    correlacionId: nuevoUuid(),
    ocurridoEn: new Date('2026-12-04T15:20:00Z'),
    eventoId: nuevoUuid(),
    datos: {
      atencionId: nuevoUuid(),
      tipo: 'URGENCIA',
      sedeId: SEDE_1,
      citaId: null,
      hospitalizacionId: null,
      iniciadaEn: '2026-12-04T09:55:00-05:00',
      finalizadaEn: '2026-12-04T10:20:00-05:00',
      mascota: {
        mascotaId: nuevoUuid(),
        nombre: 'Luna',
        especieCodigo: 'CANINO',
        tamano: 'MEDIANO',
      },
      servicios: [],
      insumos,
      ...datos,
    },
  });

/** Entrega el mensaje al consumidor real y devuelve el canal para ver ack, reintento o DLQ. */
async function entregar(sobre: SobreEvento, headers: Record<string, unknown> = {}) {
  const canal = new CanalFalso();
  const mensaje = mensajeFalso(sobre, headers);
  await m4.consumidor!.manejarMensaje(canal as never, mensaje as never);
  return { canal, mensaje };
}
const enDlq = (canal: CanalFalso) => canal.publicaciones.find((p) => p.routingKey === DLQ);

beforeAll(async () => {
  m4 = await crearAppInventario({ eventos: true });
});
afterAll(async () => {
  await m4.app.close();
});

describe('M4-007 · Descontar insumos aplicados (e2e)', () => {
  it('el consumidor escucha la cola del contrato (farmacia.atencion-finalizada) con su .retry.30s y .dlq', () => {
    expect(m4.consumidor!.configuracionCola).toMatchObject({
      cola: COLA,
      routingKey: 'pacientes.atencion.finalizada',
      tipoEvento: 'ATENCION_FINALIZADA',
      feature: 'M4-007',
    });
  });

  it('Escenario «Descuento»: lote L2309A con 10, llega 1 ampolla de ese lote → queda en 9 con una salida por atención visible en el kardex', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.meloxicam, 'L2309A', '2027-09-30', '10.00');
    const sobre = sobreDe(e, [insumo(e, lote.id)]);
    const { canal, mensaje } = await entregar(sobre);
    expect(canal.acks).toEqual([mensaje]);
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(lote.id)).toBe('9.00');
    expect(m4.eventosProcesados!.estadoDe(sobre.eventoId)).toBe('PROCESADO');
    const k = (await kardex(e.auxiliar, e.meloxicam, lote.id).expect(200)).body.items;
    expect(k).toHaveLength(1);
    expect(k[0]).toMatchObject({
      tipo: 'SALIDA_ATENCION',
      cantidad: '-1.00',
      saldoLote: '9.00',
      referencia: 'Atención clínica',
      origenTipo: 'ATENCION',
    });
    const ex = (await existencias(e.auxiliar, '?q=melox').expect(200)).body.items[0];
    expect(ex.existencia).toBe('9.00');
  });

  it('Escenario «Sin existencia»: lote con 0, se usó 1 → queda en -1, se registra igual y el lote aparece como negativo (alerta «Existencia negativa»)', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.meloxicam, 'L2309A', '2027-09-30', '0.00');
    const { canal } = await entregar(sobreDe(e, [insumo(e, lote.id)]));
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(lote.id)).toBe('-1.00');
    const k = (await kardex(e.auxiliar, e.meloxicam, lote.id).expect(200)).body.items;
    expect(k[0]).toMatchObject({ tipo: 'SALIDA_ATENCION', cantidad: '-1.00', saldoLote: '-1.00' });
    const ex = (await existencias(e.auxiliar, '?q=melox').expect(200)).body.items[0];
    expect(ex.lotes.find((l: { loteId: string }) => l.loteId === lote.id)).toMatchObject({
      cantidadDisponible: '-1.00',
      negativo: true,
    });
  });

  it('Escenario «No facturable»: gasas que no se cobran aparte (facturable=false, sin lote) también se descuentan del lote técnico SIN-LOTE', async () => {
    const e = await escenario();
    const tecnico = sembrar(e, e.gasas, 'SIN-LOTE', null, '40.00');
    const { canal } = await entregar(
      sobreDe(e, [
        insumo(e, null, {
          productoId: e.gasas,
          nombre: 'Gasas estériles',
          cantidad: '5',
          unidad: 'UNIDAD',
          facturable: false,
        }),
      ]),
    );
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(tecnico.id)).toBe('35.00');
    const k = (await kardex(e.auxiliar, e.gasas, tecnico.id).expect(200)).body.items;
    expect(k[0]).toMatchObject({ tipo: 'SALIDA_ATENCION', cantidad: '-5.00', saldoLote: '35.00' });
  });

  it('Escenario «Sin insumos»: una atención sin insumos se registra como procesada sin efecto', async () => {
    const e = await escenario();
    const sobre = sobreDe(e, []);
    const { canal, mensaje } = await entregar(sobre);
    expect(canal.acks).toEqual([mensaje]);
    expect(canal.publicaciones).toHaveLength(0);
    expect(m4.eventosProcesados!.estadoDe(sobre.eventoId)).toBe('PROCESADO');
    expect(m4.inventario.movimientos.filter((m) => m.clinicaId === e.clinicaId)).toHaveLength(0);
  });

  it.each([
    ['de otro producto', (e: Escenario) => sembrar(e, e.gasas, 'GAS-1', '2027-09-30', '10.00')],
    [
      'de otra sede',
      (e: Escenario) => sembrar(e, e.meloxicam, 'L-OTRA', '2027-09-30', '10.00', SEDE_2),
    ],
    [
      'inexistente',
      (_e: Escenario) => ({ id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', cantidadDisponible: '0' }),
    ],
  ])(
    'Escenario «Lote desconocido»: un lote %s → no se descuenta nada (tampoco las demás líneas) y el aviso va a la DLQ como REVISION_MANUAL con LOTE_NO_VALIDO',
    async (_nombre, crearLoteMalo) => {
      const e = await escenario();
      const bueno = sembrar(e, e.meloxicam, 'L2309A', '2027-09-30', '10.00');
      const malo = crearLoteMalo(e);
      const sobre = sobreDe(e, [insumo(e, bueno.id), insumo(e, malo.id)]);
      const { canal, mensaje } = await entregar(sobre);
      expect(canal.acks).toEqual([mensaje]);
      const dlq = enDlq(canal);
      expect(dlq).toBeDefined();
      expect(dlq!.opciones).toMatchObject({
        headers: { 'x-estado': 'REVISION_MANUAL', 'x-codigo-error': 'LOTE_NO_VALIDO' },
      });
      expect(canal.publicaciones.find((p) => p.routingKey === REINTENTO)).toBeUndefined();
      expect(saldoDe(bueno.id)).toBe('10.00');
      expect(m4.inventario.movimientos.filter((m) => m.clinicaId === e.clinicaId)).toHaveLength(0);
      expect(m4.eventosProcesados!.estadoDe(sobre.eventoId)).toBe('REVISION_MANUAL');
    },
  );

  it('Escenario «Lote desconocido»: tras corregir el dato (el lote aparece) el aviso en revisión manual se puede reprocesar y descuenta', async () => {
    const e = await escenario();
    const idFuturo = nuevoUuid();
    const sobre = sobreDe(e, [insumo(e, idFuturo)]);
    await entregar(sobre);
    expect(m4.eventosProcesados!.estadoDe(sobre.eventoId)).toBe('REVISION_MANUAL');
    m4.inventario.sembrarLote({
      id: idFuturo,
      clinicaId: e.clinicaId,
      sedeId: SEDE_1,
      productoId: e.meloxicam,
      codigoLote: 'L2309A',
      fechaVencimiento: '2027-09-30',
      cantidadDisponible: '10.00',
    });
    const { canal } = await entregar(sobre);
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(idFuturo)).toBe('9.00');
    expect(m4.eventosProcesados!.estadoDe(sobre.eventoId)).toBe('PROCESADO');
  });

  it('Escenario «Reenvío»: la misma atención llega otra vez → no se descuenta dos veces (por evento y por línea)', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.meloxicam, 'L2309A', '2027-09-30', '10.00');
    const sobre = sobreDe(e, [insumo(e, lote.id)]);
    await entregar(sobre);
    const segunda = await entregar(sobre);
    expect(segunda.canal.acks).toHaveLength(1);
    expect(segunda.canal.publicaciones).toHaveLength(0);
    expect(saldoDe(lote.id)).toBe('9.00');
    expect(m4.inventario.movimientos.filter((m) => m.loteId === lote.id)).toHaveLength(1);
  });

  it('Escenario «Reenvío» por línea: otro evento con la misma línea (reenvío con eventoId nuevo) no la descuenta otra vez', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.meloxicam, 'L2309A', '2027-09-30', '10.00');
    const linea = insumo(e, lote.id);
    const datosFijos = { atencionId: nuevoUuid() };
    await entregar(sobreDe(e, [linea], datosFijos));
    const { canal } = await entregar(
      sobreDe(e, [linea, insumo(e, lote.id, { cantidad: '2' })], datosFijos),
    );
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(lote.id)).toBe('7.00');
    expect(m4.inventario.movimientos.filter((m) => m.loteId === lote.id)).toHaveLength(2);
  });

  it('Caso límite: el lote lo eligió el veterinario y M4 no lo cambia (hay otro lote que vence antes y no se toca)', async () => {
    const e = await escenario();
    const elegido = sembrar(e, e.meloxicam, 'L2309A', '2027-12-31', '10.00');
    const primeroEnVencer = sembrar(e, e.meloxicam, 'L2301A', '2027-01-31', '10.00');
    await entregar(sobreDe(e, [insumo(e, elegido.id)]));
    expect(saldoDe(elegido.id)).toBe('9.00');
    expect(saldoDe(primeroEnVencer.id)).toBe('10.00');
  });

  it('Caso límite: un lote vencido usado igual se descuenta y queda en el kardex', async () => {
    const e = await escenario();
    const vencido = sembrar(e, e.meloxicam, 'L2001A', '2026-11-01', '4.00');
    const { canal } = await entregar(sobreDe(e, [insumo(e, vencido.id, { cantidad: '2' })]));
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(vencido.id)).toBe('2.00');
    const k = (await kardex(e.auxiliar, e.meloxicam, vencido.id).expect(200)).body.items;
    expect(k[0]).toMatchObject({ tipo: 'SALIDA_ATENCION', cantidad: '-2.00', saldoLote: '2.00' });
  });

  it('producto que maneja lote con loteId nulo → REVISION_MANUAL con LOTE_OBLIGATORIO y no toca el lote técnico', async () => {
    const e = await escenario();
    const tecnico = sembrar(e, e.meloxicam, 'SIN-LOTE', null, '9.00');
    const { canal } = await entregar(sobreDe(e, [insumo(e, null)]));
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-estado': 'REVISION_MANUAL', 'x-codigo-error': 'LOTE_OBLIGATORIO' },
    });
    expect(saldoDe(tecnico.id)).toBe('9.00');
  });

  it('producto desconocido sin lote → REVISION_MANUAL con PRODUCTO_NO_ENCONTRADO', async () => {
    const e = await escenario();
    const { canal } = await entregar(
      sobreDe(e, [insumo(e, null, { productoId: 'ffffffff-ffff-4fff-8fff-ffffffffffff' })]),
    );
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-estado': 'REVISION_MANUAL', 'x-codigo-error': 'PRODUCTO_NO_ENCONTRADO' },
    });
  });

  it('aislamiento por clínica: el evento de una clínica no descuenta lotes de otra aunque lleve su id', async () => {
    const a = await escenario();
    const b = await escenario();
    const loteDeB = sembrar(b, b.meloxicam, 'L2309A', '2027-09-30', '10.00');
    const { canal } = await entregar(
      sobreDe(a, [insumo(a, loteDeB.id, { productoId: b.meloxicam })]),
    );
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-codigo-error': 'LOTE_NO_VALIDO' },
    });
    expect(saldoDe(loteDeB.id)).toBe('10.00');
  });

  it('sobre inválido (sin clinicaId) → RECHAZADO a la DLQ sin reintentos y sin efecto', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.meloxicam, 'L2309A', '2027-09-30', '10.00');
    const { clinicaId: _omitida, ...sinClinica } = sobreDe(e, [insumo(e, lote.id)]);
    const { canal } = await entregar(sinClinica as SobreEvento);
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'SOBRE_INVALIDO' },
    });
    expect(saldoDe(lote.id)).toBe('10.00');
  });

  it('datos inválidos (cantidad 0) → RECHAZADO con DATOS_INVALIDOS y sin efecto', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.meloxicam, 'L2309A', '2027-09-30', '10.00');
    const { canal } = await entregar(sobreDe(e, [insumo(e, lote.id, { cantidad: '0' })]));
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'DATOS_INVALIDOS' },
    });
    expect(saldoDe(lote.id)).toBe('10.00');
  });

  it('falla transitoria de la base → va a .retry.30s con x-retry-count+1, sin efecto parcial; el reintento lo aplica', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.meloxicam, 'L2309A', '2027-09-30', '10.00');
    const sobre = sobreDe(e, [insumo(e, lote.id), insumo(e, lote.id)]);
    m4.inventario.fallosDeMoverPendientes = 1;
    const primero = await entregar(sobre);
    expect(primero.canal.publicaciones[0]).toMatchObject({ routingKey: REINTENTO });
    expect(primero.canal.publicaciones[0].opciones).toMatchObject({
      headers: { 'x-retry-count': 1 },
    });
    expect(saldoDe(lote.id)).toBe('10.00');
    const segundo = await entregar(sobre, { 'x-retry-count': 1 });
    expect(segundo.canal.publicaciones).toHaveLength(0);
    expect(saldoDe(lote.id)).toBe('8.00');
  });

  it('datos inválidos (cantidad con más de 2 decimales) → RECHAZADO con DATOS_INVALIDOS y sin descontar nada', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.meloxicam, 'L2309A', '2027-09-30', '10.00');
    const { canal } = await entregar(
      sobreDe(e, [insumo(e, lote.id), insumo(e, lote.id, { cantidad: '0.125' })]),
    );
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'DATOS_INVALIDOS' },
    });
    expect(saldoDe(lote.id)).toBe('10.00');
    expect(m4.inventario.movimientos.filter((m) => m.clinicaId === e.clinicaId)).toHaveLength(0);
  });

  it('la misma lineaId repetida dentro de insumos[] → RECHAZADO con DATOS_INVALIDOS y sin descontar nada', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.meloxicam, 'L2309A', '2027-09-30', '10.00');
    const repetida = insumo(e, lote.id);
    const { canal } = await entregar(sobreDe(e, [repetida, { ...repetida, cantidad: '2' }]));
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'DATOS_INVALIDOS' },
    });
    expect(saldoDe(lote.id)).toBe('10.00');
    expect(m4.inventario.movimientos.filter((m) => m.clinicaId === e.clinicaId)).toHaveLength(0);
  });

  it('producto sin manejo de lote cuyo lote técnico aún no existe en la sede: se crea y la existencia queda negativa, visible en el kárdex (BR-001)', async () => {
    const e = await escenario();
    const { canal } = await entregar(
      sobreDe(e, [
        insumo(e, null, { productoId: e.gasas, nombre: 'Gasas estériles', cantidad: '3' }),
        insumo(e, null, { productoId: e.gasas, nombre: 'Gasas estériles', cantidad: '1.50' }),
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
    expect(k[0]).toMatchObject({ tipo: 'SALIDA_ATENCION' });
  });

  it('producto archivado: el hecho ya ocurrió y se descuenta igual (BR-001), con lote y sin lote', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.meloxicam, 'L2309A', '2027-09-30', '10.00');
    const tecnico = sembrar(e, e.gasas, 'SIN-LOTE', null, '20.00');
    const administrador = tokenDe(['ADMIN_CLINICA'], e.clinicaId);
    for (const id of [e.meloxicam, e.gasas]) {
      await como(administrador, request(m4.url).patch(`/admin/productos/${id}/archivar`))
        .send({ version: 1 })
        .expect(200);
    }
    const { canal } = await entregar(
      sobreDe(e, [insumo(e, lote.id), insumo(e, null, { productoId: e.gasas, cantidad: '2' })]),
    );
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(lote.id)).toBe('9.00');
    expect(saldoDe(tecnico.id)).toBe('18.00');
  });

  it('NFR-001: el aviso se procesa de inmediato (menos de 5 s)', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.meloxicam, 'L2309A', '2027-09-30', '10.00');
    const inicio = performance.now();
    await entregar(sobreDe(e, [insumo(e, lote.id)]));
    expect(performance.now() - inicio).toBeLessThan(5000);
  });

  it('SC-001: el 100% de los insumos de una atención sale del inventario (5 líneas, 3 lotes, con y sin lote)', async () => {
    const e = await escenario();
    const l1 = sembrar(e, e.meloxicam, 'A', '2027-09-30', '10.00');
    const l2 = sembrar(e, e.meloxicam, 'B', '2027-10-30', '10.00');
    const tecnico = sembrar(e, e.gasas, 'SIN-LOTE', null, '20.00');
    const { canal } = await entregar(
      sobreDe(e, [
        insumo(e, l1.id),
        insumo(e, l1.id, { cantidad: '2' }),
        insumo(e, l2.id, { cantidad: '0.50' }),
        insumo(e, null, { productoId: e.gasas, cantidad: '4' }),
        insumo(e, null, { productoId: e.gasas, cantidad: '1', facturable: false }),
      ]),
    );
    expect(canal.publicaciones).toHaveLength(0);
    expect(saldoDe(l1.id)).toBe('7.00');
    expect(saldoDe(l2.id)).toBe('9.50');
    expect(saldoDe(tecnico.id)).toBe('15.00');
    expect(
      m4.inventario.movimientos.filter(
        (m) => m.clinicaId === e.clinicaId && m.tipo === 'SALIDA_ATENCION',
      ),
    ).toHaveLength(5);
  });
});
