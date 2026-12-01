// Feature M1-007
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// caso de uso «Consultar catálogo de servicios» con el acceso a datos Prisma real de servicios
// (M1-002). Comprueba lo que los dobles en memoria no pueden: el filtro real por clínica con el
// verificador de aislamiento (T006), que un servicio archivado (con `activo` y `archivado_en` de
// la base) no aparece, los filtros `agendable`, `categoria` y `q` sobre `ILIKE`, los importes
// `numeric(12,2)` como texto exacto y el p95 < 150 ms (NFR-001, T015). Se omite sin
// TEST_DATABASE_URL.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ConsultarCatalogoDeServiciosService } from '../../../src/application/services/catalogos/consultar-catalogo-de-servicios.service';
import { ServicioNoEncontradoError } from '../../../src/domain/errors/servicio-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaServicioRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-servicio.repository';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const USUARIO = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';

describeConBaseDeDatos('PostgreSQL: consultar catálogo de servicios (M1-007)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let catalogo: ConsultarCatalogoDeServiciosService;

  const actorDe = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: USUARIO,
    clinicaId,
    nombre: 'Rita',
    roles: ['RECEPCIONISTA'],
    sedes: [],
    zonaHoraria: 'America/Bogota',
  });

  const sembrar = async (clinicaId: string, cambios: Record<string, unknown> = {}) => {
    const id = randomUUID();
    const codigo = `S-${id.slice(0, 8).toUpperCase()}`;
    const archivado = cambios.archivadoEn !== undefined && cambios.archivadoEn !== null;
    await admin.servicio.create({
      data: {
        id,
        clinicaId,
        codigo,
        nombre: `Servicio ${codigo}`,
        categoria: 'CONSULTA',
        duracionMin: 30,
        agendable: true,
        requiereConsentimiento: false,
        precioBase: '60000.00',
        preciosPorTamano: {},
        categoriaImpuesto: 'GENERAL',
        activo: !archivado,
        creadoPor: USUARIO,
        actualizadoPor: USUARIO,
        ...cambios,
      },
    });
    return id;
  };

  beforeAll(async () => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);
    catalogo = new ConsultarCatalogoDeServiciosService(new PrismaServicioRepository(app));
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  beforeEach(async () => {
    await admin.$executeRawUnsafe('TRUNCATE servicio_precio_historial, servicio CASCADE');
  });

  it('T006 · aislamiento: cada clínica ve solo su catálogo y un servicio ajeno es SERVICIO_NO_ENCONTRADO', async () => {
    const a = randomUUID();
    const b = randomUUID();
    const deA = await sembrar(a);
    const deB = await sembrar(b);
    expect((await catalogo.listar(actorDe(a), {})).items.map((s) => s.servicioId)).toEqual([deA]);
    expect((await catalogo.listar(actorDe(b), {})).items.map((s) => s.servicioId)).toEqual([deB]);
    await expect(catalogo.obtener(actorDe(a), deB)).rejects.toThrow(ServicioNoEncontradoError);
    expect((await catalogo.obtener(actorDe(b), deB)).servicioId).toBe(deB);
  });

  it('Agendables: de 10 servicios (6 agendables activos, 1 archivado agendable, 3 no agendables) devuelve los 6', async () => {
    const clinica = randomUUID();
    const agendables: string[] = [];
    for (let i = 0; i < 6; i += 1) agendables.push(await sembrar(clinica));
    for (let i = 0; i < 3; i += 1) await sembrar(clinica, { agendable: false });
    const archivado = await sembrar(clinica, { archivadoEn: new Date() });
    const r = await catalogo.listar(actorDe(clinica), { agendable: true });
    expect(r.items.map((s) => s.servicioId).sort()).toEqual([...agendables].sort());
    expect(r.items.map((s) => s.servicioId)).not.toContain(archivado);
  });

  it('Servicio archivado: por id es SERVICIO_NO_ENCONTRADO', async () => {
    const clinica = randomUUID();
    const archivado = await sembrar(clinica, { archivadoEn: new Date() });
    await expect(catalogo.obtener(actorDe(clinica), archivado)).rejects.toThrow(
      ServicioNoEncontradoError,
    );
  });

  it('filtra por categoría y por texto (código o nombre, sin distinguir mayúsculas) y ordena por nombre', async () => {
    const clinica = randomUUID();
    await sembrar(clinica, { codigo: 'VAC-RAB', nombre: 'Vacuna rabia', categoria: 'VACUNACION' });
    await sembrar(clinica, { codigo: 'CONS-GEN', nombre: 'Consulta general' });
    await sembrar(clinica, { codigo: 'CIR-ESTE', nombre: 'Esterilización', categoria: 'CIRUGIA' });
    const nombres = async (c: object) =>
      (await catalogo.listar(actorDe(clinica), c)).items.map((s) => s.nombre);
    expect(await nombres({})).toEqual(['Consulta general', 'Esterilización', 'Vacuna rabia']);
    expect(await nombres({ categoria: 'CIRUGIA' })).toEqual(['Esterilización']);
    expect(await nombres({ q: 'RABIA' })).toEqual(['Vacuna rabia']);
    expect(await nombres({ q: 'cons-g' })).toEqual(['Consulta general']);
  });

  it('los importes salen de numeric(12,2) como texto exacto, con precios por tamaño', async () => {
    const clinica = randomUUID();
    const id = await sembrar(clinica, {
      precioBase: '60000.10',
      preciosPorTamano: { GRANDE: '70000.20' },
    });
    expect(await catalogo.obtener(actorDe(clinica), id)).toMatchObject({
      precioBase: '60000.10',
      preciosPorTamano: { GRANDE: '70000.20' },
    });
  });

  it('NFR-001/T015: p95 < 150 ms con 500 servicios en la clínica y 5.000 en otras', async () => {
    const clinica = randomUUID();
    const generar = (c: string, n: number) =>
      admin.$executeRawUnsafe(
        `INSERT INTO servicio (id, clinica_id, codigo, nombre, categoria, duracion_min, agendable, requiere_consentimiento, precio_base, precios_por_tamano, categoria_impuesto, activo, creado_por, actualizado_por)
         SELECT gen_random_uuid(), '${c}', 'SRV-' || g, 'Servicio ' || g, 'CONSULTA', 30, (g % 3 <> 0), false, 60000, '{}'::jsonb, 'GENERAL', true, '${USUARIO}', '${USUARIO}'
         FROM generate_series(1, ${n}) g`,
      );
    await generar(clinica, 500);
    for (let i = 0; i < 10; i += 1) await generar(randomUUID(), 500);
    await admin.$executeRawUnsafe('ANALYZE servicio');
    const tiempos: number[] = [];
    for (let i = 0; i < 40; i += 1) {
      const t0 = performance.now();
      await catalogo.listar(actorDe(clinica), { agendable: true });
      tiempos.push(performance.now() - t0);
    }
    tiempos.sort((x, y) => x - y);
    expect(tiempos[Math.floor(tiempos.length * 0.95)]).toBeLessThan(150);
  });
});
