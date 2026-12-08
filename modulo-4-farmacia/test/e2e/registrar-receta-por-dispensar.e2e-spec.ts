// Feature M4-008
// Registrar receta por dispensar, de punta a punta: la app de M4 con el catálogo REAL, el consumidor REAL
// de `RECETA_EMITIDA` y el inbox real (ProcesarEventoService) sobre acceso a datos en memoria. La
// mensajería se entrega con el doble de amqplib de la base (`CanalFalso` y `mensajeFalso`): se prueba ack,
// reintento y DLQ sin RabbitMQ. La feature no tiene endpoints: el efecto se lee del almacén de recetas.
// Reloj fijo (2026-12-04 10:30 en Bogotá).
import { Producto } from '../../src/domain/model/catalogo/producto';
import { construirSobre, type SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { crearAppDispensacion, type AppDispensacion } from '../support/app-dispensacion';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { datosDeReceta, IBUPROFENO, itemDeReceta } from '../support/receta-emitida';

const COLA = 'farmacia.receta-emitida';
const DLQ = `${COLA}.dlq`;
const REINTENTO = `${COLA}.retry.30s`;

let m4: AppDispensacion;
let contador = 0;
const nuevoUuid = () => `ee800000-0000-4000-8000-${String(++contador).padStart(12, '0')}`;
const nuevaClinica = () => `d8d8d8d8-0000-4000-8000-${String(++contador).padStart(12, '0')}`;

/** Un producto del catálogo por clínica: el almacén es por `id`, así que cada prueba usa su propio id. */
function productoDe(id: string, clinicaId: string): Producto {
  return Producto.crear(
    {
      id,
      clinicaId,
      codigo: `P-${id.slice(-6)}`,
      nombre: 'Amoxicilina 250 mg',
      presentacion: 'Caja x 14',
      categoria: 'MEDICAMENTO',
      unidad: 'TABLETA',
      facturableEnAtencion: true,
      precioBase: '1200',
      categoriaImpuesto: 'EXCLUIDO',
    },
    new Date('2026-12-04T15:30:00Z'),
  );
}

/** Cada escenario trabaja con su propia clínica y sus propios identificadores de receta e ítems. */
function receta(clinicaId: string, items?: unknown[], cambios: Record<string, unknown> = {}) {
  const recetaId = nuevoUuid();
  return {
    recetaId,
    datos: datosDeReceta({
      recetaId,
      items: items ?? [
        itemDeReceta({ itemId: nuevoUuid(), productoId: productoDeClinica(clinicaId) }),
      ],
      ...cambios,
    }),
  };
}
const catalogoDeClinica = new Map<string, string>();
function productoDeClinica(clinicaId: string): string {
  let id = catalogoDeClinica.get(clinicaId);
  if (!id) {
    id = nuevoUuid();
    catalogoDeClinica.set(clinicaId, id);
    m4.productos.productos.set(id, productoDe(id, clinicaId));
  }
  return id;
}

const sobreDe = (clinicaId: string, datos: unknown, eventoId = nuevoUuid()): SobreEvento =>
  construirSobre({
    tipoEvento: 'RECETA_EMITIDA',
    moduloOrigen: 'PACIENTES',
    clinicaId,
    zonaHoraria: 'America/Bogota',
    correlacionId: nuevoUuid(),
    ocurridoEn: new Date('2026-12-04T15:20:00Z'),
    eventoId,
    datos,
  });

/** Entrega el mensaje al consumidor real y devuelve el canal para ver ack, reintento o DLQ. */
async function entregar(sobre: SobreEvento, headers: Record<string, unknown> = {}) {
  const canal = new CanalFalso();
  const mensaje = mensajeFalso(sobre, headers);
  await m4.consumidor.manejarMensaje(canal as never, mensaje as never);
  return { canal, mensaje };
}
const enDlq = (canal: CanalFalso) => canal.publicaciones.find((p) => p.routingKey === DLQ);

beforeAll(async () => {
  m4 = await crearAppDispensacion();
});
afterAll(async () => {
  await m4.app.close();
});

describe('M4-008 · Registrar receta por dispensar (e2e)', () => {
  it('el consumidor escucha la cola del contrato (farmacia.receta-emitida) con su .retry.30s y .dlq', () => {
    expect(m4.consumidor.configuracionCola).toMatchObject({
      cola: COLA,
      routingKey: 'pacientes.receta.emitida',
      tipoEvento: 'RECETA_EMITIDA',
      feature: 'M4-008',
    });
  });

  it('Escenario «Receta»: con amoxicilina del catálogo queda «Pendiente» con su ítem dispensable (FR-001, FR-002)', async () => {
    const clinicaId = nuevaClinica();
    const { recetaId, datos } = receta(clinicaId);
    const sobre = sobreDe(clinicaId, datos);
    const { canal, mensaje } = await entregar(sobre);
    expect(canal.acks).toEqual([mensaje]);
    expect(canal.publicaciones).toHaveLength(0);
    expect(m4.eventosProcesados.estadoDe(sobre.eventoId)).toBe('PROCESADO');
    expect(m4.recetas.recetas.get(recetaId)).toMatchObject({
      clinicaId,
      codigo: 'RX-000045',
      estado: 'PENDIENTE',
      mascotaNombre: 'Luna',
      tutorNombre: 'Ana Pérez',
      veterinarioNombre: 'Dra. Laura Gómez',
      venceEn: '2026-12-31',
    });
    const [item] = m4.recetas.itemsDe(recetaId);
    expect(item).toMatchObject({
      seCompraAfuera: false,
      dispensable: true,
      cantidadPrescrita: '14.00',
      cantidadPendiente: '14.00',
    });
  });

  it('Escenario «Medicamento externo»: el ítem sin productoId queda «se compra afuera» y no es dispensable', async () => {
    const clinicaId = nuevaClinica();
    const { recetaId, datos } = receta(clinicaId, [
      itemDeReceta({ itemId: nuevoUuid(), productoId: null, descripcion: 'Probiótico' }),
    ]);
    const { canal } = await entregar(sobreDe(clinicaId, datos));
    expect(canal.publicaciones).toHaveLength(0);
    expect(m4.recetas.recetas.get(recetaId)?.estado).toBe('PENDIENTE');
    expect(m4.recetas.itemsDe(recetaId)[0]).toMatchObject({
      productoId: null,
      seCompraAfuera: true,
      dispensable: false,
    });
  });

  it('Escenario «Reenvío»: el mismo aviso otra vez (mismo eventoId) no duplica la receta ni sus ítems', async () => {
    const clinicaId = nuevaClinica();
    const { recetaId, datos } = receta(clinicaId);
    const sobre = sobreDe(clinicaId, datos);
    await entregar(sobre);
    const { canal, mensaje } = await entregar(sobre);
    expect(canal.acks).toEqual([mensaje]);
    expect(canal.publicaciones).toHaveLength(0);
    expect([...m4.recetas.recetas.keys()].filter((id) => id === recetaId)).toHaveLength(1);
    expect(m4.recetas.itemsDe(recetaId)).toHaveLength(1);
  });

  it('Escenario «Reenvío» por receta: otro aviso con la misma recetaId y eventoId nuevo tampoco duplica (idempotencia por recetaId)', async () => {
    const clinicaId = nuevaClinica();
    const { recetaId, datos } = receta(clinicaId);
    await entregar(sobreDe(clinicaId, datos));
    const segundo = sobreDe(clinicaId, datos);
    const { canal } = await entregar(segundo);
    expect(canal.publicaciones).toHaveLength(0);
    expect(m4.eventosProcesados.estadoDe(segundo.eventoId)).toBe('PROCESADO');
    expect([...m4.recetas.recetas.keys()].filter((id) => id === recetaId)).toHaveLength(1);
    expect(m4.recetas.itemsDe(recetaId)).toHaveLength(1);
  });

  it('decisión 2 / SC-001: un productoId que no existe en el catálogo de la clínica no frena la receta (ack, sin DLQ)', async () => {
    const clinicaId = nuevaClinica();
    const { recetaId, datos } = receta(clinicaId, [
      itemDeReceta({ itemId: nuevoUuid(), productoId: nuevoUuid() }),
      itemDeReceta({ itemId: nuevoUuid(), productoId: IBUPROFENO }),
    ]);
    const { canal, mensaje } = await entregar(sobreDe(clinicaId, datos));
    expect(canal.acks).toEqual([mensaje]);
    expect(canal.publicaciones).toHaveLength(0);
    expect(m4.recetas.itemsDe(recetaId).map((i) => i.seCompraAfuera)).toEqual([true, true]);
  });

  it('decisión 2: el producto de otra clínica no cuenta como del catálogo de esta', async () => {
    const duena = nuevaClinica();
    const otra = nuevaClinica();
    const productoId = productoDeClinica(duena);
    const { recetaId, datos } = receta(otra, [itemDeReceta({ itemId: nuevoUuid(), productoId })]);
    await entregar(sobreDe(otra, datos));
    expect(m4.recetas.itemsDe(recetaId)[0].seCompraAfuera).toBe(true);
  });

  it('decisión 3: un producto archivado queda dispensable', async () => {
    const clinicaId = nuevaClinica();
    const productoId = nuevoUuid();
    m4.productos.productos.set(productoId, productoDe(productoId, clinicaId).archivar(new Date()));
    const { recetaId, datos } = receta(clinicaId, [
      itemDeReceta({ itemId: nuevoUuid(), productoId }),
    ]);
    await entregar(sobreDe(clinicaId, datos));
    expect(m4.recetas.itemsDe(recetaId)[0]).toMatchObject({
      seCompraAfuera: false,
      dispensable: true,
    });
  });

  it('Caso límite: la receta se puede dispensar en cualquier sede de la clínica (se guarda la sede de emisión solo como dato)', async () => {
    const clinicaId = nuevaClinica();
    const sedeDeEmision = nuevoUuid();
    const { recetaId, datos } = receta(clinicaId, undefined, { sedeId: sedeDeEmision });
    await entregar(sobreDe(clinicaId, datos));
    expect(m4.recetas.recetas.get(recetaId)?.sedeEmisionId).toBe(sedeDeEmision);
  });

  it('una receta que llega ya vencida igual aparece en farmacia (SC-001)', async () => {
    const clinicaId = nuevaClinica();
    const { recetaId, datos } = receta(clinicaId, undefined, { venceEn: '2026-01-01' });
    await entregar(sobreDe(clinicaId, datos));
    expect(m4.recetas.recetas.get(recetaId)?.estado).toBe('PENDIENTE');
  });

  it('datos inválidos (cantidad 0) → RECHAZADO con DATOS_INVALIDOS a la DLQ sin reintentos y sin efecto', async () => {
    const clinicaId = nuevaClinica();
    const { recetaId, datos } = receta(clinicaId, [
      itemDeReceta({ itemId: nuevoUuid(), productoId: null, cantidad: '0' }),
    ]);
    const sobre = sobreDe(clinicaId, datos);
    const { canal } = await entregar(sobre);
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'DATOS_INVALIDOS' },
    });
    expect(m4.eventosProcesados.estadoDe(sobre.eventoId)).toBe('RECHAZADO');
    expect(m4.recetas.recetas.has(recetaId)).toBe(false);
  });

  it('datos inválidos (cantidad con más de 2 decimales) → RECHAZADO con DATOS_INVALIDOS y sin efecto', async () => {
    const clinicaId = nuevaClinica();
    const { recetaId, datos } = receta(clinicaId, [
      itemDeReceta({ itemId: nuevoUuid(), productoId: null, cantidad: '1.234' }),
    ]);
    const { canal } = await entregar(sobreDe(clinicaId, datos));
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-codigo-error': 'DATOS_INVALIDOS' },
    });
    expect(m4.recetas.recetas.has(recetaId)).toBe(false);
  });

  it('sobre inválido (sin clinicaId) → RECHAZADO a la DLQ sin reintentos y sin efecto', async () => {
    const clinicaId = nuevaClinica();
    const { recetaId, datos } = receta(clinicaId);
    const { clinicaId: _omitida, ...sinClinica } = sobreDe(clinicaId, datos);
    const { canal } = await entregar(sinClinica as SobreEvento);
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'SOBRE_INVALIDO' },
    });
    expect(m4.recetas.recetas.has(recetaId)).toBe(false);
  });

  it('el mismo recetaId de otra clínica → REVISION_MANUAL con RECETA_EN_CONFLICTO a la DLQ y nada se mezcla', async () => {
    const duena = nuevaClinica();
    const otra = nuevaClinica();
    const { recetaId, datos } = receta(duena);
    await entregar(sobreDe(duena, datos));
    const intruso = sobreDe(otra, { ...datos, items: [itemDeReceta({ itemId: nuevoUuid() })] });
    const { canal } = await entregar(intruso);
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-estado': 'REVISION_MANUAL', 'x-codigo-error': 'RECETA_EN_CONFLICTO' },
    });
    expect(m4.eventosProcesados.estadoDe(intruso.eventoId)).toBe('REVISION_MANUAL');
    expect(m4.recetas.recetas.get(recetaId)?.clinicaId).toBe(duena);
    expect(m4.recetas.itemsDe(recetaId)).toHaveLength(1);
  });

  it('auditoría 1a: el mismo itemId en dos recetas distintas: las dos aparecen en farmacia (ack, sin DLQ ni reintento)', async () => {
    const clinicaId = nuevaClinica();
    const compartido = nuevoUuid();
    const a = receta(clinicaId, [itemDeReceta({ itemId: compartido, productoId: null })]);
    const b = receta(clinicaId, [itemDeReceta({ itemId: compartido, productoId: null })]);
    for (const { datos } of [a, b]) {
      const { canal, mensaje } = await entregar(sobreDe(clinicaId, datos));
      expect(canal.acks).toEqual([mensaje]);
      expect(canal.publicaciones).toHaveLength(0);
    }
    expect(m4.recetas.itemsDe(a.recetaId)[0].itemId).toBe(compartido);
    expect(m4.recetas.itemsDe(b.recetaId)[0].itemId).toBe(compartido);
    expect(m4.recetas.itemsDe(a.recetaId)[0].id).not.toBe(m4.recetas.itemsDe(b.recetaId)[0].id);
  });

  it('auditoría 1b: violación permanente de la base → REVISION_MANUAL con RECETA_NO_GUARDABLE a la DLQ, sin reintento y sin efecto', async () => {
    const clinicaId = nuevaClinica();
    const { recetaId, datos } = receta(clinicaId);
    const sobre = sobreDe(clinicaId, datos);
    m4.recetas.violacionPermanenteDeItems = true;
    try {
      const { canal } = await entregar(sobre);
      expect(canal.publicaciones.map((p) => p.routingKey)).toEqual([DLQ]);
      expect(enDlq(canal)!.opciones).toMatchObject({
        headers: { 'x-estado': 'REVISION_MANUAL', 'x-codigo-error': 'RECETA_NO_GUARDABLE' },
      });
    } finally {
      m4.recetas.violacionPermanenteDeItems = false;
    }
    expect(m4.eventosProcesados.estadoDe(sobre.eventoId)).toBe('REVISION_MANUAL');
    expect(m4.recetas.recetas.has(recetaId)).toBe(false);
    expect(m4.recetas.itemsDe(recetaId)).toHaveLength(0);
  });

  it('decisión de implementación: un itemId repetido dentro del aviso → RECHAZADO con DATOS_INVALIDOS, sin efecto', async () => {
    const clinicaId = nuevaClinica();
    const repetido = nuevoUuid();
    const { recetaId, datos } = receta(clinicaId, [
      itemDeReceta({ itemId: repetido, productoId: null }),
      itemDeReceta({ itemId: repetido, productoId: null }),
    ]);
    const sobre = sobreDe(clinicaId, datos);
    const { canal } = await entregar(sobre);
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'DATOS_INVALIDOS' },
    });
    expect(m4.recetas.recetas.has(recetaId)).toBe(false);
  });

  it('falla transitoria de la base → va a .retry.30s con x-retry-count+1, sin efecto parcial; el reintento la guarda', async () => {
    const clinicaId = nuevaClinica();
    const { recetaId, datos } = receta(clinicaId, [
      itemDeReceta({ itemId: nuevoUuid(), productoId: null }),
      itemDeReceta({ itemId: nuevoUuid(), productoId: null }),
    ]);
    const sobre = sobreDe(clinicaId, datos);
    m4.recetas.fallosDeItemsPendientes = 1;
    const primero = await entregar(sobre);
    expect(primero.canal.publicaciones[0]).toMatchObject({ routingKey: REINTENTO });
    expect(primero.canal.publicaciones[0].opciones).toMatchObject({
      headers: { 'x-retry-count': 1 },
    });
    expect(m4.recetas.recetas.has(recetaId)).toBe(false);
    expect(m4.recetas.itemsDe(recetaId)).toHaveLength(0);
    const segundo = await entregar(sobre, { 'x-retry-count': 1 });
    expect(segundo.canal.publicaciones).toHaveLength(0);
    expect(m4.recetas.itemsDe(recetaId)).toHaveLength(2);
  });

  it('tras 5 reintentos fallidos → DLQ como REVISION_MANUAL con REINTENTOS_AGOTADOS', async () => {
    const clinicaId = nuevaClinica();
    const { datos } = receta(clinicaId);
    m4.recetas.fallosDeItemsPendientes = 1;
    const { canal } = await entregar(sobreDe(clinicaId, datos), { 'x-retry-count': 5 });
    expect(enDlq(canal)!.opciones).toMatchObject({
      headers: { 'x-estado': 'REVISION_MANUAL', 'x-codigo-error': 'REINTENTOS_AGOTADOS' },
    });
  });

  it('aislamiento por clínica: dos clínicas con recetas distintas guardan cada una la suya', async () => {
    const a = nuevaClinica();
    const b = nuevaClinica();
    const ra = receta(a);
    const rb = receta(b);
    await entregar(sobreDe(a, ra.datos));
    await entregar(sobreDe(b, rb.datos));
    expect(m4.recetas.recetas.get(ra.recetaId)?.clinicaId).toBe(a);
    expect(m4.recetas.recetas.get(rb.recetaId)?.clinicaId).toBe(b);
  });

  it('NFR-001: el aviso se procesa de inmediato (menos de 5 s)', async () => {
    const clinicaId = nuevaClinica();
    const { datos } = receta(clinicaId);
    const inicio = performance.now();
    await entregar(sobreDe(clinicaId, datos));
    expect(performance.now() - inicio).toBeLessThan(5000);
  });

  it('SC-001: el 100% de las recetas emitidas aparece en farmacia (20 recetas, con y sin producto del catálogo)', async () => {
    const clinicaId = nuevaClinica();
    const ids: string[] = [];
    for (let i = 0; i < 20; i++) {
      const { recetaId, datos } = receta(clinicaId, [
        itemDeReceta({
          itemId: nuevoUuid(),
          productoId: i % 3 === 0 ? null : productoDeClinica(clinicaId),
        }),
        itemDeReceta({ itemId: nuevoUuid(), productoId: i % 4 === 0 ? nuevoUuid() : null }),
      ]);
      ids.push(recetaId);
      const { canal } = await entregar(sobreDe(clinicaId, datos));
      expect(canal.publicaciones).toHaveLength(0);
    }
    expect(ids.every((id) => m4.recetas.recetas.get(id)?.estado === 'PENDIENTE')).toBe(true);
    expect(ids.every((id) => m4.recetas.itemsDe(id).length === 2)).toBe(true);
  });
});
