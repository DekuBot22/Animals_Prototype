// Feature M3-014
// Anulación de facturas contra PostgreSQL real. Se salta sin TEST_DATABASE_URL.
// Sin ejecutar todavía en el entorno del constructor de respaldo: lo corre el orquestador.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { EfectoEmisionDocumento } from '../../../src/domain/ports/out/facturas/efecto-emision-documento.port';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { relojFijo } from '../../support/configuracion-fiscal';
import { prepararAppFacturas, TUTOR_ID } from '../../support/facturar-cuenta';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { pacientesSimulados, tutor } from '../../support/pacientes';
import { SEDE_1, USUARIO_1 } from '../../support/tokens';

const ahora = new Date('2027-01-01T04:30:00.000Z');
const pacientes = pacientesSimulados();
const nit = {
  tipo: 'OTRO',
  tipoDocumento: 'NIT',
  numeroDocumento: '900123456',
  nombre: 'Veterinaria Amiga SAS',
  email: 'compras@amiga.example',
};

describeConBaseDeDatos('Anular factura con PostgreSQL', () => {
  let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
  let prisma: PrismaService;
  let clinicaId: string;
  let otraClinica: string;
  const efectoFallido = { activo: false };
  const efecto: EfectoEmisionDocumento = {
    ejecutar: async (documento) => {
      if (efectoFallido.activo && documento.tipo === 'NOTA_CREDITO') {
        throw new Error('transmisión caída');
      }
    },
  };

  const http = () => request(t.app.getHttpServer());
  const cabecera = (rol: string, clinica = clinicaId) => ({
    Authorization: t.token(clinica, rol, [SEDE_1], USUARIO_1),
    'X-Sede-Id': SEDE_1,
  });
  const emitir = (cargoIds: string[]) =>
    http().post('/api/facturas').set(cabecera('CAJERO')).send({ tutorId: TUTOR_ID, cargoIds });
  const anular = (id: string, extra: object = {}, clinica = clinicaId) =>
    http()
      .post('/api/facturas/' + id + '/anulacion')
      .set(cabecera('ADMIN_CLINICA', clinica))
      .send({ motivo: 'ERROR_EN_COBRO', observacion: 'Cobro duplicado', version: 1, ...extra });
  const abrirCaja = () =>
    http()
      .post('/api/cajas/sesiones')
      .set(cabecera('CAJERO'))
      .send({ baseInicial: '0' })
      .expect(201);
  const pagar = (id: string) =>
    http()
      .post('/api/facturas/' + id + '/pagos')
      .set(cabecera('CAJERO'))
      .send({ medio: 'EFECTIVO', valor: '89400', recibido: '100000' });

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
    await prisma.resolucionNumeracion.createMany({
      data: [
        {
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
        {
          clinicaId: id,
          tipoDocumento: 'NOTA_CREDITO',
          prefijo: 'NC',
          rangoDesde: 1n,
          rangoHasta: 5000n,
          ultimoNumero: 0n,
          activa: true,
          ...marca,
        },
      ],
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
  /** Una factura de dos cargos (consulta y producto excluido): total 89.400. */
  async function facturar(id = clinicaId) {
    const consulta = await cargo(id);
    const producto = await cargo(id, {
      tipo: 'PRODUCTO',
      descripcion: 'Antipulgas',
      precioUnitario: '18000.00',
      categoriaImpuesto: 'EXCLUIDO',
    });
    const cuerpo = { tutorId: TUTOR_ID, cargoIds: [consulta.id, producto.id] };
    const { body } = await http()
      .post('/api/facturas')
      .set(cabecera('CAJERO', id))
      .send(cuerpo)
      .expect(201);
    return { facturaId: body.facturaId as string, cargoIds: cuerpo.cargoIds };
  }
  const numero = async (tipo: string, id = clinicaId) =>
    (
      await prisma.resolucionNumeracion.findFirstOrThrow({
        where: { clinicaId: id, tipoDocumento: tipo },
      })
    ).ultimoNumero;

  const limpiar = async () => {
    if (!prisma) return;
    for (const id of [clinicaId, otraClinica]) {
      await prisma.notaCredito.deleteMany({ where: { clinicaId: id } });
      await prisma.pago.deleteMany({ where: { clinicaId: id } });
      await prisma.sesionCaja.deleteMany({ where: { clinicaId: id } });
      await prisma.facturaLinea.deleteMany({ where: { clinicaId: id } });
      await prisma.factura.deleteMany({ where: { clinicaId: id } });
      await prisma.cargo.deleteMany({ where: { clinicaId: id } });
      await prisma.resolucionNumeracion.deleteMany({ where: { clinicaId: id } });
      await prisma.tarifaImpuesto.deleteMany({ where: { clinicaId: id } });
      await prisma.configuracionFiscal.deleteMany({ where: { clinicaId: id } });
    }
  };

  beforeAll(async () => {
    t = await prepararAppFacturas({
      pacientes,
      reloj: { ahora: relojFijo },
      databaseUrl: TEST_DATABASE_URL,
      efectos: [efecto],
    });
    await t.iniciar();
    prisma = t.app.get(PrismaService);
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

  it('Anular: nota crédito NC-1 con la hora de PostgreSQL, factura ANULADA, líneas anuladas y cargos PENDIENTE', async () => {
    const { facturaId, cargoIds } = await facturar();
    const [{ antes }] = await prisma.$queryRaw<
      Array<{ antes: Date }>
    >`SELECT clock_timestamp() AS antes`;
    const { body } = await anular(facturaId).expect(201);
    const [{ despues }] = await prisma.$queryRaw<
      Array<{ despues: Date }>
    >`SELECT clock_timestamp() AS despues`;
    expect(body.numero).toBe('NC-1');
    const nota = await prisma.notaCredito.findFirstOrThrow({ where: { clinicaId, facturaId } });
    expect(nota).toMatchObject({
      numero: 'NC-1',
      consecutivo: 1n,
      motivo: 'ERROR_EN_COBRO',
      cargosLiberados: true,
      sedeId: SEDE_1,
      emitidaPor: USUARIO_1,
    });
    expect(nota.total.toFixed(2)).toBe('89400.00');
    expect(nota.emitidaEn.getTime()).toBeGreaterThanOrEqual(antes.getTime());
    expect(nota.emitidaEn.getTime()).toBeLessThanOrEqual(despues.getTime());
    expect(
      await prisma.factura.findUniqueOrThrow({ where: { clinicaId, id: facturaId } }),
    ).toMatchObject({
      estado: 'ANULADA',
      version: 2,
    });
    expect(
      await prisma.facturaLinea.count({ where: { clinicaId, facturaId, anulada: false } }),
    ).toBe(0);
    for (const id of cargoIds) {
      expect(await prisma.cargo.findUniqueOrThrow({ where: { clinicaId, id } })).toMatchObject({
        estado: 'PENDIENTE',
        facturaId: null,
      });
    }
    expect(await numero('NOTA_CREDITO')).toBe(1n);
    // Los cargos liberados se vuelven a facturar: el índice único de líneas vigentes lo permite.
    await emitir(cargoIds).expect(201);
    const detalle = (
      await http()
        .get('/api/facturas/' + facturaId)
        .set(cabecera('CAJERO'))
        .expect(200)
    ).body;
    expect(detalle).toMatchObject({ estado: 'ANULADA', notaCredito: { numero: 'NC-1' } });
  });

  it('NFR-001: si falla el efecto al refacturar no queda nota, ni factura anulada, ni factura nueva, ni cargos liberados, ni consecutivos', async () => {
    const { facturaId, cargoIds } = await facturar();
    efectoFallido.activo = true;
    const respuesta = await anular(facturaId, { refacturar: { adquiriente: nit } });
    // Ningún endpoint responde 5xx: el fallo inesperado sale como 422 ERROR_INESPERADO.
    expect(respuesta.status).toBe(422);
    expect(await prisma.notaCredito.count({ where: { clinicaId } })).toBe(0);
    expect(
      await prisma.factura.findUniqueOrThrow({ where: { clinicaId, id: facturaId } }),
    ).toMatchObject({ estado: 'EMITIDA', version: 1 });
    expect(await prisma.factura.count({ where: { clinicaId } })).toBe(1);
    expect(await prisma.facturaLinea.count({ where: { clinicaId, anulada: false } })).toBe(2);
    expect(await prisma.cargo.count({ where: { clinicaId, estado: 'FACTURADO', facturaId } })).toBe(
      cargoIds.length,
    );
    expect(await numero('NOTA_CREDITO')).toBe(0n);
    expect(await numero('FACTURA')).toBe(1n);
  });

  it('SC-001: dos anulaciones simultáneas de la misma factura dejan una nota y un 409', async () => {
    const { facturaId } = await facturar();
    const respuestas = await Promise.all(Array.from({ length: 4 }, () => anular(facturaId)));
    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect(respuestas.filter((r) => r.status === 409).map((r) => r.body.codigoError)).toEqual(
      Array(3).fill('FACTURA_ANULADA'),
    );
    expect(await prisma.notaCredito.count({ where: { clinicaId } })).toBe(1);
    expect(await numero('NOTA_CREDITO')).toBe(1n);
  });

  it('Pago contra anulación: gana uno; con pago vigente la anulación se rechaza y sin pago la factura queda anulada', async () => {
    for (let ronda = 0; ronda < 6; ronda++) {
      const { facturaId } = await facturar();
      if (ronda === 0) await abrirCaja();
      const [pago, anulacion] = await Promise.all([pagar(facturaId), anular(facturaId)]);
      expect([201, 409]).toContain(pago.status);
      expect([201, 409]).toContain(anulacion.status);
      const factura = await prisma.factura.findUniqueOrThrow({
        where: { clinicaId, id: facturaId },
      });
      const pagos = await prisma.pago.count({ where: { clinicaId, facturaId } });
      // Nunca una factura anulada con un pago vigente, ni un pago vigente sin que la anulación se rechace.
      expect(factura.estado === 'ANULADA' && pagos > 0).toBe(false);
      expect(anulacion.status === 201).toBe(factura.estado === 'ANULADA');
      if (anulacion.status === 409 && factura.estado === 'EMITIDA') {
        expect(anulacion.body.codigoError).toMatch(/FACTURA_CON_PAGOS|VERSION_EN_CONFLICTO/);
      }
    }
  }, 60_000);

  it('Devolución tras anular: el mismo pago ya devuelto da PAGO_YA_DEVUELTO y no se paga una factura anulada', async () => {
    const { facturaId } = await facturar();
    await abrirCaja();
    const { body: pago } = await pagar(facturaId).expect(201);
    expect((await anular(facturaId, { version: 2 }).expect(409)).body.codigoError).toBe(
      'FACTURA_CON_PAGOS',
    );
    await http()
      .post('/api/pagos/' + pago.pagoId + '/devolucion')
      .set(cabecera('CAJERO'))
      .send({ motivo: 'Cobro equivocado' })
      .expect(201);
    const { version } = (
      await http()
        .get('/api/facturas/' + facturaId)
        .set(cabecera('CAJERO'))
        .expect(200)
    ).body;
    await anular(facturaId, { version }).expect(201);
    expect(
      (
        await http()
          .post('/api/pagos/' + pago.pagoId + '/devolucion')
          .set(cabecera('CAJERO'))
          .send({ motivo: 'Devolución repetida' })
          .expect(409)
      ).body.codigoError,
    ).toBe('PAGO_YA_DEVUELTO');
    expect((await pagar(facturaId).expect(409)).body.codigoError).toBe('FACTURA_ANULADA');
  });

  it('SC-002: refacturar deja cada cargo en una sola factura vigente y enlaza la nota con la nueva', async () => {
    const { facturaId, cargoIds } = await facturar();
    const { body } = await anular(facturaId, { refacturar: { adquiriente: nit } }).expect(201);
    expect(body.facturaReemplazo.numero).toBe('FE-2');
    const vigentes = await prisma.facturaLinea.findMany({
      where: { clinicaId, anulada: false },
    });
    expect(vigentes.map((l) => l.cargoId).sort()).toEqual([...cargoIds].sort());
    expect(new Set(vigentes.map((l) => l.facturaId))).toEqual(
      new Set([body.facturaReemplazo.facturaId]),
    );
    expect(
      await prisma.notaCredito.findFirstOrThrow({ where: { clinicaId, facturaId } }),
    ).toMatchObject({ facturaReemplazoId: body.facturaReemplazo.facturaId });
    for (const id of cargoIds) {
      expect(await prisma.cargo.findUniqueOrThrow({ where: { clinicaId, id } })).toMatchObject({
        estado: 'FACTURADO',
        facturaId: body.facturaReemplazo.facturaId,
      });
    }
    expect(await numero('FACTURA')).toBe(2n);
    expect(await numero('NOTA_CREDITO')).toBe(1n);
  });

  it('Refacturar contra facturar a la vez, también de los mismos cargos: sin interbloqueo (40P01) ni 5xx y consecutivos sin huecos', async () => {
    for (let ronda = 0; ronda < 6; ronda++) {
      const { facturaId, cargoIds } = await facturar();
      const otro = await cargo(clinicaId);
      const respuestas = await Promise.all([
        anular(facturaId, { refacturar: { adquiriente: nit } }),
        emitir(cargoIds),
        emitir([otro.id]),
        anular(facturaId, { refacturar: { adquiriente: nit } }),
      ]);
      for (const r of respuestas) expect(r.status).toBeLessThan(500);
      // Una de las dos anulaciones gana y la otra recibe FACTURA_ANULADA. Facturar de nuevo los
      // mismos cargos nunca prospera: están facturados o los tomó la refacturación.
      expect([respuestas[0].status, respuestas[3].status].sort()).toEqual([201, 409]);
      expect(respuestas[1].status).toBe(409);
      expect(respuestas[2].status).toBe(201);
      // Cada cargo queda en una sola factura vigente.
      const vigentes = await prisma.facturaLinea.findMany({ where: { clinicaId, anulada: false } });
      expect(new Set(vigentes.map((l) => l.cargoId)).size).toBe(vigentes.length);
    }
    const numeros = (await prisma.factura.findMany({ where: { clinicaId } })).map(
      (f) => f.consecutivo,
    );
    expect(numeros.sort((a, b) => Number(a - b))).toEqual(
      Array.from({ length: numeros.length }, (_, i) => BigInt(i + 1)),
    );
    expect(await numero('NOTA_CREDITO')).toBe(6n);
  }, 90_000);

  it('Aislamiento: otra clínica no puede anular una factura ajena', async () => {
    const { facturaId } = await facturar();
    expect((await anular(facturaId, {}, otraClinica).expect(404)).body.codigoError).toBe(
      'FACTURA_NO_ENCONTRADA',
    );
    expect(await prisma.notaCredito.count({ where: { clinicaId: otraClinica } })).toBe(0);
    expect(await numero('NOTA_CREDITO', otraClinica)).toBe(0n);
    expect(
      await prisma.factura.findUniqueOrThrow({ where: { clinicaId, id: facturaId } }),
    ).toMatchObject({
      estado: 'EMITIDA',
    });
  });

  it('las restricciones de la tabla impiden una segunda nota por factura y un CUDE sin estado', async () => {
    const { facturaId } = await facturar();
    await anular(facturaId).expect(201);
    const nota = await prisma.notaCredito.findFirstOrThrow({ where: { clinicaId, facturaId } });
    await expect(
      prisma.notaCredito.create({
        data: { ...nota, id: undefined, numero: 'NC-9', consecutivo: 9n },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      prisma.notaCredito.update({ where: { id: nota.id }, data: { cude: 'abc' } }),
    ).rejects.toBeDefined();
  });
});
