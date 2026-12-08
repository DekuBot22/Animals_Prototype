// Feature M4-011
// Consultar alertas de stock y vencimiento, de punta a punta: la app de M4 con los módulos REALES de
// catálogo e inventario (guards RS256, guard de sede), los consumidores REALES de M4-007 y M4-010 y el
// acceso a datos en memoria, con reloj fijo (2026-12-04 10:30 en Bogotá). Las entradas, los mínimos y
// los ajustes van por la API de M4-002, M4-003 y M4-005; los lotes vencidos se siembran en el almacén.
// El lote negativo de la prueba de punta a punta lo deja una venta (M4-010) o un insumo (M4-007) y
// después aparece como «Existencia negativa». Cada escenario y caso límite de la spec lleva su nombre.
import request from 'supertest';
import { construirSobre, type SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { crearAppInventario, type AppInventario } from '../support/app-inventario';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { claimsBase, firmarToken, SEDE_1, SEDE_2 } from '../support/tokens';

const MENSAJE_DATOS = 'Uno o más datos no cumplen las reglas; revise los campos marcados.';
const MENSAJE_VERSION = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';
const MENSAJE_SEDE = 'No tiene acceso a la sede seleccionada.';
const MENSAJE_DIAS = 'Debe ser un número entero de 1 a 365';

let m4: AppInventario;

let contador = 0;
const nuevoUuid = () => `ee100000-0000-4000-8000-${String(++contador).padStart(12, '0')}`;
const nuevaClinica = () => `d9d9d9d9-0000-4000-8000-${String(++contador).padStart(12, '0')}`;

const tokenDe = (roles: string[], clinicaId: string, sedes = [SEDE_1, SEDE_2]) =>
  firmarToken(m4.par, claimsBase({ roles, clinicaId, sedes }));
const como = (token: string, r: request.Test, sede: string | null = SEDE_1) => {
  r.set('Authorization', `Bearer ${token}`);
  return sede ? r.set('X-Sede-Id', sede) : r;
};
const alertas = (token: string, consulta = '', sede: string | null = SEDE_1) =>
  como(token, request(m4.url).get(`/api/alertas${consulta}`), sede);
const resumen = (token: string, sede: string | null = SEDE_1) =>
  como(token, request(m4.url).get('/api/alertas/resumen'), sede);
const configuracion = (token: string) =>
  como(token, request(m4.url).get('/admin/configuracion-alertas'), null);
const cambiarDias = (token: string, cuerpo: object) =>
  como(token, request(m4.url).put('/admin/configuracion-alertas'), null).send(cuerpo);

interface Escenario {
  clinicaId: string;
  auxiliar: string;
  administrador: string;
  proveedorId: string;
  amoxicilina: string;
  amoxicilinaVersion: number;
  gasas: string;
}

/** Una clínica nueva con un proveedor activo y dos productos: amoxicilina (lote) y gasas (sin lote). */
async function escenario(): Promise<Escenario> {
  const clinicaId = nuevaClinica();
  const administrador = tokenDe(['ADMIN_CLINICA'], clinicaId);
  const prov = await como(administrador, request(m4.url).post('/admin/proveedores'), null)
    .send({
      nit: '900123456',
      digitoVerificacion: '8',
      razonSocial: 'Distribuidora Veterinaria del Caribe S.A.S.',
      email: 'pedidos@proveedor.example',
    })
    .expect(201);
  const crear = async (cuerpo: object) =>
    (
      await como(administrador, request(m4.url).post('/admin/productos'), null)
        .send({
          presentacion: 'Caja',
          facturableEnAtencion: true,
          precioBase: '1200.00',
          categoriaImpuesto: 'EXCLUIDO',
          ...cuerpo,
        })
        .expect(201)
    ).body as { productoId: string; version: number };
  const amox = await crear({
    codigo: 'AMX-250',
    nombre: 'Amoxicilina 250 mg',
    categoria: 'MEDICAMENTO',
    unidad: 'TABLETA',
  });
  const gasas = await crear({
    codigo: 'GAS-01',
    nombre: 'Gasas estériles',
    categoria: 'INSUMO',
    unidad: 'UNIDAD',
    facturableEnAtencion: false,
  });
  return {
    clinicaId,
    auxiliar: tokenDe(['AUX_FARMACIA'], clinicaId),
    administrador,
    proveedorId: prov.body.proveedorId,
    amoxicilina: amox.productoId,
    amoxicilinaVersion: amox.version,
    gasas: gasas.productoId,
  };
}

const entrar = (e: Escenario, productoId: string, extra: object, sede = SEDE_1) =>
  como(e.auxiliar, request(m4.url).post('/api/entradas'), sede)
    .send({
      proveedorId: e.proveedorId,
      documentoProveedor: 'FV-10234',
      items: [{ productoId, cantidad: '100', costoUnitario: '850.00', ...extra }],
    })
    .expect(201);
const minimo = (e: Escenario, productoId: string, stockMinimo: string, version: number) =>
  como(e.administrador, request(m4.url).put(`/admin/productos/${productoId}/stock-minimo`), null)
    .send({ items: [{ sedeId: SEDE_1, stockMinimo }], version })
    .expect(200);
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
const ajustar = (e: Escenario, cuerpo: object) =>
  como(e.auxiliar, request(m4.url).post('/api/ajustes')).send(cuerpo);

interface AlertaApi {
  tipo: string;
  producto: { productoId: string; codigo: string; nombre: string; unidad: string };
  lote?: { loteId: string; codigoLote: string };
  cantidad: string;
  stockMinimo?: string;
  fechaVencimiento?: string;
  diasParaVencer?: number;
}
const items = (r: request.Response) => r.body.items as AlertaApi[];

/** Entrega el aviso de la venta de M3 o de la atención de M1 al consumidor real. */
async function entregar(consumidor: 'venta' | 'atencion', sobre: SobreEvento) {
  const canal = new CanalFalso();
  const mensaje = mensajeFalso(sobre, {});
  const destino = consumidor === 'venta' ? m4.consumidorVenta! : m4.consumidor!;
  await destino.manejarMensaje(canal as never, mensaje as never);
  return canal;
}
const sobreDeVenta = (e: Escenario, productoId: string, cantidad: string) =>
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
      registradaEn: '2026-12-04T10:20:00-05:00',
      items: [{ lineaId: nuevoUuid(), productoId, cantidad, unidad: 'UNIDAD' }],
    },
  });
const sobreDeAtencion = (e: Escenario, productoId: string, loteId: string) =>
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
      insumos: [
        {
          lineaId: nuevoUuid(),
          productoId,
          loteId,
          codigoLote: 'AMX0125',
          nombre: 'Amoxicilina 250 mg',
          cantidad: '1',
          unidad: 'TABLETA',
          facturable: true,
          precioBase: '1200.00',
          categoriaImpuesto: 'EXCLUIDO',
        },
      ],
    },
  });

beforeAll(async () => {
  m4 = await crearAppInventario({ eventos: true });
});
afterAll(async () => {
  await m4.app.close();
});

describe('M4-011 · Consultar alertas de stock y vencimiento (e2e)', () => {
  it('Escenario «Bajo mínimo»: amoxicilina con mínimo 50 y existencia disponible 30 → «Stock bajo» con 30 de 50', async () => {
    const e = await escenario();
    await entrar(e, e.amoxicilina, {
      cantidad: '30',
      codigoLote: 'AMX0127',
      fechaVencimiento: '2027-12-31',
    });
    await minimo(e, e.amoxicilina, '50', e.amoxicilinaVersion);
    const r = await alertas(e.auxiliar).expect(200);
    expect(r.body).toEqual({
      items: [
        {
          tipo: 'STOCK_BAJO',
          producto: {
            productoId: e.amoxicilina,
            codigo: 'AMX-250',
            nombre: 'Amoxicilina 250 mg',
            unidad: 'TABLETA',
          },
          cantidad: '30.00',
          stockMinimo: '50.00',
        },
      ],
    });
  });

  it('Escenario «Negativo»: el lote técnico en −2 → «Existencia negativa»', async () => {
    const e = await escenario();
    const tecnico = sembrar(e, e.gasas, 'SIN-LOTE', null, '-2.00');
    const r = await alertas(e.auxiliar).expect(200);
    expect(r.body).toEqual({
      items: [
        {
          tipo: 'EXISTENCIA_NEGATIVA',
          producto: expect.objectContaining({ productoId: e.gasas, codigo: 'GAS-01' }),
          lote: { loteId: tecnico.id, codigoLote: 'SIN-LOTE' },
          cantidad: '-2.00',
        },
      ],
    });
  });

  it('Escenario «Por vencer»: un lote que vence en 40 días con aviso a 60 → «Por vencer» con 40 días', async () => {
    const e = await escenario();
    await entrar(e, e.amoxicilina, {
      cantidad: '12',
      codigoLote: 'AMX0125',
      fechaVencimiento: '2027-01-13',
    });
    const r = await alertas(e.auxiliar).expect(200);
    expect(items(r)).toHaveLength(1);
    expect(items(r)[0]).toMatchObject({
      tipo: 'POR_VENCER',
      cantidad: '12.00',
      fechaVencimiento: '2027-01-13',
      diasParaVencer: 40,
      lote: { codigoLote: 'AMX0125' },
    });
  });

  it('Escenario «Vencido»: un lote vencido con 5 unidades → «Vencido», con el lote que se da de baja por M4-005', async () => {
    const e = await escenario();
    const vencido = sembrar(e, e.amoxicilina, 'AMX0825', '2026-11-01', '5.00');
    const r = await alertas(e.auxiliar).expect(200);
    expect(items(r)).toHaveLength(1);
    expect(items(r)[0]).toMatchObject({
      tipo: 'VENCIDO',
      cantidad: '5.00',
      fechaVencimiento: '2026-11-01',
      lote: { loteId: vencido.id, codigoLote: 'AMX0825' },
    });
    expect(items(r)[0].diasParaVencer).toBeUndefined();
    // La acción «dar de baja» es el ajuste de M4-005 sobre ese lote y la alerta desaparece sola.
    await ajustar(e, {
      productoId: e.amoxicilina,
      loteId: vencido.id,
      tipo: 'NEGATIVO',
      cantidad: '5',
      motivo: 'VENCIMIENTO',
    }).expect(201);
    expect(items(await alertas(e.auxiliar).expect(200))).toEqual([]);
  });

  it('Escenario «Días»: con aviso a 60, al cambiar a 90 los lotes que vencen en 61 a 90 días aparecen como «Por vencer»', async () => {
    const e = await escenario();
    for (const [codigo, fecha] of [
      ['N40', '2027-01-13'], // 40 días
      ['N61', '2027-02-03'], // 61 días
      ['N90', '2027-03-04'], // 90 días
      ['N91', '2027-03-05'], // 91 días
    ]) {
      sembrar(e, e.amoxicilina, codigo, fecha, '3.00');
    }
    const antes = items(await alertas(e.auxiliar, '?tipo=POR_VENCER').expect(200));
    expect(antes.map((a) => a.lote?.codigoLote)).toEqual(['N40']);

    const guardada = await cambiarDias(e.administrador, { diasAvisoVencimiento: 90 }).expect(200);
    expect(guardada.body).toEqual({ diasAvisoVencimiento: 90, version: 1 });
    const despues = items(await alertas(e.auxiliar, '?tipo=POR_VENCER').expect(200));
    expect(despues.map((a) => [a.lote?.codigoLote, a.diasParaVencer])).toEqual([
      ['N40', 40],
      ['N61', 61],
      ['N90', 90],
    ]);
    expect((await resumen(e.auxiliar).expect(200)).body.POR_VENCER).toBe(3);
  });

  it('Caso límite: las alertas no se guardan y desaparecen solas al corregir su causa (una entrada sube el stock, un ajuste corrige el negativo)', async () => {
    const e = await escenario();
    await minimo(e, e.amoxicilina, '50', e.amoxicilinaVersion);
    const negativo = sembrar(e, e.amoxicilina, 'AMX-NEG', '2027-12-31', '-3.00');
    const antes = await alertas(e.auxiliar).expect(200);
    expect(items(antes).map((a) => a.tipo)).toEqual(['STOCK_BAJO', 'EXISTENCIA_NEGATIVA']);
    expect(items(antes)[0].cantidad).toBe('-3.00');

    await ajustar(e, {
      productoId: e.amoxicilina,
      loteId: negativo.id,
      tipo: 'POSITIVO',
      cantidad: '3',
      motivo: 'CORRECCION',
    }).expect(201);
    const medio = await alertas(e.auxiliar).expect(200);
    expect(items(medio).map((a) => [a.tipo, a.cantidad])).toEqual([['STOCK_BAJO', '0.00']]);

    await entrar(e, e.amoxicilina, {
      cantidad: '60',
      codigoLote: 'AMX-NUEVO',
      fechaVencimiento: '2028-06-30',
    });
    expect(items(await alertas(e.auxiliar).expect(200))).toEqual([]);
    expect((await resumen(e.auxiliar).expect(200)).body).toEqual({
      STOCK_BAJO: 0,
      EXISTENCIA_NEGATIVA: 0,
      POR_VENCER: 0,
      VENCIDO: 0,
    });
  });

  it('Caso límite: el indicador del menú (resumen) muestra el total de alertas de la sede, por tipo, y coincide con la lista', async () => {
    const e = await escenario();
    await minimo(e, e.amoxicilina, '50', e.amoxicilinaVersion);
    sembrar(e, e.amoxicilina, 'AMX1', '2027-12-31', '30.00');
    sembrar(e, e.amoxicilina, 'AMX2', '2027-01-13', '4.00');
    sembrar(e, e.amoxicilina, 'AMX3', '2026-11-01', '5.00');
    sembrar(e, e.amoxicilina, 'AMX4', '2026-10-01', '1.00');
    sembrar(e, e.gasas, 'SIN-LOTE', null, '-2.00');
    const r = await resumen(e.auxiliar).expect(200);
    expect(r.body).toEqual({ STOCK_BAJO: 1, EXISTENCIA_NEGATIVA: 1, POR_VENCER: 1, VENCIDO: 2 });
    const lista = items(await alertas(e.auxiliar).expect(200));
    expect(lista).toHaveLength(5);
    expect(lista.map((a) => a.tipo)).toEqual([
      'STOCK_BAJO',
      'EXISTENCIA_NEGATIVA',
      'POR_VENCER',
      'VENCIDO',
      'VENCIDO',
    ]);
    // Del que venció antes al que venció después.
    expect(lista.slice(3).map((a) => a.fechaVencimiento)).toEqual(['2026-10-01', '2026-11-01']);
    expect((await resumen(tokenDe(['AUX_FARMACIA'], nuevaClinica())).expect(200)).body).toEqual({
      STOCK_BAJO: 0,
      EXISTENCIA_NEGATIVA: 0,
      POR_VENCER: 0,
      VENCIDO: 0,
    });
  });

  it('SC-001: toda venta que deja un lote negativo (M4-010) aparece como «Existencia negativa»', async () => {
    const e = await escenario();
    sembrar(e, e.gasas, 'SIN-LOTE', null, '1.00');
    expect(items(await alertas(e.auxiliar).expect(200))).toEqual([]);

    const canal = await entregar('venta', sobreDeVenta(e, e.gasas, '3'));
    expect(canal.publicaciones).toHaveLength(0);
    const tecnico = [...m4.inventario.lotes.values()].find(
      (l) => l.clinicaId === e.clinicaId && l.esTecnico,
    )!;
    expect(tecnico.cantidadDisponible).toBe('-2.00');
    const r = await alertas(e.auxiliar).expect(200);
    expect(items(r)).toEqual([
      expect.objectContaining({
        tipo: 'EXISTENCIA_NEGATIVA',
        producto: expect.objectContaining({ productoId: e.gasas }),
        lote: { loteId: tecnico.id, codigoLote: 'SIN-LOTE' },
        cantidad: '-2.00',
      }),
    ]);
    expect((await resumen(e.auxiliar).expect(200)).body.EXISTENCIA_NEGATIVA).toBe(1);

    // Una entrada de mercancía que compensa el faltante hace desaparecer la alerta (M4-003).
    await entrar(e, e.gasas, { cantidad: '2' });
    expect(items(await alertas(e.auxiliar, '?tipo=EXISTENCIA_NEGATIVA').expect(200))).toEqual([]);
  });

  it('SC-001: todo insumo aplicado que deja un lote negativo (M4-007) aparece como «Existencia negativa»', async () => {
    const e = await escenario();
    const lote = sembrar(e, e.amoxicilina, 'AMX0125', '2027-09-30', '0.00');
    const canal = await entregar('atencion', sobreDeAtencion(e, e.amoxicilina, lote.id));
    expect(canal.publicaciones).toHaveLength(0);
    expect(m4.inventario.lotes.get(lote.id)?.cantidadDisponible).toBe('-1.00');
    const r = await alertas(e.auxiliar).expect(200);
    expect(items(r)).toEqual([
      expect.objectContaining({
        tipo: 'EXISTENCIA_NEGATIVA',
        producto: expect.objectContaining({ productoId: e.amoxicilina }),
        lote: { loteId: lote.id, codigoLote: 'AMX0125' },
        cantidad: '-1.00',
      }),
    ]);
  });

  it.each([
    { caso: 'No alcanza', fecha: '2026-12-31', venta: '3', saldoLote: '0.00' },
    { caso: 'Solo vencidos', fecha: '2026-12-03', venta: '2', saldoLote: '1.00' },
  ])(
    'M4-010 «$caso»: el faltante de un producto con lote genera «Existencia negativa» en SIN-LOTE',
    async ({ fecha, venta, saldoLote }) => {
      const e = await escenario();
      const lote = sembrar(e, e.amoxicilina, 'AMX1', fecha, '1.00');
      expect(items(await alertas(e.auxiliar, '?tipo=EXISTENCIA_NEGATIVA').expect(200))).toEqual([]);

      const canal = await entregar('venta', sobreDeVenta(e, e.amoxicilina, venta));
      expect(canal.publicaciones).toHaveLength(0);
      expect(m4.inventario.lotes.get(lote.id)?.cantidadDisponible).toBe(saldoLote);
      const r = await alertas(e.auxiliar, '?tipo=EXISTENCIA_NEGATIVA').expect(200);
      expect(items(r)).toEqual([
        expect.objectContaining({
          tipo: 'EXISTENCIA_NEGATIVA',
          producto: expect.objectContaining({ productoId: e.amoxicilina }),
          lote: { loteId: expect.any(String), codigoLote: 'SIN-LOTE' },
          cantidad: '-2.00',
        }),
      ]);
      expect((await resumen(e.auxiliar).expect(200)).body.EXISTENCIA_NEGATIVA).toBe(1);
    },
  );

  it('filtro por tipo; un tipo desconocido → 400 DATOS_INVALIDOS con el mensaje global', async () => {
    const e = await escenario();
    sembrar(e, e.amoxicilina, 'HOY', '2026-12-04', '4.00');
    sembrar(e, e.amoxicilina, 'AMX2', '2027-01-13', '4.00');
    sembrar(e, e.amoxicilina, 'AMX3', '2026-11-01', '5.00');
    sembrar(e, e.amoxicilina, 'VACIO', '2026-11-01', '0.00');
    sembrar(e, e.amoxicilina, 'NEGATIVO', '2026-11-01', '-1.00');
    expect(
      items(await alertas(e.auxiliar, '?tipo=VENCIDO').expect(200)).map((a) => [
        a.tipo,
        a.lote?.codigoLote,
      ]),
    ).toEqual([['VENCIDO', 'AMX3']]);
    expect(items(await alertas(e.auxiliar, '?tipo=STOCK_BAJO').expect(200))).toEqual([]);
    const malo = await alertas(e.auxiliar, '?tipo=CADUCADO').expect(400);
    expect(malo.body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      mensaje: MENSAJE_DATOS,
      detalles: [
        {
          campo: 'tipo',
          problema: 'Debe ser uno de: STOCK_BAJO, EXISTENCIA_NEGATIVA, POR_VENCER, VENCIDO',
        },
      ],
    });
  });

  it('aislamiento por sede: cada sede ve solo lo suyo y el resumen también', async () => {
    const e = await escenario();
    sembrar(e, e.amoxicilina, 'EN-SEDE-2', '2026-11-01', '5.00', SEDE_2);
    sembrar(e, e.gasas, 'SIN-LOTE', null, '-1.00', SEDE_2);
    expect(items(await alertas(e.auxiliar).expect(200))).toEqual([]);
    expect((await resumen(e.auxiliar).expect(200)).body).toEqual({
      STOCK_BAJO: 0,
      EXISTENCIA_NEGATIVA: 0,
      POR_VENCER: 0,
      VENCIDO: 0,
    });
    expect(items(await alertas(e.auxiliar, '', SEDE_2).expect(200)).map((a) => a.tipo)).toEqual([
      'EXISTENCIA_NEGATIVA',
      'VENCIDO',
    ]);
    expect((await resumen(e.auxiliar, SEDE_2).expect(200)).body).toMatchObject({
      EXISTENCIA_NEGATIVA: 1,
      VENCIDO: 1,
    });
  });

  it('aislamiento por clínica: lo de otra clínica no aparece, y sus días de aviso tampoco se mezclan', async () => {
    const a = await escenario();
    const b = await escenario();
    sembrar(a, a.amoxicilina, 'A-75', '2027-02-17', '3.00'); // 75 días
    sembrar(b, b.amoxicilina, 'B-75', '2027-02-17', '3.00');
    sembrar(b, b.gasas, 'SIN-LOTE', null, '-4.00');
    await cambiarDias(a.administrador, { diasAvisoVencimiento: 90 }).expect(200);

    expect(items(await alertas(a.auxiliar).expect(200)).map((x) => x.lote?.codigoLote)).toEqual([
      'A-75',
    ]);
    expect(items(await alertas(b.auxiliar).expect(200)).map((x) => x.tipo)).toEqual([
      'EXISTENCIA_NEGATIVA',
    ]);
    expect((await configuracion(b.administrador).expect(200)).body).toEqual({
      diasAvisoVencimiento: 60,
      version: 0,
    });
    expect((await configuracion(a.administrador).expect(200)).body).toEqual({
      diasAvisoVencimiento: 90,
      version: 1,
    });
  });

  it('un producto archivado no genera «Stock bajo» (sus lotes siguen alertando por negativo, por vencer y vencido)', async () => {
    const e = await escenario();
    await minimo(e, e.amoxicilina, '50', e.amoxicilinaVersion);
    sembrar(e, e.amoxicilina, 'VIEJO', '2026-11-01', '5.00');
    expect(items(await alertas(e.auxiliar).expect(200)).map((a) => a.tipo)).toEqual([
      'STOCK_BAJO',
      'VENCIDO',
    ]);
    // El mínimo subió la versión del producto: la actual es la siguiente.
    await como(
      e.administrador,
      request(m4.url).patch(`/admin/productos/${e.amoxicilina}/archivar`),
      null,
    )
      .send({ version: e.amoxicilinaVersion + 1 })
      .expect(200);
    expect(items(await alertas(e.auxiliar).expect(200)).map((a) => a.tipo)).toEqual(['VENCIDO']);
  });

  describe('configuración de los días de aviso (US2, FR-003)', () => {
    it('GET: sin configuración rige 60 con versión 0; PUT la crea (versión 1) y la siguiente la sube de uno en uno', async () => {
      const e = await escenario();
      expect((await configuracion(e.administrador).expect(200)).body).toEqual({
        diasAvisoVencimiento: 60,
        version: 0,
      });
      expect(
        (await cambiarDias(e.administrador, { diasAvisoVencimiento: 90, version: 0 }).expect(200))
          .body,
      ).toEqual({
        diasAvisoVencimiento: 90,
        version: 1,
      });
      expect(
        (await cambiarDias(e.administrador, { diasAvisoVencimiento: 30, version: 1 }).expect(200))
          .body,
      ).toEqual({
        diasAvisoVencimiento: 30,
        version: 2,
      });
      expect((await configuracion(e.administrador).expect(200)).body).toEqual({
        diasAvisoVencimiento: 30,
        version: 2,
      });
    });

    it('validación: 1 y 365 se aceptan; 0, 366, decimales, texto, sin días y campos desconocidos → 400 DATOS_INVALIDOS en español y no cambian nada', async () => {
      const e = await escenario();
      await cambiarDias(e.administrador, { diasAvisoVencimiento: 1 }).expect(200);
      await cambiarDias(e.administrador, { diasAvisoVencimiento: 365, version: 1 }).expect(200);
      for (const dias of [0, 366, -1, 1.5, '90', null]) {
        const r = await cambiarDias(e.administrador, {
          diasAvisoVencimiento: dias,
          version: 2,
        }).expect(400);
        expect(r.body).toMatchObject({
          codigoError: 'DATOS_INVALIDOS',
          mensaje: MENSAJE_DATOS,
          detalles: [{ campo: 'diasAvisoVencimiento', problema: MENSAJE_DIAS }],
        });
      }
      const sinDias = await cambiarDias(e.administrador, { version: 2 }).expect(400);
      expect(sinDias.body.detalles[0]).toMatchObject({ campo: 'diasAvisoVencimiento' });
      await cambiarDias(e.administrador, { diasAvisoVencimiento: 30, version: 2, otro: 1 }).expect(
        400,
      );
      expect((await configuracion(e.administrador).expect(200)).body).toEqual({
        diasAvisoVencimiento: 365,
        version: 2,
      });
    });

    it('versión: sin la versión leída (si ya hay configuración) → 400; una vieja → 409 VERSION_EN_CONFLICTO y no cambia nada', async () => {
      const e = await escenario();
      const nula = await cambiarDias(e.administrador, {
        diasAvisoVencimiento: 30,
        version: null,
      }).expect(400);
      expect(nula.body.detalles[0]).toMatchObject({ campo: 'version' });
      await cambiarDias(e.administrador, { diasAvisoVencimiento: 90 }).expect(200);
      const sinVersion = await cambiarDias(e.administrador, { diasAvisoVencimiento: 30 }).expect(
        400,
      );
      expect(sinVersion.body.detalles[0]).toMatchObject({ campo: 'version' });
      const vieja = await cambiarDias(e.administrador, {
        diasAvisoVencimiento: 30,
        version: 0,
      }).expect(409);
      expect(vieja.body).toMatchObject({
        codigoError: 'VERSION_EN_CONFLICTO',
        mensaje: MENSAJE_VERSION,
      });
      expect((await configuracion(e.administrador).expect(200)).body).toEqual({
        diasAvisoVencimiento: 90,
        version: 1,
      });
    });

    it('roles: solo ADMIN_CLINICA lee y cambia los días (AUX_FARMACIA y otros → 403 PROHIBIDO); sin token → 401; no usa la sede activa', async () => {
      const e = await escenario();
      for (const rol of ['AUX_FARMACIA', 'CAJERO', 'VETERINARIO', 'RECEPCIONISTA']) {
        const t = tokenDe([rol], e.clinicaId);
        expect((await configuracion(t).expect(403)).body.codigoError).toBe('PROHIBIDO');
        expect(
          (await cambiarDias(t, { diasAvisoVencimiento: 90 }).expect(403)).body.codigoError,
        ).toBe('PROHIBIDO');
      }
      expect((await configuracion(e.auxiliar).expect(403)).body.codigoError).toBe('PROHIBIDO');
      await request(m4.url).get('/admin/configuracion-alertas').expect(401);
      await request(m4.url)
        .put('/admin/configuracion-alertas')
        .send({ diasAvisoVencimiento: 90 })
        .expect(401);
      // Sin X-Sede-Id (el administrador no necesita sede para configurar).
      await configuracion(e.administrador).expect(200);
    });
  });

  it('roles y sede de las alertas: AUX_FARMACIA y ADMIN_CLINICA pueden; otros roles → 403 PROHIBIDO; sin X-Sede-Id o sede ajena → 403 SEDE_NO_PERMITIDA; sin token → 401', async () => {
    const e = await escenario();
    await alertas(e.administrador).expect(200);
    await resumen(e.administrador).expect(200);
    for (const rol of ['CAJERO', 'VETERINARIO', 'RECEPCIONISTA']) {
      const t = tokenDe([rol], e.clinicaId);
      expect((await alertas(t).expect(403)).body.codigoError).toBe('PROHIBIDO');
      expect((await resumen(t).expect(403)).body.codigoError).toBe('PROHIBIDO');
    }
    const ajena = tokenDe(['AUX_FARMACIA'], e.clinicaId, [SEDE_1]);
    const r = await alertas(ajena, '', SEDE_2).expect(403);
    expect(r.body).toMatchObject({ codigoError: 'SEDE_NO_PERMITIDA', mensaje: MENSAJE_SEDE });
    await resumen(ajena, SEDE_2).expect(403);
    await alertas(e.auxiliar, '', null).expect(403);
    await resumen(e.auxiliar, null).expect(403);
    await request(m4.url).get('/api/alertas').set('X-Sede-Id', SEDE_1).expect(401);
    await request(m4.url).get('/api/alertas/resumen').expect(401);
  });

  it('/docs-json documenta las 4 rutas con roles, cabecera de sede y errores', async () => {
    const docs = (await request(m4.url).get('/docs-json').expect(200)).body;
    const lista = docs.paths['/api/alertas'].get;
    expect(lista.description).toContain('AUX_FARMACIA');
    expect(lista.description).toContain('días de aviso');
    expect(lista.parameters.map((p: { name: string }) => p.name)).toEqual(
      expect.arrayContaining(['X-Sede-Id', 'tipo']),
    );
    expect(lista.responses['400'].description).toContain('DATOS_INVALIDOS');
    expect(docs.paths['/api/alertas/resumen'].get.description).toContain('STOCK_BAJO');
    expect(docs.paths['/admin/configuracion-alertas'].get.description).toContain('ADMIN_CLINICA');
    const put = docs.paths['/admin/configuracion-alertas'].put;
    expect(put.description).toContain('365');
    expect(put.responses['409'].description).toContain('VERSION_EN_CONFLICTO');
    expect(put.responses['400'].description).toContain('DATOS_INVALIDOS');
    expect(docs.components.schemas.CambiarConfiguracionAlertasDto.properties).toMatchObject({
      diasAvisoVencimiento: { type: 'integer', minimum: 1, maximum: 365, example: 90 },
      version: { type: 'integer', minimum: 0, example: 1 },
    });
  });
});
