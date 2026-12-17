// Feature M1-009
// Rendimiento con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado) de
// NFR-002: guardar un borrador p95 < 300 ms y finalizar una atención p95 < 500 ms. El caso de uso se
// arma con su transacción de Prisma, su acceso a datos y su OUTBOX reales (la fábrica de sobres y el
// acceso a datos del outbox de la base), y con las extensiones de M1-010, M1-011 y M1-012 enchufadas como
// en el módulo: al finalizar se congela el precio, se crea la vacuna aplicada y se escriben en el
// outbox `VACUNA_APLICADA` y `ATENCION_FINALIZADA`.
// Se omite sin TEST_DATABASE_URL.
// Mide con 1 calentamiento y 30 repeticiones.
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ConsentimientosEnDetalleDeAtencion } from '../../../src/application/services/clinica/consentimientos-en-detalle-de-atencion';
import { ReglaConsentimientoRequerido } from '../../../src/application/services/clinica/consentimiento-requerido-al-finalizar';
import { CrearVacunasAplicadasAlFinalizar } from '../../../src/application/services/clinica/crear-vacunas-aplicadas-al-finalizar';
import { DosisDelEsquema } from '../../../src/application/services/clinica/dosis-del-esquema';
import {
  EmitirRecetaAlFinalizar,
  ReglaRecetaConAlMenosUnItem,
} from '../../../src/application/services/clinica/emitir-receta-al-finalizar';
import { FinalizarAtencionService } from '../../../src/application/services/clinica/finalizar-atencion.service';
import { RecetaEnDetalleDeAtencion } from '../../../src/application/services/clinica/receta-en-detalle-de-atencion';
import { RegistrarAtencionClinicaService } from '../../../src/application/services/clinica/registrar-atencion-clinica.service';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { ExtensionesFinalizacionAtencionRegistro } from '../../../src/infrastructure/adapters/out/clinica/extensiones-finalizacion-atencion.registro';
import { RegistroDeExtensionesDeConsentimiento } from '../../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-consentimiento';
import { RegistroDeExtensionesDeReceta } from '../../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-receta';
import { RegistroDeExtensionesDeServiciosEInsumos } from '../../../src/infrastructure/adapters/out/clinica/registro-de-extensiones-de-servicios-e-insumos';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { AtencionEventosOutbox } from '../../../src/infrastructure/adapters/out/messaging/atencion-eventos.outbox';
import { FabricaSobres } from '../../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { OutboxRepository } from '../../../src/infrastructure/adapters/out/messaging/outbox.repository';
import { RecetaEventosOutbox } from '../../../src/infrastructure/adapters/out/messaging/receta-eventos.outbox';
import { VacunaAplicadaEventosOutbox } from '../../../src/infrastructure/adapters/out/messaging/vacuna-aplicada-eventos.outbox';
import { PrismaEspecieRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-especie.repository';
import { PrismaEsquemaDosisRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-esquema-dosis.repository';
import { PrismaEsquemaVacunacionRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-esquema-vacunacion.repository';
import { PrismaServicioRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-servicio.repository';
import { PrismaAtencionInsumoRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-atencion-insumo.repository';
import { PrismaAtencionServicioRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-atencion-servicio.repository';
import { PrismaAtencionRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-atencion.repository';
import { PrismaConsentimientoRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-consentimiento.repository';
import { PrismaRecetaItemRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-receta-item.repository';
import { PrismaRecetaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-receta.repository';
import { PrismaVacunaAplicadaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-vacuna-aplicada.repository';
import { ConsecutivoService } from '../../../src/infrastructure/adapters/out/persistence/consecutivo.service';
import { PrismaMascotaRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-mascota.repository';
import { PrismaTutorRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-tutor.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { GeneradorIdCrypto } from '../../../src/infrastructure/adapters/out/sistema/generador-id-crypto';
import { MODULO } from '../../../src/infrastructure/config/modulo.config';
import { RelojFijo } from '../../support/atenciones-memoria';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { p95 } from '../../support/p95';
import {
  sembrarAtencion,
  sembrarClinica,
  sembrarInsumo,
  VETERINARIO,
  type ClinicaSembrada,
} from '../../support/sembrar-clinica';

const REPETICIONES = 30;

describeConBaseDeDatos('PostgreSQL: rendimiento de la atención clínica (M1-009 NFR-002)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let contexto: ContextoPeticionService;
  let servicio: RegistrarAtencionClinicaService;

  const actorDe = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: VETERINARIO,
    clinicaId,
    nombre: 'Dra. Laura Gómez',
    roles: ['VETERINARIO'],
    sedes: [],
    zonaHoraria: 'America/Bogota',
  });
  /** Corre `trabajo` con el contexto de la petición que la fábrica de sobres necesita para el outbox. */
  const enContexto = <T>(clinicaId: string, trabajo: () => Promise<T>): Promise<T> =>
    contexto.iniciar(
      {
        clinicaId,
        usuarioId: VETERINARIO,
        roles: ['VETERINARIO'],
        sedes: [],
        zonaHoraria: 'America/Bogota',
        correlacionId: randomUUID(),
      },
      trabajo,
    );

  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    contexto = new ContextoPeticionService();

    const fabrica = new FabricaSobres(contexto, MODULO);
    const outbox = new OutboxRepository(MODULO);
    const generador = new GeneradorIdCrypto();
    const atenciones = new PrismaAtencionRepository(app);
    const lineasDeServicio = new PrismaAtencionServicioRepository(app);
    const lineasDeInsumo = new PrismaAtencionInsumoRepository(app);
    const mascotas = new PrismaMascotaRepository(app);
    const registro = new ExtensionesFinalizacionAtencionRegistro();

    // Las extensiones, enchufadas igual que en `ClinicaModule` (M1-010, M1-011 y M1-012).
    const dosis = new DosisDelEsquema(
      new PrismaEsquemaVacunacionRepository(app),
      new PrismaEsquemaDosisRepository(app),
    );
    new RegistroDeExtensionesDeServiciosEInsumos(
      registro,
      new CrearVacunasAplicadasAlFinalizar(
        new PrismaVacunaAplicadaRepository(app),
        new VacunaAplicadaEventosOutbox(fabrica, outbox),
        dosis,
        generador,
      ),
    ).registrar();
    const recetas = new PrismaRecetaRepository(app);
    const items = new PrismaRecetaItemRepository(app);
    new RegistroDeExtensionesDeReceta(
      registro,
      new ReglaRecetaConAlMenosUnItem(recetas, items),
      new EmitirRecetaAlFinalizar(
        recetas,
        items,
        new ConsecutivoService(),
        new RecetaEventosOutbox(fabrica, outbox),
      ),
      new RecetaEnDetalleDeAtencion(recetas, items),
    ).registrar();
    const consentimientos = new PrismaConsentimientoRepository(app);
    new RegistroDeExtensionesDeConsentimiento(
      registro,
      new ReglaConsentimientoRequerido(consentimientos),
      new ConsentimientosEnDetalleDeAtencion(consentimientos),
    ).registrar();

    const finalizador = new FinalizarAtencionService(
      atenciones,
      lineasDeServicio,
      lineasDeInsumo,
      new PrismaServicioRepository(app),
      mascotas,
      new PrismaTutorRepository(app),
      new PrismaEspecieRepository(app),
      new AtencionEventosOutbox(fabrica, outbox),
      registro,
    );
    servicio = new RegistrarAtencionClinicaService(
      new TransaccionPrisma(app),
      atenciones,
      lineasDeServicio,
      lineasDeInsumo,
      mascotas,
      generador,
      finalizador,
      new RelojFijo(new Date('2026-12-02T04:40:00Z')),
      'http://localhost:5172',
      registro,
    );
  }, 30_000);

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  }, 30_000);

  /** El servicio del catálogo y el esquema con la dosis RABIA de la especie de la clínica. */
  async function sembrarCatalogo(c: ClinicaSembrada): Promise<string> {
    const servicioId = randomUUID();
    await admin.servicio.create({
      data: {
        id: servicioId,
        clinicaId: c.clinicaId,
        codigo: 'CON-001',
        nombre: 'Consulta general',
        categoria: 'CONSULTA',
        duracionMin: 30,
        agendable: true,
        requiereConsentimiento: false,
        precioBase: '60000.00',
        categoriaImpuesto: 'EXENTO',
        creadoPor: VETERINARIO,
        actualizadoPor: VETERINARIO,
      },
    });
    const esquemaId = randomUUID();
    await admin.esquemaVacunacion.create({
      data: {
        id: esquemaId,
        clinicaId: c.clinicaId,
        especieId: c.especieId,
        nombre: 'Esquema canino',
        actualizadoPor: VETERINARIO,
      },
    });
    await admin.esquemaDosis.create({
      data: {
        id: randomUUID(),
        clinicaId: c.clinicaId,
        esquemaId,
        codigo: 'RABIA',
        nombre: 'Rabia anual',
        orden: 1,
        edadMinimaSemanas: 12,
        intervaloDias: 365,
      },
    });
    return servicioId;
  }

  it('guardar un borrador tarda p95 < 300 ms (30 guardados seguidos de un mismo borrador, con su versión)', async () => {
    const c = await sembrarClinica(admin);
    const atencionId = await sembrarAtencion(admin, c);
    const actor = actorDe(c.clinicaId);
    const guardar = (version: number, i: number) =>
      servicio.guardarBorrador(actor, atencionId, {
        version,
        motivo: `Vómito desde hace ${i} días`,
        anamnesis: 'Come poco y está decaído',
        examenFisico: { pesoKg: '12.4', temperaturaC: '38.5', frecuenciaCardiaca: 110 },
      });

    // Calentamiento (abre la conexión y prepara las sentencias).
    let version = (await guardar(1, 0)).version;
    const tiempos: number[] = [];
    for (let i = 1; i <= REPETICIONES; i++) {
      const desde = performance.now();
      const respuesta = await guardar(version, i);
      tiempos.push(performance.now() - desde);
      expect(respuesta).toMatchObject({ estado: 'BORRADOR', version: version + 1 });
      version = respuesta.version;
    }
    const medido = p95(tiempos);
    // eslint-disable-next-line no-console
    console.info(`M1-009 T043 guardar borrador: p95 = ${medido.toFixed(1)} ms (límite 300 ms)`);
    expect(medido).toBeLessThan(300);
    expect((await admin.atencion.findUniqueOrThrow({ where: { id: atencionId } })).version).toBe(
      version,
    );
  }, 60_000);

  it('finalizar una atención tarda p95 < 500 ms (30 atenciones con un servicio y una vacuna, con la transacción y el outbox reales)', async () => {
    const c = await sembrarClinica(admin);
    const servicioId = await sembrarCatalogo(c);
    const actor = actorDe(c.clinicaId);
    const atencionesIds: string[] = [];
    for (let i = 0; i <= REPETICIONES; i++) {
      const atencionId = await sembrarAtencion(admin, c);
      await admin.atencionServicio.create({
        data: {
          id: randomUUID(),
          clinicaId: c.clinicaId,
          atencionId,
          servicioId,
          codigo: 'CON-001',
          nombre: 'Consulta general',
          categoriaServicio: 'CONSULTA',
          cantidad: 1,
          categoriaImpuesto: 'EXENTO',
          requiereConsentimiento: false,
        },
      });
      await sembrarInsumo(admin, c, atencionId, { proximaDosisFecha: new Date('2027-12-02') });
      atencionesIds.push(atencionId);
    }

    // Calentamiento con la primera atención; se miden las otras 30.
    await enContexto(c.clinicaId, () => servicio.finalizar(actor, atencionesIds[0], 1));
    const tiempos: number[] = [];
    for (const atencionId of atencionesIds.slice(1)) {
      const desde = performance.now();
      const respuesta = await enContexto(c.clinicaId, () =>
        servicio.finalizar(actor, atencionId, 1),
      );
      tiempos.push(performance.now() - desde);
      expect(respuesta.estado).toBe('FINALIZADA');
    }
    const medido = p95(tiempos);
    // eslint-disable-next-line no-console
    console.info(`M1-009 T043 finalizar atención: p95 = ${medido.toFixed(1)} ms (límite 500 ms)`);
    expect(medido).toBeLessThan(500);

    // Lo que se midió es el trabajo completo: finalizadas, precio congelado, vacunas y avisos en el outbox.
    expect(
      await admin.atencion.count({ where: { clinicaId: c.clinicaId, estado: 'FINALIZADA' } }),
    ).toBe(REPETICIONES + 1);
    expect(
      await admin.atencionServicio.count({
        where: { clinicaId: c.clinicaId, precioBase: { not: null } },
      }),
    ).toBe(REPETICIONES + 1);
    expect(await admin.vacunaAplicada.count({ where: { clinicaId: c.clinicaId } })).toBe(
      REPETICIONES + 1,
    );
    const avisos = await admin.$queryRaw<Array<{ tipo_evento: string; cuantos: bigint }>>`
      SELECT tipo_evento, count(*) AS cuantos FROM outbox_evento
      WHERE sobre->>'clinicaId' = ${c.clinicaId}
      GROUP BY tipo_evento ORDER BY tipo_evento`;
    expect(avisos.map((a) => [a.tipo_evento, Number(a.cuantos)])).toEqual([
      ['ATENCION_FINALIZADA', REPETICIONES + 1],
      ['VACUNA_APLICADA', REPETICIONES + 1],
    ]);
  }, 120_000);
});
