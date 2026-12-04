// Feature M4-001
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// caso de uso de proveedores con su acceso a datos Prisma. Comprueba lo que el doble en memoria no
// puede: el índice único (clinica_id, nit), los CHECK de la migración, el control de versión en una
// sola sentencia, la auditoría y el aislamiento entre clínicas. Se omite sin TEST_DATABASE_URL.
//
// `admin` siembra y comprueba sin restricciones; `app` es el cliente de los adaptadores y lleva el
// verificador de aislamiento por `clinicaId`: si el acceso a datos consulta sin filtrar por clínica,
// la prueba falla.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { GestionarProveedoresService } from '../../../src/application/services/catalogo/gestionar-proveedores.service';
import { VersionEnConflictoError } from '../../../src/domain/errors/error-dominio';
import { ProveedorDuplicadoError } from '../../../src/domain/errors/proveedor-duplicado.error';
import { ProveedorNoEncontradoError } from '../../../src/domain/errors/proveedor-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaProveedorRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-proveedor.repository';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { GeneradorIdCrypto } from '../../../src/infrastructure/adapters/out/sistema/generador-id-crypto';
import { RelojSistema } from '../../../src/infrastructure/adapters/out/sistema/reloj-sistema';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const ADMIN_ID = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';
const OTRO_ID = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';

describeConBaseDeDatos('PostgreSQL: proveedores (M4-001)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: GestionarProveedoresService;

  const actorDe = (clinicaId: string, usuarioId = ADMIN_ID): UsuarioAutenticado => ({
    usuarioId,
    clinicaId,
    nombre: 'Ana',
    roles: ['ADMIN_CLINICA'],
    sedes: [],
    zonaHoraria: 'America/Bogota',
  });
  const comando = (cambios: Record<string, unknown> = {}) => ({
    nit: '900123456',
    digitoVerificacion: '8',
    razonSocial: 'Distribuidora del Caribe',
    email: 'pedidos@proveedor.example',
    telefono: '3001234567',
    diasEntrega: 3,
    ...cambios,
  });
  const edicion = (version: number, cambios: Record<string, unknown> = {}) => ({
    ...comando(),
    activo: true,
    version,
    ...cambios,
  });

  beforeAll(async () => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(crearVerificadorFiltroClinica(modelosConClinica) as unknown as Prisma.Middleware);
    servicio = new GestionarProveedoresService(
      new PrismaProveedorRepository(app),
      new GeneradorIdCrypto(),
      new RelojSistema(),
    );
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  it('crea con la auditoría y el NIT sin puntos en la base', async () => {
    const clinica = randomUUID();
    const { proveedorId } = await servicio.crear(actorDe(clinica), comando({ nit: '900.123.456' }));
    const fila = await admin.proveedor.findUniqueOrThrow({ where: { id: proveedorId } });
    expect(fila).toMatchObject({
      clinicaId: clinica,
      nit: '900123456',
      digitoVerificacion: '8',
      activo: true,
      version: 1,
      creadoPor: ADMIN_ID,
      actualizadoPor: ADMIN_ID,
    });
  });

  it('SC-001: el índice único (clínica, NIT) rechaza el repetido, también en una carrera', async () => {
    const clinica = randomUUID();
    await servicio.crear(actorDe(clinica), comando());
    await expect(servicio.crear(actorDe(clinica), comando())).rejects.toBeInstanceOf(
      ProveedorDuplicadoError,
    );
    const resultados = await Promise.allSettled([
      servicio.crear(actorDe(randomUUID()), comando()),
      servicio.crear(actorDe(randomUUID()), comando()),
    ]);
    expect(resultados.every((r) => r.status === 'fulfilled')).toBe(true); // otras clínicas: sí
    const misma = randomUUID();
    const carrera = await Promise.allSettled([
      servicio.crear(actorDe(misma), comando()),
      servicio.crear(actorDe(misma), comando()),
    ]);
    expect(carrera.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      carrera.filter((r) => r.status === 'rejected' && r.reason instanceof ProveedorDuplicadoError),
    ).toHaveLength(1);
  });

  it('inactiva y reactiva sin borrar; la versión sube en uno y la auditoría registra a quien cambió', async () => {
    const clinica = randomUUID();
    const { proveedorId } = await servicio.crear(actorDe(clinica), comando());
    const inactivo = await servicio.editar(
      actorDe(clinica, OTRO_ID),
      proveedorId,
      edicion(1, { activo: false }),
    );
    expect(inactivo).toMatchObject({ activo: false, version: 2 });
    const fila = await admin.proveedor.findUniqueOrThrow({ where: { id: proveedorId } });
    expect(fila).toMatchObject({ creadoPor: ADMIN_ID, actualizadoPor: OTRO_ID, version: 2 });
    const reactivo = await servicio.editar(actorDe(clinica), proveedorId, edicion(2));
    expect(reactivo).toMatchObject({ activo: true, version: 3 });
    expect(await admin.proveedor.count({ where: { clinicaId: clinica } })).toBe(1);
  });

  it('control de versión: dos ediciones con la misma versión, una gana y la otra recibe VERSION_EN_CONFLICTO', async () => {
    const clinica = randomUUID();
    const { proveedorId } = await servicio.crear(actorDe(clinica), comando());
    const resultados = await Promise.allSettled([
      servicio.editar(actorDe(clinica), proveedorId, edicion(1, { razonSocial: 'Uno' })),
      servicio.editar(actorDe(clinica), proveedorId, edicion(1, { razonSocial: 'Dos' })),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rechazo = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rechazo.reason).toBeInstanceOf(VersionEnConflictoError);
    const fila = await admin.proveedor.findUniqueOrThrow({ where: { id: proveedorId } });
    expect(fila.version).toBe(2);
  });

  it('editar con el NIT de otro proveedor de la clínica: PROVEEDOR_DUPLICADO (índice único)', async () => {
    const clinica = randomUUID();
    await servicio.crear(actorDe(clinica), comando());
    const otro = await servicio.crear(
      actorDe(clinica),
      comando({ nit: '800197268', digitoVerificacion: '4' }),
    );
    await expect(
      servicio.editar(actorDe(clinica), otro.proveedorId, edicion(1)),
    ).rejects.toBeInstanceOf(ProveedorDuplicadoError);
  });

  it('aislamiento entre clínicas: lista, búsqueda y edición no cruzan; el verificador no salta', async () => {
    const a = randomUUID();
    const b = randomUUID();
    const { proveedorId } = await servicio.crear(actorDe(a), comando());
    expect((await servicio.listar(actorDe(b), {})).total).toBe(0);
    expect((await servicio.listar(actorDe(a), { q: '900123' })).total).toBe(1);
    await expect(servicio.editar(actorDe(b), proveedorId, edicion(1))).rejects.toBeInstanceOf(
      ProveedorNoEncontradoError,
    );
    const intacto = await admin.proveedor.findUniqueOrThrow({ where: { id: proveedorId } });
    expect(intacto.version).toBe(1);
  });

  it('lista: filtra por estado, busca sin distinguir mayúsculas, ordena por razón social y pagina', async () => {
    const clinica = randomUUID();
    await servicio.crear(actorDe(clinica), comando({ razonSocial: 'Zeta Vet', contacto: 'Luis' }));
    const alfa = await servicio.crear(
      actorDe(clinica),
      comando({ nit: '800197268', digitoVerificacion: '4', razonSocial: 'Alfa Vet' }),
    );
    await servicio.editar(
      actorDe(clinica),
      alfa.proveedorId,
      edicion(1, {
        nit: '800197268',
        digitoVerificacion: '4',
        razonSocial: 'Alfa Vet',
        activo: false,
      }),
    );
    const todos = await servicio.listar(actorDe(clinica), {});
    expect(todos.items.map((p) => p.razonSocial)).toEqual(['Alfa Vet', 'Zeta Vet']);
    expect((await servicio.listar(actorDe(clinica), { activo: true })).total).toBe(1);
    expect((await servicio.listar(actorDe(clinica), { q: 'ZETA' })).total).toBe(1);
    expect((await servicio.listar(actorDe(clinica), { q: 'luis' })).total).toBe(1);
    expect((await servicio.listar(actorDe(clinica), { q: '800.197' })).total).toBe(1);
    const pagina = await servicio.listar(actorDe(clinica), { pagina: 2, tamanoPagina: 1 });
    expect(pagina.items.map((p) => p.razonSocial)).toEqual(['Zeta Vet']);
  });

  it('los CHECK de la migración son la última defensa (NIT, teléfono, correo, días de entrega)', async () => {
    const clinica = randomUUID();
    const fila = (cambios: Record<string, unknown>) =>
      admin.proveedor.create({
        data: {
          id: randomUUID(),
          clinicaId: clinica,
          nit: String(Math.floor(Math.random() * 1e9) + 1e8),
          digitoVerificacion: '1',
          razonSocial: 'X',
          creadoPor: ADMIN_ID,
          actualizadoPor: ADMIN_ID,
          ...cambios,
        },
      });
    await expect(fila({ nit: '90.012' })).rejects.toThrow();
    await expect(fila({ digitoVerificacion: '12' })).rejects.toThrow();
    await expect(fila({ telefono: 'abc' })).rejects.toThrow();
    await expect(fila({ email: 'sin-arroba' })).rejects.toThrow();
    await expect(fila({ diasEntrega: 366 })).rejects.toThrow();
    await expect(fila({ razonSocial: '' })).rejects.toThrow();
    await expect(fila({ version: 0 })).rejects.toThrow();
    await expect(fila({})).resolves.toBeDefined();
  });
});
