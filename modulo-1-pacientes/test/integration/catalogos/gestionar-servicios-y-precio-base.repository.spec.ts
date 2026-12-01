// Feature M1-002
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// caso de uso de servicios con su acceso a datos Prisma. Comprueba lo que los dobles en memoria no
// pueden: el índice único PARCIAL (clinica_id, codigo) WHERE archivado_en IS NULL (T004/T029), los
// CHECK, los importes numeric(12,2) sin coma flotante, el control de versión, la atomicidad del
// cambio de precio con su historial (rollback real) y el aislamiento entre clínicas. Se omite sin
// TEST_DATABASE_URL.
//
// `admin` siembra y comprueba sin restricciones; `app` es el cliente de los adaptadores y lleva el
// verificador de aislamiento por `clinicaId`: si el acceso a datos consulta sin filtrar por clínica,
// la prueba falla.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { GestionarServiciosYPrecioBaseService } from '../../../src/application/services/catalogos/gestionar-servicios-y-precio-base.service';
import { CodigoServicioDuplicadoError } from '../../../src/domain/errors/codigo-servicio-duplicado.error';
import { VersionEnConflictoError } from '../../../src/domain/errors/error-dominio';
import { ServicioNoEncontradoError } from '../../../src/domain/errors/servicio-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import type { ServicioPrecioHistorialRepositoryPort } from '../../../src/domain/ports/out/catalogos/servicio-precio-historial.repository.port';
import { PrismaServicioPrecioHistorialRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-servicio-precio-historial.repository';
import { PrismaServicioRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-servicio.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { GeneradorIdCrypto } from '../../../src/infrastructure/adapters/out/sistema/generador-id-crypto';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const ADMIN_ID = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';

describeConBaseDeDatos('PostgreSQL: servicios y precio base (M1-002)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: GestionarServiciosYPrecioBaseService;
  let historialFalla: { activo: boolean };

  const actorDe = (
    clinicaId: string,
    usuarioId = ADMIN_ID,
    nombre = 'Ana',
  ): UsuarioAutenticado => ({
    usuarioId,
    clinicaId,
    nombre,
    roles: ['ADMIN_CLINICA'],
    sedes: [],
    zonaHoraria: 'America/Bogota',
  });
  const comando = (cambios: Record<string, unknown> = {}) => ({
    codigo: 'CONS-GEN',
    nombre: 'Consulta general',
    categoria: 'CONSULTA',
    duracionMin: 30,
    agendable: true,
    precioBase: '60000',
    categoriaImpuesto: 'GENERAL',
    ...cambios,
  });
  const edicion = (version: number, cambios: Record<string, unknown> = {}) => {
    const { codigo: _codigo, ...resto } = comando();
    return { ...resto, version, ...cambios };
  };

  beforeAll(async () => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);

    historialFalla = { activo: false };
    const real = new PrismaServicioPrecioHistorialRepository(app);
    const historial: ServicioPrecioHistorialRepositoryPort = {
      listar: (c, s, tx) => real.listar(c, s, tx),
      agregar: async (e, tx) => {
        await real.agregar(e, tx);
        if (historialFalla.activo) throw new Error('la base se cayó al escribir el historial');
      },
    };
    servicio = new GestionarServiciosYPrecioBaseService(
      new TransaccionPrisma(app),
      new PrismaServicioRepository(app),
      historial,
      new GeneradorIdCrypto(),
    );
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  beforeEach(async () => {
    await admin.$executeRawUnsafe('TRUNCATE servicio_precio_historial, servicio CASCADE');
    historialFalla.activo = false;
  });

  it('Crear servicio: se guarda con el importe exacto y aparece en el catálogo con la hora de la base', async () => {
    const clinicaId = randomUUID();
    const creado = await servicio.crear(
      actorDe(clinicaId),
      comando({ preciosPorTamano: { GRANDE: '70000.5' } }),
    );
    expect(creado).toMatchObject({
      precioBase: '60000.00',
      preciosPorTamano: { GRANDE: '70000.50' },
      version: 1,
    });
    const fila = await admin.servicio.findUniqueOrThrow({ where: { id: creado.servicioId } });
    expect(fila.precioBase.toFixed(2)).toBe('60000.00');
    expect(fila).toMatchObject({
      creadoPor: ADMIN_ID,
      actualizadoPor: ADMIN_ID,
      activo: true,
      archivadoEn: null,
    });
    expect((await servicio.listar(actorDe(clinicaId), {})).total).toBe(1);
  });

  it('Código repetido: el índice único parcial rechaza el segundo, también en una carrera entre dos altas', async () => {
    const clinicaId = randomUUID();
    await servicio.crear(actorDe(clinicaId), comando());
    await expect(servicio.crear(actorDe(clinicaId), comando({ nombre: 'Otra' }))).rejects.toThrow(
      CodigoServicioDuplicadoError,
    );
    const resultados = await Promise.allSettled(
      [1, 2, 3].map(() => servicio.crear(actorDe(clinicaId), comando({ codigo: 'CARRERA' }))),
    );
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      resultados.filter(
        (r) => r.status === 'rejected' && r.reason instanceof CodigoServicioDuplicadoError,
      ),
    ).toHaveLength(2);
    expect(await admin.servicio.count({ where: { clinicaId, codigo: 'CARRERA' } })).toBe(1);
  });

  it('el código se puede repetir entre clínicas y entre un archivado y uno nuevo, pero no entre dos activos', async () => {
    const [a, b] = [randomUUID(), randomUUID()];
    await servicio.crear(actorDe(a), comando());
    await servicio.crear(actorDe(b), comando());
    const viejo = await servicio.crear(actorDe(a), comando({ codigo: 'REUSO' }));
    await servicio.archivar(actorDe(a), viejo.servicioId, 1);
    const nuevo = await servicio.crear(actorDe(a), comando({ codigo: 'REUSO' }));
    expect(nuevo.servicioId).not.toBe(viejo.servicioId);
    await expect(servicio.crear(actorDe(a), comando({ codigo: 'REUSO' }))).rejects.toThrow(
      CodigoServicioDuplicadoError,
    );
    expect(await admin.servicio.count({ where: { clinicaId: a, codigo: 'REUSO' } })).toBe(2);
  });

  it('los CHECK de la base rechazan lo que el dominio ya rechaza (duración, precio, categoría, impuesto, código)', async () => {
    const clinicaId = randomUUID();
    const base = {
      id: randomUUID(),
      clinicaId,
      codigo: 'CHK',
      nombre: 'x',
      categoria: 'CONSULTA',
      duracionMin: 30,
      agendable: true,
      requiereConsentimiento: false,
      precioBase: '1.00',
      categoriaImpuesto: 'GENERAL',
      creadoPor: ADMIN_ID,
      actualizadoPor: ADMIN_ID,
    };
    const malos: Array<Record<string, unknown>> = [
      { duracionMin: 7 },
      { duracionMin: 485 },
      { precioBase: '-1.00' },
      { categoria: 'HOSPITALIZACION' },
      { categoriaImpuesto: 'ESPECIAL' },
      { codigo: 'minúscula' },
      { activo: true, archivadoEn: new Date() },
      { activo: false },
    ];
    for (const cambio of malos) {
      await expect(
        admin.servicio.create({ data: { ...base, id: randomUUID(), ...cambio } }),
      ).rejects.toThrow();
    }
    await expect(admin.servicio.create({ data: base })).resolves.toBeDefined();
  });

  it('Cambio de precio: el servicio y su historial se guardan juntos, con quién y cuándo (hora de la base)', async () => {
    const clinicaId = randomUUID();
    const creado = await servicio.crear(actorDe(clinicaId), comando());
    await servicio.editar(
      actorDe(clinicaId, 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0', 'Luis'),
      creado.servicioId,
      edicion(1, { precioBase: '65000', preciosPorTamano: { GRANDE: '70000' } }),
    );
    const { items } = await servicio.historialDePrecios(actorDe(clinicaId), creado.servicioId);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      precioAnterior: '60000.00',
      precioNuevo: '65000.00',
      preciosPorTamanoAnterior: {},
      preciosPorTamanoNuevo: { GRANDE: '70000.00' },
      cambiadoPorNombre: 'Luis',
    });
    expect(items[0].cambiadoEn).toMatch(/-05:00$/);
    const fila = await admin.servicio.findUniqueOrThrow({ where: { id: creado.servicioId } });
    expect(fila).toMatchObject({
      version: 2,
      actualizadoPor: 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0',
    });
  });

  it('un cambio que no toca el precio no deja historial', async () => {
    const clinicaId = randomUUID();
    const creado = await servicio.crear(actorDe(clinicaId), comando());
    await servicio.editar(
      actorDe(clinicaId),
      creado.servicioId,
      edicion(1, { nombre: 'Otro', precioBase: '60000.00' }),
    );
    expect(await admin.servicioPrecioHistorial.count({ where: { clinicaId } })).toBe(0);
  });

  it('NFR-001: si el historial falla, la transacción se revierte: el precio y la versión siguen como estaban', async () => {
    const clinicaId = randomUUID();
    const creado = await servicio.crear(actorDe(clinicaId), comando());
    historialFalla.activo = true;
    await expect(
      servicio.editar(actorDe(clinicaId), creado.servicioId, edicion(1, { precioBase: '65000' })),
    ).rejects.toThrow('la base se cayó');
    historialFalla.activo = false;
    const fila = await admin.servicio.findUniqueOrThrow({ where: { id: creado.servicioId } });
    expect(fila.precioBase.toFixed(2)).toBe('60000.00');
    expect(fila.version).toBe(1);
    expect(await admin.servicioPrecioHistorial.count({ where: { clinicaId } })).toBe(0);
  });

  it('control de versión: dos ediciones con la misma versión, solo una gana', async () => {
    const clinicaId = randomUUID();
    const creado = await servicio.crear(actorDe(clinicaId), comando());
    const resultados = await Promise.allSettled([
      servicio.editar(actorDe(clinicaId), creado.servicioId, edicion(1, { precioBase: '1' })),
      servicio.editar(actorDe(clinicaId), creado.servicioId, edicion(1, { precioBase: '2' })),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      resultados.filter(
        (r) => r.status === 'rejected' && r.reason instanceof VersionEnConflictoError,
      ),
    ).toHaveLength(1);
    expect(await admin.servicioPrecioHistorial.count({ where: { clinicaId } })).toBe(1);
  });

  it('Archivar: no borra, deja el historial y el servicio ya no se edita ni se archiva (una carrera tampoco lo revive)', async () => {
    const clinicaId = randomUUID();
    const creado = await servicio.crear(actorDe(clinicaId), comando());
    await servicio.editar(
      actorDe(clinicaId),
      creado.servicioId,
      edicion(1, { precioBase: '65000' }),
    );
    const archivado = await servicio.archivar(actorDe(clinicaId), creado.servicioId, 2);
    expect(archivado).toMatchObject({ activo: false, version: 3 });
    const fila = await admin.servicio.findUniqueOrThrow({ where: { id: creado.servicioId } });
    expect(fila.archivadoEn).not.toBeNull();
    expect(fila.activo).toBe(false);
    expect(await admin.servicioPrecioHistorial.count({ where: { clinicaId } })).toBe(1);
    await expect(
      servicio.editar(actorDe(clinicaId), creado.servicioId, edicion(3)),
    ).rejects.toThrow(ServicioNoEncontradoError);
    await expect(servicio.archivar(actorDe(clinicaId), creado.servicioId, 3)).rejects.toThrow(
      ServicioNoEncontradoError,
    );
    expect((await servicio.listar(actorDe(clinicaId), {})).total).toBe(0);
    expect((await servicio.listar(actorDe(clinicaId), { incluirArchivados: true })).total).toBe(1);
  });

  it('listar filtra por texto (sin distinguir mayúsculas), categoría y pagina, ordenado por nombre', async () => {
    const clinicaId = randomUUID();
    const actor = actorDe(clinicaId);
    await servicio.crear(
      actor,
      comando({ codigo: 'B-02', nombre: 'Baño', categoria: 'PELUQUERIA' }),
    );
    await servicio.crear(
      actor,
      comando({ codigo: 'A-01', nombre: 'Análisis', categoria: 'LABORATORIO' }),
    );
    await servicio.crear(
      actor,
      comando({ codigo: 'C-03', nombre: 'Cirugía menor', categoria: 'CIRUGIA' }),
    );
    expect((await servicio.listar(actor, {})).items.map((s) => s.codigo)).toEqual([
      'A-01',
      'B-02',
      'C-03',
    ]);
    expect((await servicio.listar(actor, { q: 'ciru' })).items.map((s) => s.codigo)).toEqual([
      'C-03',
    ]);
    expect((await servicio.listar(actor, { q: 'b-0' })).items.map((s) => s.codigo)).toEqual([
      'B-02',
    ]);
    expect(
      (await servicio.listar(actor, { categoria: 'LABORATORIO' })).items.map((s) => s.codigo),
    ).toEqual(['A-01']);
    const pagina = await servicio.listar(actor, { pagina: '2', tamanoPagina: '2' });
    expect(pagina).toMatchObject({ total: 3 });
    expect(pagina.items.map((s) => s.codigo)).toEqual(['C-03']);
  });

  it('aislamiento: una clínica no ve, edita, archiva ni consulta el historial de los servicios de otra', async () => {
    const [a, b] = [randomUUID(), randomUUID()];
    const deA = await servicio.crear(actorDe(a), comando());
    expect((await servicio.listar(actorDe(b), {})).total).toBe(0);
    await expect(servicio.editar(actorDe(b), deA.servicioId, edicion(1))).rejects.toThrow(
      ServicioNoEncontradoError,
    );
    await expect(servicio.archivar(actorDe(b), deA.servicioId, 1)).rejects.toThrow(
      ServicioNoEncontradoError,
    );
    await expect(servicio.historialDePrecios(actorDe(b), deA.servicioId)).rejects.toThrow(
      ServicioNoEncontradoError,
    );
    const fila = await admin.servicio.findUniqueOrThrow({ where: { id: deA.servicioId } });
    expect(fila).toMatchObject({ version: 1, activo: true });
  });
});
