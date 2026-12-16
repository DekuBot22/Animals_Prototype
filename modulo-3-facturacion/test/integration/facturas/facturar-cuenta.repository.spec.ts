// Feature M3-010
// Acceso a datos de «Facturar cuenta» contra PostgreSQL real. Se salta sin TEST_DATABASE_URL.
// Sin ejecutar todavía en el entorno del constructor de respaldo: lo corre el orquestador.
import { randomUUID } from 'node:crypto';
import { TarifasImpuestoService } from '../../../src/application/services/configuracion/tarifas-impuesto.service';
import request from 'supertest';
import type { EfectoEmisionDocumento } from '../../../src/domain/ports/out/facturas/efecto-emision-documento.port';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { relojFijo } from '../../support/configuracion-fiscal';
import { prepararAppFacturas, TUTOR_ID } from '../../support/facturar-cuenta';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { pacientesSimulados, tutor } from '../../support/pacientes';
import { SEDE_1, USUARIO_1 } from '../../support/tokens';

const OTRO_TUTOR = '1b7c2e5e-5b6d-4d8c-9a77-0f6f7e0b4a21';
const ahora = new Date('2027-01-01T04:30:00.000Z');
const pacientes = pacientesSimulados();

describeConBaseDeDatos('Facturar cuenta con PostgreSQL', () => {
  let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
  let prisma: PrismaService;
  let clinicaId: string;
  let otraClinica: string;
  const efectoFallido = { activo: false };
  const efecto: EfectoEmisionDocumento = {
    ejecutar: async () => {
      if (efectoFallido.activo) throw new Error('transmisión caída');
    },
  };

  const http = () => request(t.app.getHttpServer());
  const cabecera = (clinica = clinicaId, rol = 'CAJERO') => ({
    Authorization: t.token(clinica, rol, [SEDE_1], USUARIO_1),
    'X-Sede-Id': SEDE_1,
  });
  const emitir = (cargoIds: string[], extra: object = {}, clinica = clinicaId) =>
    http()
      .post('/api/facturas')
      .set(cabecera(clinica))
      .send({ tutorId: TUTOR_ID, cargoIds, ...extra });

  async function sembrarClinica(id: string) {
    const marca = {
      creadoPor: USUARIO_1,
      creadoEn: ahora,
      actualizadoPor: USUARIO_1,
      actualizadoEn: ahora,
    };
    await prisma.configuracionFiscal.create({
      data: {
        clinicaId: id,
        razonSocial: 'Patitas SAS',
        nit: '800197268',
        digitoVerificacion: '4',
        responsableIva: true,
        direccion: 'Calle 1 # 2-30',
        ciudad: 'Bogotá',
        telefono: '6015550100',
        email: 'facturacion@patitas.example',
        facturacionElectronicaActiva: false,
        ambiente: 'PRUEBAS',
        ...marca,
      },
    });
    await prisma.resolucionNumeracion.create({
      data: {
        clinicaId: id,
        tipoDocumento: 'FACTURA',
        prefijo: 'FE',
        numeroResolucion: '18764000001',
        fechaResolucion: new Date('2026-12-14'),
        rangoDesde: 1n,
        rangoHasta: 5000n,
        vigenteDesde: new Date('2026-12-14'),
        vigenteHasta: new Date('2027-12-14'),
        ultimoNumero: 0n,
        activa: true,
        ...marca,
      },
    });
  }

  async function cargo(id: string, parcial: Record<string, unknown> = {}) {
    return prisma.cargo.create({
      data: {
        clinicaId: id,
        sedeId: SEDE_1,
        origen: 'ATENCION',
        origenId: randomUUID(),
        origenLinea: randomUUID(),
        tipo: 'SERVICIO',
        tutorId: TUTOR_ID,
        tutorNombre: 'Ana Gómez',
        tutorTipoDocumento: 'CC',
        tutorNumeroDocumento: '0010823',
        mascotaId: randomUUID(),
        mascotaNombre: 'Luna',
        descripcion: 'Consulta general',
        cantidad: '1.00',
        precioUnitario: '60000.00',
        categoriaImpuesto: 'GENERAL',
        fechaServicio: new Date('2026-12-01T20:30:00Z'),
        ...parcial,
        categoriaServicio: (parcial.tipo ?? 'SERVICIO') === 'SERVICIO' ? 'CONSULTA' : null,
      },
    });
  }
  const ultimoNumero = async (id = clinicaId) =>
    (await prisma.resolucionNumeracion.findFirstOrThrow({ where: { clinicaId: id } })).ultimoNumero;

  async function arrancar(efectos?: EfectoEmisionDocumento[]) {
    t = await prepararAppFacturas({
      pacientes,
      reloj: { ahora: relojFijo },
      databaseUrl: TEST_DATABASE_URL,
      efectos,
    });
    await t.iniciar();
    prisma = t.app.get(PrismaService);
  }
  const limpiar = async () => {
    if (!prisma) return;
    for (const id of [clinicaId, otraClinica]) {
      await prisma.facturaLinea.deleteMany({ where: { clinicaId: id } });
      await prisma.factura.deleteMany({ where: { clinicaId: id } });
      await prisma.cargo.deleteMany({ where: { clinicaId: id } });
      await prisma.resolucionNumeracion.deleteMany({ where: { clinicaId: id } });
      await prisma.tarifaImpuesto.deleteMany({ where: { clinicaId: id } });
      await prisma.configuracionFiscal.deleteMany({ where: { clinicaId: id } });
    }
  };

  beforeAll(async () => {
    await arrancar([efecto]);
  }, 90_000);
  afterAll(async () => {
    await limpiar();
    await t?.cerrar();
  }, 90_000);
  beforeEach(async () => {
    clinicaId = randomUUID();
    otraClinica = randomUUID();
    efectoFallido.activo = false;
    jest.clearAllMocks();
    pacientes.obtenerTutor.mockResolvedValue(tutor);
    await sembrarClinica(clinicaId);
    await sembrarClinica(otraClinica);
  });
  afterEach(limpiar);

  it('Factura: guarda factura, líneas y cargos con los importes exactos y la hora de PostgreSQL', async () => {
    const consulta = await cargo(clinicaId);
    const producto = await cargo(clinicaId, {
      tipo: 'PRODUCTO',
      descripcion: 'Antipulgas',
      precioUnitario: '18000.00',
      categoriaImpuesto: 'EXCLUIDO',
    });
    const [{ antes }] = await prisma.$queryRaw<
      Array<{ antes: Date }>
    >`SELECT clock_timestamp() AS antes`;
    const { body } = await emitir([consulta.id, producto.id]).expect(201);
    const [{ despues }] = await prisma.$queryRaw<
      Array<{ despues: Date }>
    >`SELECT clock_timestamp() AS despues`;
    expect(body).toMatchObject({ numero: 'FE-1', total: '89400.00', totalImpuestos: '11400.00' });

    const factura = await prisma.factura.findUniqueOrThrow({
      where: { clinicaId, id: body.facturaId },
    });
    expect(factura).toMatchObject({
      clinicaId,
      sedeId: SEDE_1,
      numero: 'FE-1',
      consecutivo: 1n,
      tipoAdquiriente: 'TUTOR',
      tutorId: TUTOR_ID,
      emisorRazonSocial: 'Patitas SAS',
      estado: 'EMITIDA',
      estadoPago: 'PENDIENTE',
      estadoDian: null,
      version: 1,
      emitidaPor: USUARIO_1,
    });
    expect(factura.total.toString()).toBe('89400');
    expect(factura.saldo.toString()).toBe('89400');
    expect(factura.emitidaEn.getTime()).toBeGreaterThanOrEqual(antes.getTime());
    expect(factura.emitidaEn.getTime()).toBeLessThanOrEqual(despues.getTime());
    const lineas = await prisma.facturaLinea.findMany({
      where: { clinicaId, facturaId: factura.id },
    });
    expect(lineas.map((l) => l.totalLinea.toFixed(2)).sort()).toEqual(['18000.00', '71400.00']);
    for (const id of [consulta.id, producto.id]) {
      expect(await prisma.cargo.findUniqueOrThrow({ where: { clinicaId, id } })).toMatchObject({
        estado: 'FACTURADO',
        facturaId: factura.id,
      });
    }
    expect(await ultimoNumero()).toBe(1n);

    const detalle = (await http().get(`/api/facturas/${factura.id}`).set(cabecera()).expect(200))
      .body;
    expect(detalle).toMatchObject({ numero: 'FE-1', total: '89400.00', saldo: '89400.00' });
    expect(detalle.lineas).toHaveLength(2);
  });

  it('Facturación simultánea: dos emisiones de los mismos cargos dejan una factura y un 409', async () => {
    const a = await cargo(clinicaId);
    const b = await cargo(clinicaId);
    const respuestas = await Promise.all([emitir([a.id, b.id]), emitir([a.id, b.id])]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(respuestas.find((r) => r.status === 409)?.body.codigoError).toBe('CARGO_NO_PENDIENTE');
    expect(await prisma.factura.count({ where: { clinicaId } })).toBe(1);
    expect(await prisma.facturaLinea.count({ where: { clinicaId } })).toBe(2);
    expect(await ultimoNumero()).toBe(1n);
  });

  it('Cruce A,B y B,A: sin interbloqueo ni 5xx, una gana y la otra recibe 409', async () => {
    for (let ronda = 0; ronda < 8; ronda++) {
      const a = await cargo(clinicaId);
      const b = await cargo(clinicaId);
      const respuestas = await Promise.all([emitir([a.id, b.id]), emitir([b.id, a.id])]);
      expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
    }
    expect(await prisma.factura.count({ where: { clinicaId } })).toBe(8);
    expect(await ultimoNumero()).toBe(8n);
  }, 60_000);

  it('Consecutivos: emisiones simultáneas de cargos distintos numeran sin huecos ni repetidos', async () => {
    const cargos = await Promise.all(Array.from({ length: 10 }, () => cargo(clinicaId)));
    const respuestas = await Promise.all(cargos.map((c) => emitir([c.id])));
    expect(respuestas.map((r) => r.status)).toEqual(Array(10).fill(201));
    expect(respuestas.map((r) => r.body.numero).sort()).toEqual(
      Array.from({ length: 10 }, (_, i) => `FE-${i + 1}`).sort(),
    );
    expect(await ultimoNumero()).toBe(10n);
  }, 60_000);

  it('Descartar contra emitir a la vez: gana uno solo y el cargo no queda en dos estados', async () => {
    const c = await cargo(clinicaId);
    const [emision, descarte] = await Promise.all([
      emitir([c.id]),
      http()
        .post(`/api/cargos/${c.id}/descarte`)
        .set(cabecera(clinicaId, 'ADMIN_CLINICA'))
        .send({ motivo: 'Cortesía de la clínica' }),
    ]);
    expect([201, 409]).toContain(emision.status);
    expect([200, 409]).toContain(descarte.status);
    expect(emision.status === 201).not.toBe(descarte.status === 200);
    const final = await prisma.cargo.findUniqueOrThrow({ where: { clinicaId, id: c.id } });
    expect(final.estado).toBe(emision.status === 201 ? 'FACTURADO' : 'DESCARTADO');
    expect(await prisma.factura.count({ where: { clinicaId } })).toBe(
      emision.status === 201 ? 1 : 0,
    );
  });

  it('Aislamiento: otra clínica no ve ni factura cargos ni facturas ajenos', async () => {
    const mio = await cargo(clinicaId);
    const ajeno = await cargo(otraClinica);
    expect((await emitir([ajeno.id]).expect(404)).body.codigoError).toBe('CARGO_NO_ENCONTRADO');
    expect((await emitir([mio.id, ajeno.id]).expect(404)).body.codigoError).toBe(
      'CARGO_NO_ENCONTRADO',
    );
    expect(
      await prisma.cargo.findUniqueOrThrow({ where: { clinicaId: otraClinica, id: ajeno.id } }),
    ).toMatchObject({
      estado: 'PENDIENTE',
    });
    const { body } = await emitir([mio.id]).expect(201);
    await http().get(`/api/facturas/${body.facturaId}`).set(cabecera(otraClinica)).expect(404);
    expect(
      (await http().get('/api/facturas').set(cabecera(otraClinica)).expect(200)).body.total,
    ).toBe(0);
    expect(
      (
        await http().get(`/api/cuentas/${TUTOR_ID}`).set(cabecera(otraClinica)).expect(200)
      ).body.grupos
        .flatMap((g: { cargos: unknown[] }) => g.cargos)
        .map((c: unknown) => (c as { cargoId: string }).cargoId),
    ).toEqual([ajeno.id]);
    await http()
      .post(`/api/cargos/${ajeno.id}/descarte`)
      .set(cabecera(clinicaId, 'ADMIN_CLINICA'))
      .send({ motivo: 'Intento desde otra clínica' })
      .expect(404);
  });

  it('Efecto fallido: nada queda guardado y el consecutivo no avanza', async () => {
    const c = await cargo(clinicaId);
    efectoFallido.activo = true;
    const respuesta = await emitir([c.id]);
    // Ningún endpoint responde 5xx: el fallo inesperado sale como 422 ERROR_INESPERADO.
    expect(respuesta.status).toBe(422);
    expect(await prisma.factura.count({ where: { clinicaId } })).toBe(0);
    expect(await prisma.facturaLinea.count({ where: { clinicaId } })).toBe(0);
    expect((await prisma.cargo.findUniqueOrThrow({ where: { clinicaId, id: c.id } })).estado).toBe(
      'PENDIENTE',
    );
    expect(await ultimoNumero()).toBe(0n);
    efectoFallido.activo = false;
    expect((await emitir([c.id]).expect(201)).body.numero).toBe('FE-1');
  });

  it('Restricciones: la base rechaza totales incoherentes y un cargo en dos líneas vigentes', async () => {
    const c = await cargo(clinicaId);
    const { body } = await emitir([c.id]).expect(201);
    await expect(
      prisma.$executeRaw`UPDATE factura SET total = total + 1 WHERE id = ${body.facturaId}::uuid`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`UPDATE factura SET saldo = total + 1 WHERE id = ${body.facturaId}::uuid`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`UPDATE factura SET tipo_adquiriente = 'OTRO' WHERE id = ${body.facturaId}::uuid`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`INSERT INTO factura_linea (clinica_id, factura_id, cargo_id, descripcion, cantidad, precio_unitario, base_gravable, categoria_impuesto, porcentaje_impuesto, valor_impuesto, total_linea)
        SELECT clinica_id, factura_id, cargo_id, descripcion, cantidad, precio_unitario, base_gravable, categoria_impuesto, porcentaje_impuesto, valor_impuesto, total_linea
        FROM factura_linea WHERE factura_id = ${body.facturaId}::uuid`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`UPDATE factura_linea SET total_linea = total_linea + 1 WHERE factura_id = ${body.facturaId}::uuid`,
    ).rejects.toThrow();
    // Una línea anulada sí permite volver a facturar el cargo (nota crédito, M3-013).
    await prisma.$executeRaw`UPDATE factura_linea SET anulada = true WHERE factura_id = ${body.facturaId}::uuid`;
    await prisma.$executeRaw`INSERT INTO factura_linea (clinica_id, factura_id, cargo_id, descripcion, cantidad, precio_unitario, base_gravable, categoria_impuesto, porcentaje_impuesto, valor_impuesto, total_linea)
      SELECT clinica_id, factura_id, cargo_id, descripcion, cantidad, precio_unitario, base_gravable, categoria_impuesto, porcentaje_impuesto, valor_impuesto, total_linea
      FROM factura_linea WHERE factura_id = ${body.facturaId}::uuid`;
  });

  it('Cuentas: lista, busca, pagina y agrupa solo cargos pendientes de la sede activa', async () => {
    await cargo(clinicaId);
    await cargo(clinicaId, {
      tipo: 'PRODUCTO',
      precioUnitario: '18000.00',
      categoriaImpuesto: 'EXCLUIDO',
    });
    await cargo(clinicaId, { estado: 'DESCARTADO' });
    await cargo(clinicaId, { sedeId: '33333333-3333-4333-8333-333333333333' });
    await cargo(clinicaId, {
      tutorId: OTRO_TUTOR,
      tutorNombre: 'Zoe Pérez',
      tutorNumeroDocumento: '555',
    });
    const lista = (await http().get('/api/cuentas').set(cabecera()).expect(200)).body;
    expect(lista.total).toBe(2);
    expect(lista.items.map((i: { tutorNombre: string }) => i.tutorNombre)).toEqual([
      'Ana Gómez',
      'Zoe Pérez',
    ]);
    expect(lista.items[0]).toMatchObject({ cargosPendientes: 2, totalEstimado: '89400.00' });
    const buscada = (await http().get('/api/cuentas?q=ZOE').set(cabecera()).expect(200)).body;
    expect(buscada.items.map((i: { tutorId: string }) => i.tutorId)).toEqual([OTRO_TUTOR]);
    const porDocumento = (await http().get('/api/cuentas?q=0010').set(cabecera()).expect(200)).body;
    expect(porDocumento.total).toBe(1);
    // Los comodines de LIKE se buscan como texto, no como patrón.
    expect((await http().get('/api/cuentas?q=%25').set(cabecera()).expect(200)).body.total).toBe(0);
    const pagina2 = (
      await http().get('/api/cuentas?pagina=2&tamanoPagina=1').set(cabecera()).expect(200)
    ).body;
    expect(pagina2.items).toHaveLength(1);
    const detalle = (await http().get(`/api/cuentas/${TUTOR_ID}`).set(cabecera()).expect(200)).body;
    expect(detalle.grupos.flatMap((g: { cargos: unknown[] }) => g.cargos)).toHaveLength(2);
    expect(detalle.totales.total).toBe('89400.00');
  });

  it('Facturas: busca por número, adquiriente y fechas locales, con orden estable y sin comodines', async () => {
    const [a, b] = [await cargo(clinicaId), await cargo(clinicaId)];
    await emitir([a.id]).expect(201);
    await emitir([b.id], {
      adquiriente: {
        tipo: 'OTRO',
        tipoDocumento: 'NIT',
        numeroDocumento: '900',
        nombre: 'Clínica Norte',
      },
    }).expect(201);
    await prisma.$executeRaw`UPDATE factura SET emitida_en = CASE numero
      WHEN 'FE-1' THEN TIMESTAMPTZ '2027-01-01T04:30:00Z'
      ELSE TIMESTAMPTZ '2027-01-01T05:00:00Z' END WHERE clinica_id = ${clinicaId}::uuid`;
    const buscar = async (consulta: string) =>
      (await http().get(`/api/facturas?${consulta}`).set(cabecera()).expect(200)).body;
    expect((await buscar('')).items.map((f: { numero: string }) => f.numero)).toEqual([
      'FE-2',
      'FE-1',
    ]);
    expect((await buscar('q=fe-1')).total).toBe(1);
    expect((await buscar('q=NORTE')).items[0].numero).toBe('FE-2');
    expect((await buscar('q=0010823')).items[0].numero).toBe('FE-1');
    expect((await buscar('q=%25')).total).toBe(0);
    expect((await buscar('desde=2026-12-31&hasta=2026-12-31')).items).toMatchObject([
      { numero: 'FE-1' },
    ]);
    expect((await buscar('desde=2027-01-01')).items).toMatchObject([{ numero: 'FE-2' }]);
    expect((await buscar('hasta=2026-12-30')).total).toBe(0);
    expect((await buscar('estado=EMITIDA&estadoPago=PENDIENTE')).total).toBe(2);
    expect((await buscar('estadoPago=PAGADA')).total).toBe(0);
    expect((await buscar('pagina=2&tamanoPagina=1')).items[0].numero).toBe('FE-1');
  });

  it('M3-001 T029: cambiar GENERAL y la razón social conserva la factura y sus líneas', async () => {
    const c = await cargo(clinicaId);
    const { body } = await emitir([c.id]).expect(201);
    const detalle = async () =>
      (
        await http()
          .get('/api/facturas/' + body.facturaId)
          .set(cabecera())
          .expect(200)
      ).body;
    const antes = await detalle();
    expect(antes).toMatchObject({
      emisor: { razonSocial: 'Patitas SAS' },
      lineas: [{ porcentajeImpuesto: '19.00' }],
    });
    expect(
      (
        await prisma.tarifaImpuesto.updateMany({
          where: { clinicaId, categoria: 'GENERAL' },
          data: { porcentaje: '25.00' },
        })
      ).count,
    ).toBe(1);
    expect(
      (
        await prisma.configuracionFiscal.updateMany({
          where: { clinicaId },
          data: { razonSocial: 'Otra SAS' },
        })
      ).count,
    ).toBe(1);
    expect(await detalle()).toEqual(antes);
  });

  it('SC-002: en cada factura la suma SQL de líneas coincide con el total y el detalle sigue fecha e id', async () => {
    const ids = [randomUUID(), randomUUID(), randomUUID()].sort();
    for (const [i, id] of ids.entries())
      await cargo(clinicaId, {
        id,
        fechaServicio: new Date(i === 0 ? '2026-12-03' : '2026-12-01'),
      });
    const { body } = await emitir(ids).expect(201);
    await emitir([(await cargo(clinicaId)).id]).expect(201);
    const detalle = await http()
      .get('/api/facturas/' + body.facturaId)
      .set(cabecera())
      .expect(200);
    expect(detalle.body.lineas.map((l: { cargoId: string }) => l.cargoId)).toEqual([
      ids[1],
      ids[2],
      ids[0],
    ]);
    const filas = await prisma.$queryRaw<
      { cuadra: boolean }[]
    >`SELECT f.total = SUM(l.total_linea) AS cuadra
      FROM factura f LEFT JOIN factura_linea l ON l.clinica_id=f.clinica_id AND l.factura_id=f.id
      WHERE f.clinica_id=${clinicaId}::uuid GROUP BY f.id`;
    expect(filas).toEqual([{ cuadra: true }, { cuadra: true }]);
  });

  it('NFR-002: p95 de 20 emisiones seguidas con M1 simulado menor de 800 ms', async () => {
    const tiempos: number[] = [];
    for (let i = 0; i < 20; i++) {
      const c = await cargo(clinicaId);
      const inicio = performance.now();
      await emitir([c.id]).expect(201);
      tiempos.push(performance.now() - inicio);
    }
    expect(tiempos.sort((a, b) => a - b)[18]).toBeLessThan(800);
  }, 60000);

  it('SIN_RESOLUCION_VIGENTE: otra transacción agota la numeración después de verificar y no queda ninguna escritura de la emisión', async () => {
    const c = await cargo(clinicaId);
    await prisma.$executeRaw`UPDATE resolucion_numeracion SET ultimo_numero=rango_hasta-1 WHERE clinica_id=${clinicaId}::uuid`;
    const tarifas = t.app.get(TarifasImpuestoService);
    const verificar = tarifas.verificarPuedeFacturar.bind(tarifas);
    const espia = jest
      .spyOn(tarifas, 'verificarPuedeFacturar')
      .mockImplementationOnce(async (id, tx) => {
        await verificar(id, tx);
        await prisma.$executeRaw`UPDATE resolucion_numeracion SET ultimo_numero=rango_hasta WHERE clinica_id=${id}::uuid`;
      });
    try {
      expect((await emitir([c.id]).expect(409)).body.codigoError).toBe('SIN_RESOLUCION_VIGENTE');
      expect(await ultimoNumero()).toBe(5000n);
      expect(await prisma.factura.count({ where: { clinicaId } })).toBe(0);
      expect(await prisma.facturaLinea.count({ where: { clinicaId } })).toBe(0);
      expect(await prisma.tarifaImpuesto.count({ where: { clinicaId } })).toBe(0);
      expect(
        await prisma.cargo.findUniqueOrThrow({ where: { clinicaId, id: c.id } }),
      ).toMatchObject({ estado: 'PENDIENTE', facturaId: null });
    } finally {
      espia.mockRestore();
    }
  });

  it('Descarte: deja el motivo y el responsable en el cargo', async () => {
    const c = await cargo(clinicaId);
    await http()
      .post(`/api/cargos/${c.id}/descarte`)
      .set(cabecera(clinicaId, 'ADMIN_CLINICA'))
      .send({ motivo: 'Cortesía de la clínica' })
      .expect(200);
    expect(await prisma.cargo.findUniqueOrThrow({ where: { clinicaId, id: c.id } })).toMatchObject({
      estado: 'DESCARTADO',
      motivoDescarte: 'Cortesía de la clínica',
      descartadoPor: USUARIO_1,
    });
    await emitir([c.id]).expect(409);
  });
});
