// Feature M3-013
// «Transmitir factura electrónica» contra PostgreSQL real y, con TEST_SMTP_URL, contra Mailpit.
// Se salta sin TEST_DATABASE_URL. No se ejecutó en el entorno del constructor de respaldo: la corre
// el orquestador con `_orquestacion/pruebas-reales.ps1`.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  TRANSMITIR_FACTURA_ELECTRONICA,
  type TransmitirFacturaElectronicaUseCase,
} from '../../../src/domain/ports/in/facturas/transmitir-factura-electronica.use-case';
import { Transmision } from '../../../src/domain/model/facturas/transmision';
import { FallaComunicacion } from '../../../src/domain/ports/out/facturas/proveedor-factura-electronica.port';
import {
  TRANSMISION_REPOSITORY,
  type TransmisionDocumentoRepositoryPort,
} from '../../../src/domain/ports/out/facturas/transmision-documento.repository.port';
import {
  TRANSACCION_PORT,
  type TransaccionPort,
} from '../../../src/domain/ports/out/transaccion.port';
import { SimuladorProveedorFe } from '../../../src/infrastructure/adapters/out/facturas/simulador-proveedor-fe';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { relojFijo } from '../../support/configuracion-fiscal';
import { prepararAppFacturas, TUTOR_ID } from '../../support/facturar-cuenta';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { pacientesSimulados, tutor } from '../../support/pacientes';
import { SEDE_1, USUARIO_1 } from '../../support/tokens';

const ahora = new Date('2027-01-01T04:30:00.000Z');
const smtpUrl = process.env.TEST_SMTP_URL;
const mailpitUrl = process.env.TEST_MAILPIT_URL ?? 'http://localhost:8025';
const pacientes = pacientesSimulados();
const simulador = new SimuladorProveedorFe();
const proveedor = { enviar: jest.fn(simulador.enviar.bind(simulador)) };
const correoFalso = { enviar: jest.fn() };

interface FilaTransmision {
  id: string;
  clinica_id: string;
  tipo_documento: string;
  documento_id: string;
  cufe: string;
  estado: string;
  intentos: number;
  respuesta: { mensajes: string[] } | null;
  aceptada_en: Date | null;
  espera_segundos: number;
}

describeConBaseDeDatos('Transmitir factura electrónica con PostgreSQL', () => {
  let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
  let prisma: PrismaService;
  let proceso: TransmitirFacturaElectronicaUseCase;
  let acceso: TransmisionDocumentoRepositoryPort;
  let transaccion: TransaccionPort;
  let clinicaId: string;
  let otraClinica: string;

  const http = () => request(t.app.getHttpServer());
  const cajero = (clinica = clinicaId) => ({
    Authorization: t.token(clinica, 'CAJERO', [SEDE_1], USUARIO_1),
    'X-Sede-Id': SEDE_1,
  });
  const admin = (clinica = clinicaId) => ({
    Authorization: t.token(clinica, 'ADMIN_CLINICA', [SEDE_1], USUARIO_1),
  });
  const emitir = (cargoIds: string[], clinica = clinicaId) =>
    http().post('/api/facturas').set(cajero(clinica)).send({ tutorId: TUTOR_ID, cargoIds });

  async function sembrarClinica(id: string, electronica = true, claveTecnica = true) {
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
        facturacionElectronicaActiva: electronica,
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
        claveTecnica: claveTecnica ? 'clave-tecnica-de-prueba' : null,
        ultimoNumero: 0n,
        activa: true,
        ...marca,
      },
    });
  }

  async function cargo(id: string) {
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
        categoriaServicio: 'CONSULTA',
        fechaServicio: new Date('2026-12-01T20:30:00Z'),
      },
    });
  }
  async function emitirUna(clinica = clinicaId): Promise<string> {
    const { id } = await cargo(clinica);
    const { body } = await emitir([id], clinica).expect(201);
    return body.facturaId;
  }

  // Todas las lecturas son por SQL: así se ve la fila tal como la deja PostgreSQL.
  const filas = (clinica = clinicaId) =>
    prisma.$queryRaw<FilaTransmision[]>`
      SELECT id, clinica_id, tipo_documento, documento_id, cufe, estado, intentos, respuesta,
        aceptada_en, extract(epoch FROM proximo_intento_en - now())::float AS espera_segundos
      FROM transmision_documento WHERE clinica_id = ${clinica}::uuid ORDER BY creada_en, id`;
  const deFactura = async (facturaId: string, clinica = clinicaId) =>
    (await filas(clinica)).find((f) => f.documento_id === facturaId)!;
  const estadoDianDe = async (facturaId: string, clinica = clinicaId) =>
    (await prisma.factura.findUniqueOrThrow({ where: { clinicaId: clinica, id: facturaId } }))
      .estadoDian;
  const ultimoNumero = async (id = clinicaId) =>
    (await prisma.resolucionNumeracion.findFirstOrThrow({ where: { clinicaId: id } })).ultimoNumero;

  async function correoDe(destino: string) {
    const url = new URL('/api/v1/search', mailpitUrl);
    url.searchParams.set('query', `to:${destino}`);
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    expect(respuesta.status).toBe(200);
    const { messages } = (await respuesta.json()) as { messages: Array<{ ID: string }> };
    expect(messages).toHaveLength(1);
    const detalle = await fetch(new URL(`/api/v1/message/${messages[0].ID}`, mailpitUrl), {
      signal: AbortSignal.timeout(5_000),
    });
    expect(detalle.status).toBe(200);
    return (await detalle.json()) as {
      Subject: string;
      Text: string;
      HTML: string;
      From: { Address: string };
      To: Array<{ Address: string }>;
    };
  }

  const limpiar = async () => {
    if (!prisma) return;
    for (const id of [clinicaId, otraClinica]) {
      await prisma.$executeRaw`DELETE FROM transmision_documento WHERE clinica_id = ${id}::uuid`;
      await prisma.facturaLinea.deleteMany({ where: { clinicaId: id } });
      await prisma.factura.deleteMany({ where: { clinicaId: id } });
      await prisma.cargo.deleteMany({ where: { clinicaId: id } });
      await prisma.resolucionNumeracion.deleteMany({ where: { clinicaId: id } });
      await prisma.tarifaImpuesto.deleteMany({ where: { clinicaId: id } });
      await prisma.configuracionFiscal.deleteMany({ where: { clinicaId: id } });
    }
  };

  beforeAll(async () => {
    if (smtpUrl) process.env.SMTP_URL = smtpUrl;
    t = await prepararAppFacturas({
      pacientes,
      reloj: { ahora: relojFijo },
      databaseUrl: TEST_DATABASE_URL,
      proveedor,
      correo: smtpUrl ? undefined : correoFalso,
    });
    await t.iniciar();
    prisma = t.app.get(PrismaService);
    proceso = t.app.get(TRANSMITIR_FACTURA_ELECTRONICA);
    acceso = t.app.get(TRANSMISION_REPOSITORY);
    transaccion = t.app.get(TRANSACCION_PORT);
  }, 90_000);
  afterAll(async () => {
    await limpiar();
    await t?.cerrar();
  }, 90_000);
  beforeEach(async () => {
    clinicaId = randomUUID();
    otraClinica = randomUUID();
    jest.clearAllMocks();
    proveedor.enviar.mockImplementation(simulador.enviar.bind(simulador));
    pacientes.obtenerTutor.mockResolvedValue(tutor);
    // Las filas de otras pruebas no deben tomarse en este lote (el proceso es global).
    await prisma.$executeRaw`UPDATE transmision_documento SET proximo_intento_en = now() + interval '1 day' WHERE estado = 'PENDIENTE'`;
    await sembrarClinica(clinicaId);
    await sembrarClinica(otraClinica);
  });
  afterEach(limpiar);

  it('Aceptada: la emisión deja la transmisión pendiente con el CUFE y el proceso la acepta y envía el correo', async () => {
    const destino = `ana-${randomUUID()}@example.test`;
    pacientes.obtenerTutor.mockResolvedValue({ ...tutor, email: destino });
    const facturaId = await emitirUna();

    const pendiente = await deFactura(facturaId);
    expect(pendiente).toMatchObject({
      tipo_documento: 'FACTURA',
      estado: 'PENDIENTE',
      intentos: 0,
      aceptada_en: null,
    });
    expect(pendiente.cufe).toMatch(/^[a-f0-9]{96}$/);
    const factura = await prisma.factura.findUniqueOrThrow({
      where: { clinicaId, id: facturaId },
    });
    expect(factura).toMatchObject({ cufe: pendiente.cufe, estadoDian: 'PENDIENTE' });
    expect(proveedor.enviar).not.toHaveBeenCalled();

    await proceso.procesar();

    const aceptada = await deFactura(facturaId);
    expect(aceptada.estado).toBe('ACEPTADA');
    expect(aceptada.aceptada_en).toBeInstanceOf(Date);
    expect(aceptada.respuesta).toEqual({ mensajes: ['Documento aceptado'] });
    expect(await estadoDianDe(facturaId)).toBe('ACEPTADA');
    expect(
      (await http().get(`/api/facturas/${facturaId}/transmision`).set(cajero()).expect(200)).body,
    ).toMatchObject({ estado: 'ACEPTADA', cufe: pendiente.cufe, intentos: 0 });
    if (smtpUrl) {
      const mensaje = await correoDe(destino);
      expect(mensaje.To.map(({ Address }) => Address)).toEqual([destino]);
      expect(mensaje.From.Address).toBe('facturacion@example.test');
      expect(mensaje.Subject).toBe('Factura FE-1');
      expect(mensaje.Text).toContain(pendiente.cufe);
      expect(mensaje.HTML).toContain(pendiente.cufe);
    } else {
      expect(correoFalso.enviar).toHaveBeenCalledWith(
        destino,
        expect.objectContaining({ cufe: pendiente.cufe }),
      );
    }
  });

  it('Inactiva: sin facturación electrónica no se crea transmisión y la factura queda sin estado DIAN', async () => {
    await prisma.configuracionFiscal.update({
      where: { clinicaId },
      data: { facturacionElectronicaActiva: false },
    });
    const facturaId = await emitirUna();
    expect(await filas()).toHaveLength(0);
    expect(await estadoDianDe(facturaId)).toBeNull();
    expect(
      (await http().get(`/api/facturas/${facturaId}/transmision`).set(cajero()).expect(200)).body,
    ).toEqual({
      estado: 'NO_APLICA',
      cufe: null,
      intentos: 0,
      proximoIntentoEn: null,
      mensajes: [],
    });
  });

  it('SC-001: todas las facturas emitidas con la facturación activa quedan con su transmisión', async () => {
    const ids = await Promise.all(Array.from({ length: 6 }, () => emitirUna()));
    const [{ sin }] = await prisma.$queryRaw<Array<{ sin: number }>>`
      SELECT count(*)::int AS sin FROM factura f
      WHERE f.clinica_id = ${clinicaId}::uuid AND NOT EXISTS (
        SELECT 1 FROM transmision_documento t WHERE t.clinica_id = f.clinica_id
          AND t.tipo_documento = 'FACTURA' AND t.documento_id = f.id AND t.cufe = f.cufe)`;
    expect(sin).toBe(0);
    expect(new Set((await filas()).map((f) => f.documento_id))).toEqual(new Set(ids));
  });

  it('Rechazada: guarda el mensaje del proveedor y no envía correo', async () => {
    pacientes.obtenerTutor.mockResolvedValue({ ...tutor, numeroDocumento: '123000' });
    const facturaId = await emitirUna();
    await proceso.procesar();
    expect(await deFactura(facturaId)).toMatchObject({
      estado: 'RECHAZADA',
      respuesta: { mensajes: ['Documento del adquiriente no válido'] },
      aceptada_en: null,
    });
    expect(await estadoDianDe(facturaId)).toBe('RECHAZADA');
    expect(correoFalso.enviar).not.toHaveBeenCalled();
  });

  it('Sin conexión: cada falla suma un reintento con la espera 1, 2, 4, 8 y 16 minutos y la sexta deja FALLIDA', async () => {
    proveedor.enviar.mockRejectedValue(new FallaComunicacion());
    const facturaId = await emitirUna();
    for (const [intentos, minutos] of [
      [1, 1],
      [2, 2],
      [3, 4],
      [4, 8],
      [5, 16],
    ]) {
      // Se adelanta el vencimiento de la espera: el reloj de PostgreSQL no se puede mover.
      await prisma.$executeRaw`UPDATE transmision_documento SET proximo_intento_en = now() WHERE clinica_id = ${clinicaId}::uuid`;
      await proceso.procesar();
      const fila = await deFactura(facturaId);
      expect(fila).toMatchObject({ estado: 'PENDIENTE', intentos });
      // La espera se mide contra now() de PostgreSQL, con la tolerancia de la corrida.
      expect(fila.espera_segundos).toBeGreaterThan(minutos * 60 - 15);
      expect(fila.espera_segundos).toBeLessThanOrEqual(minutos * 60);
    }
    await prisma.$executeRaw`UPDATE transmision_documento SET proximo_intento_en = now() WHERE clinica_id = ${clinicaId}::uuid`;
    await proceso.procesar();
    expect(await deFactura(facturaId)).toMatchObject({ estado: 'FALLIDA', intentos: 5 });
    expect(await estadoDianDe(facturaId)).toBe('FALLIDA');
    expect(proveedor.enviar).toHaveBeenCalledTimes(6);
    await prisma.$executeRaw`UPDATE transmision_documento SET proximo_intento_en = now() WHERE clinica_id = ${clinicaId}::uuid`;
    await proceso.procesar();
    expect(proveedor.enviar).toHaveBeenCalledTimes(6);
  });

  it('Reintento: una FALLIDA vuelve a PENDIENTE con los intentos en cero y se acepta; una ACEPTADA se rechaza', async () => {
    const facturaId = await emitirUna();
    await prisma.$executeRaw`UPDATE transmision_documento SET estado = 'FALLIDA', intentos = 5 WHERE clinica_id = ${clinicaId}::uuid`;
    await prisma.$executeRaw`UPDATE factura SET estado_dian = 'FALLIDA' WHERE clinica_id = ${clinicaId}::uuid`;
    const { id } = await deFactura(facturaId);
    await http().post(`/api/transmisiones/${id}/reintentar`).set(cajero()).expect(403);
    await http().post(`/api/transmisiones/${id}/reintentar`).set(admin()).expect(202);
    expect(await deFactura(facturaId)).toMatchObject({
      estado: 'PENDIENTE',
      intentos: 0,
      respuesta: null,
    });
    expect(await estadoDianDe(facturaId)).toBe('PENDIENTE');
    const segundo = await http().post(`/api/transmisiones/${id}/reintentar`).set(admin());
    expect(segundo.status).toBe(409);
    expect(segundo.body.codigoError).toBe('TRANSMISION_NO_PERMITIDA');

    await proceso.procesar();
    expect((await deFactura(facturaId)).estado).toBe('ACEPTADA');
    expect((await http().post(`/api/transmisiones/${id}/reintentar`).set(admin())).status).toBe(
      409,
    );
  });

  it('Panel: filtra por estado y por días locales, ordena y pagina', async () => {
    const primera = await emitirUna();
    const segunda = await emitirUna();
    await prisma.$executeRaw`UPDATE transmision_documento SET estado = 'RECHAZADA', creada_en = TIMESTAMPTZ '2027-01-01T04:30:00Z'
      WHERE clinica_id = ${clinicaId}::uuid AND documento_id = ${primera}::uuid`;
    await prisma.$executeRaw`UPDATE transmision_documento SET creada_en = TIMESTAMPTZ '2027-01-01T05:30:00Z'
      WHERE clinica_id = ${clinicaId}::uuid AND documento_id = ${segunda}::uuid`;
    const consultar = async (consulta: string) =>
      (await http().get(`/api/transmisiones?${consulta}`).set(admin()).expect(200)).body;
    expect((await consultar('')).items.map((i: { documentoId: string }) => i.documentoId)).toEqual([
      segunda,
      primera,
    ]);
    expect((await consultar('estado=RECHAZADA')).items).toMatchObject([{ documentoId: primera }]);
    // 04:30 UTC es el 31 de diciembre en Bogotá y 05:30 UTC ya es el 1 de enero.
    expect((await consultar('desde=2026-12-31&hasta=2026-12-31')).items).toMatchObject([
      { documentoId: primera },
    ]);
    expect((await consultar('desde=2027-01-01')).items).toMatchObject([{ documentoId: segunda }]);
    expect((await consultar('pagina=2&tamanoPagina=1')).items).toMatchObject([
      { documentoId: primera },
    ]);
    expect((await consultar('')).items[0]).toMatchObject({
      numero: expect.stringMatching(/^FE-/),
      tipoDocumento: 'FACTURA',
    });
  });

  it('Efecto fallido: sin clave técnica la emisión se revierte y el consecutivo no avanza', async () => {
    await prisma.resolucionNumeracion.updateMany({
      where: { clinicaId },
      data: { claveTecnica: null },
    });
    const c = await cargo(clinicaId);
    const respuesta = await emitir([c.id]);
    expect(respuesta.status).toBe(409);
    expect(respuesta.body.codigoError).toBe('CONFIGURACION_FISCAL_INCOMPLETA');
    expect(await prisma.factura.count({ where: { clinicaId } })).toBe(0);
    expect(await filas()).toHaveLength(0);
    expect((await prisma.cargo.findUniqueOrThrow({ where: { clinicaId, id: c.id } })).estado).toBe(
      'PENDIENTE',
    );
    expect(await ultimoNumero()).toBe(0n);
    await prisma.resolucionNumeracion.updateMany({
      where: { clinicaId },
      data: { claveTecnica: 'clave-tecnica-de-prueba' },
    });
    expect((await emitir([c.id]).expect(201)).body.numero).toBe('FE-1');
  });

  it('Restricciones: la base rechaza duplicados, estados e intentos inválidos y una aceptación sin fecha', async () => {
    const facturaId = await emitirUna();
    const { id } = await deFactura(facturaId);
    await expect(
      prisma.$executeRaw`INSERT INTO transmision_documento (clinica_id, tipo_documento, documento_id, cufe, contenido)
        VALUES (${clinicaId}::uuid, 'FACTURA', ${facturaId}::uuid, 'x', '{}'::jsonb)`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`UPDATE transmision_documento SET estado = 'OTRO' WHERE id = ${id}::uuid`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`UPDATE transmision_documento SET intentos = 6 WHERE id = ${id}::uuid`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`UPDATE transmision_documento SET estado = 'ACEPTADA' WHERE id = ${id}::uuid`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`UPDATE transmision_documento SET aceptada_en = now() WHERE id = ${id}::uuid`,
    ).rejects.toThrow();
    // El mismo documento sí puede tener transmisión en otra clínica o con otro tipo.
    await prisma.$executeRaw`INSERT INTO transmision_documento (clinica_id, tipo_documento, documento_id, cufe, contenido)
      VALUES (${clinicaId}::uuid, 'NOTA_CREDITO', ${facturaId}::uuid, 'x', '{}'::jsonb)`;
  });

  it('Aislamiento: otra clínica no ve ni reintenta las transmisiones ajenas, y el proceso refleja cada una en su clínica', async () => {
    const mia = await emitirUna();
    const ajena = await emitirUna(otraClinica);
    await prisma.$executeRaw`UPDATE transmision_documento SET estado = 'FALLIDA', intentos = 5 WHERE clinica_id = ${clinicaId}::uuid`;
    const { id } = await deFactura(mia);
    const otra = admin(otraClinica);
    expect((await http().get('/api/transmisiones').set(otra).expect(200)).body.total).toBe(1);
    expect(
      (await http().get('/api/transmisiones').set(otra).expect(200)).body.items[0].documentoId,
    ).toBe(ajena);
    await http().get(`/api/facturas/${mia}/transmision`).set(cajero(otraClinica)).expect(404);
    expect(
      (await http().post(`/api/transmisiones/${id}/reintentar`).set(otra).expect(409)).body
        .codigoError,
    ).toBe('TRANSMISION_NO_PERMITIDA');
    expect((await deFactura(mia)).estado).toBe('FALLIDA');

    await proceso.procesar();
    expect((await deFactura(ajena, otraClinica)).estado).toBe('ACEPTADA');
    expect(await estadoDianDe(ajena, otraClinica)).toBe('ACEPTADA');
    expect((await deFactura(mia)).estado).toBe('FALLIDA');
  });

  describe('guardar solo escribe si la fila sigue como la reclamó', () => {
    const aceptada = Transmision.respondida(0, { resultado: 'ACEPTADA', mensajes: ['Aceptada'] });
    const rechazada = Transmision.respondida(0, { resultado: 'RECHAZADA', mensajes: ['Tarde'] });
    const guardar = (fila: Parameters<typeof acceso.guardar>[0], r: Transmision) =>
      transaccion.ejecutar((tx) => acceso.guardar(fila, r, tx));
    // La fila completa tal como la deja PostgreSQL, para comparar antes y después.
    const instantanea = async (id: string) =>
      (
        await prisma.$queryRaw<Array<{ fila: unknown }>>`
          SELECT to_jsonb(t) AS fila FROM transmision_documento t WHERE t.id = ${id}::uuid`
      )[0].fila;
    async function reclamada(facturaId: string) {
      const fila = (await acceso.reclamar()).find((r) => r.documentoId === facturaId);
      expect(fila).toBeDefined();
      return fila!;
    }

    it('devuelve falso y no cambia la fila ni la factura si otro proceso ya guardó esa fila', async () => {
      const facturaId = await emitirUna();
      const fila = await reclamada(facturaId);
      expect(await guardar(fila, aceptada)).toBe(true);
      const antes = await instantanea(fila.transmisionId);
      expect(await guardar(fila, rechazada)).toBe(false);
      expect(await instantanea(fila.transmisionId)).toEqual(antes);
      expect(await estadoDianDe(facturaId)).toBe('ACEPTADA');
    });

    it('devuelve falso y no cambia la fila ni la factura si la fila se reintentó después del reclamo', async () => {
      const facturaId = await emitirUna();
      // La fila va en su último intento cuando un proceso la reclama.
      await prisma.$executeRaw`UPDATE transmision_documento SET intentos = 5 WHERE clinica_id = ${clinicaId}::uuid`;
      const fila = await reclamada(facturaId);
      expect(fila.intentos).toBe(5);
      // Quien reclamó se retrasa: otro proceso la dejó FALLIDA y el administrador la reintentó.
      expect(await guardar(fila, Transmision.sinConexion(5, 'Otro proceso'))).toBe(true);
      expect(
        await transaccion.ejecutar((tx) => acceso.reintentar(clinicaId, fila.transmisionId, tx)),
      ).toBe(true);
      const antes = await instantanea(fila.transmisionId);
      expect(await guardar(fila, Transmision.sinConexion(5, 'Tarde'))).toBe(false);
      expect(await instantanea(fila.transmisionId)).toEqual(antes);
      expect(antes).toMatchObject({ estado: 'PENDIENTE', intentos: 0 });
      expect(await estadoDianDe(facturaId)).toBe('PENDIENTE');
    });

    it('devuelve falso y no cambia la fila ni la factura si los intentos son otros aunque siga PENDIENTE', async () => {
      const facturaId = await emitirUna();
      const fila = await reclamada(facturaId);
      await prisma.$executeRaw`UPDATE transmision_documento SET intentos = 2 WHERE id = ${fila.transmisionId}::uuid`;
      const antes = await instantanea(fila.transmisionId);
      expect(await guardar(fila, aceptada)).toBe(false);
      expect(await instantanea(fila.transmisionId)).toEqual(antes);
      expect(await estadoDianDe(facturaId)).toBe('PENDIENTE');
    });
  });

  describe('NFR-002 y SC-002: varias instancias no envían dos veces', () => {
    // Las 100 filas son NOTA_CREDITO sintéticas: no apuntan a una factura, así que el proceso no
    // necesita crear 100 facturas para ejercitar el reclamo y el envío.
    async function sembrarPendientes(cantidad: number) {
      await prisma.$executeRaw`INSERT INTO transmision_documento (clinica_id, tipo_documento, documento_id, cufe, contenido, proximo_intento_en)
        SELECT ${clinicaId}::uuid, 'NOTA_CREDITO', gen_random_uuid(), 'cude-' || g,
          jsonb_build_object('numero', 'NC-' || g, 'cufe', 'cude-' || g,
            'adquiriente', jsonb_build_object('numeroDocumento', '555', 'email', NULL::text)),
          now() - (g * interval '1 second')
        FROM generate_series(1, ${cantidad}::int) g`;
    }

    it('dos reclamos simultáneos reciben lotes de 50 distintos', async () => {
      await sembrarPendientes(100);
      for (let ronda = 0; ronda < 2; ronda++) {
        const [a, b] = await Promise.all([acceso.reclamar(), acceso.reclamar()]);
        expect(a).toHaveLength(50);
        expect(b).toHaveLength(50);
        const ids = [...a, ...b].map((r) => r.transmisionId);
        expect(new Set(ids).size).toBe(100);
        // Se devuelven al proceso para la ronda siguiente.
        await prisma.$executeRaw`UPDATE transmision_documento SET proximo_intento_en = now() - interval '1 minute' WHERE clinica_id = ${clinicaId}::uuid`;
      }
    });

    it('dos procesos simultáneos envían cada transmisión una sola vez', async () => {
      await sembrarPendientes(100);
      const enviados: string[] = [];
      proveedor.enviar.mockImplementation(async (contenido) => {
        enviados.push(contenido.cufe);
        // El envío tarda: el segundo proceso reclama mientras el primero aún espera.
        await new Promise((resolver) => setTimeout(resolver, 150));
        return { resultado: 'ACEPTADA' as const, mensajes: ['Documento aceptado'] };
      });
      await Promise.all([proceso.procesar(), proceso.procesar()]);
      expect(proveedor.enviar).toHaveBeenCalledTimes(100);
      expect(new Set(enviados).size).toBe(100);
      const aceptadas = (await filas()).filter((f) => f.estado === 'ACEPTADA');
      expect(aceptadas).toHaveLength(100);
      // Con todo aceptado, un tercer proceso no vuelve a enviar nada.
      await proceso.procesar();
      expect(proveedor.enviar).toHaveBeenCalledTimes(100);
    }, 30_000);

    it('Filas bloqueadas: reclamar devuelve las demás sin esperar a las que otra transacción tiene bloqueadas (SKIP LOCKED)', async () => {
      await sembrarPendientes(4);
      let temporizador: ReturnType<typeof setTimeout> | undefined;
      let pendiente: Promise<unknown> = Promise.resolve();
      const { bloqueadas, resultado } = await prisma.$transaction(
        async (bloqueo) => {
          const filasBloqueadas = await bloqueo.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM transmision_documento
            WHERE clinica_id = ${clinicaId}::uuid AND estado = 'PENDIENTE'
            ORDER BY id LIMIT 2 FOR UPDATE`;
          try {
            // Con la transacción abierta, el reclamo no debe esperar a esas dos filas.
            const reclamo = acceso.reclamar();
            pendiente = reclamo.catch(() => undefined);
            const limite = new Promise<'ESPERA'>((resolver) => {
              temporizador = setTimeout(() => resolver('ESPERA'), 2_000);
            });
            return {
              bloqueadas: filasBloqueadas.map(({ id }) => id),
              resultado: await Promise.race([reclamo, limite]),
            };
          } finally {
            clearTimeout(temporizador);
          }
        },
        { timeout: 20_000 },
      );
      // La transacción ya terminó: libera el reclamo que sin SKIP LOCKED seguiría esperando.
      await pendiente;
      expect(resultado).not.toBe('ESPERA');
      const reclamadas = (resultado as Array<{ transmisionId: string }>).map(
        (r) => r.transmisionId,
      );
      expect(bloqueadas).toHaveLength(2);
      expect(reclamadas).toHaveLength(2);
      for (const id of bloqueadas) expect(reclamadas).not.toContain(id);
    }, 30_000);

    it('si un proceso muere tras reclamar, la fila vuelve a intentarse al vencer el plazo de 5 minutos', async () => {
      await sembrarPendientes(1);
      expect(await acceso.reclamar()).toHaveLength(1);
      expect(await acceso.reclamar()).toHaveLength(0);
      const [{ minutos }] = await prisma.$queryRaw<Array<{ minutos: number }>>`
        SELECT round(extract(epoch FROM proximo_intento_en - now()) / 60)::int AS minutos
        FROM transmision_documento WHERE clinica_id = ${clinicaId}::uuid`;
      expect(minutos).toBe(5);
      await prisma.$executeRaw`UPDATE transmision_documento SET proximo_intento_en = now() - interval '1 second' WHERE clinica_id = ${clinicaId}::uuid`;
      expect(await acceso.reclamar()).toHaveLength(1);
    });
  });
});
