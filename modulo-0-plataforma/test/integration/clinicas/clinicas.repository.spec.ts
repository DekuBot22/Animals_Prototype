// Feature M0-002
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// acceso a datos de clínicas, el registro atómico, el control de versión, la hora de la base de
// datos y el aislamiento entre clínicas. Se omite sin TEST_DATABASE_URL.
//
// Dos clientes: `admin` siembra y comprueba sin restricciones; `app` es el de los adaptadores y
// lleva el verificador de aislamiento por `clinicaId`: si el acceso a datos consulta sin filtrar por
// clínica (fuera de las búsquedas previas a la autenticación declaradas), la prueba falla.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { RegistrarClinicaYSuscripcionService } from '../../../src/application/services/clinicas/registrar-clinica-y-suscripcion.service';
import { GestionarSuscripcionService } from '../../../src/application/services/clinicas/gestionar-suscripcion.service';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { BUSQUEDAS_PREVIAS_A_LA_AUTENTICACION } from '../../../src/infrastructure/adapters/out/persistence/identidad/busquedas-previas-a-la-autenticacion';
import { PrismaClinicaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinicas/prisma-clinica.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { GeneradorContrasenaTemporalCrypto } from '../../../src/infrastructure/adapters/out/security/generador-contrasena-temporal-crypto';
import { GeneradorSecretosCrypto } from '../../../src/infrastructure/adapters/out/security/generador-secretos-crypto';
import { HasheadorBcrypt } from '../../../src/infrastructure/adapters/out/security/hasheador-bcrypt';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const SUPERADMIN = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0';
const actor: UsuarioAutenticado = {
  usuarioId: SUPERADMIN,
  clinicaId: null,
  nombre: 'Operador',
  roles: ['SUPERADMIN'],
  sedes: [],
  zonaHoraria: 'America/Bogota',
};

describeConBaseDeDatos('PostgreSQL: clínicas (M0-002)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let clinicas: PrismaClinicaRepository;
  let registrar: RegistrarClinicaYSuscripcionService;
  let suscripcion: GestionarSuscripcionService;
  const hasheador = new HasheadorBcrypt();
  let contador = 0;

  const comando = (cambios: Record<string, unknown> = {}) => {
    contador += 1;
    return {
      razonSocial: `Patitas ${contador} SAS`,
      nombreComercial: `Patitas ${contador}`,
      nit: `900.${String(100 + contador)}.456-7`,
      plan: 'BASICO',
      primeraSede: { nombre: 'Sede Centro', ciudad: 'Santa Marta' },
      administrador: { nombre: 'Ana', email: `admin${contador}@patitas.co` },
      ...cambios,
    };
  };

  beforeAll(async () => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const modelosConClinica = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
      .map((m) => m.name);
    app.$use(
      crearVerificadorFiltroClinica(
        modelosConClinica,
        BUSQUEDAS_PREVIAS_A_LA_AUTENTICACION,
      ) as unknown as Prisma.Middleware,
    );
    clinicas = new PrismaClinicaRepository(app);
    const transaccion = new TransaccionPrisma(app);
    registrar = new RegistrarClinicaYSuscripcionService(
      transaccion,
      clinicas,
      hasheador,
      new GeneradorSecretosCrypto(),
      new GeneradorContrasenaTemporalCrypto(),
    );
    suscripcion = new GestionarSuscripcionService(transaccion, clinicas);
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  beforeEach(async () => {
    await admin.$executeRawUnsafe(
      'TRUNCATE codigo_autorizacion, sesion_sso, usuario_sede, usuario, sede, clinica CASCADE',
    );
  });

  it('registrar crea clínica, sede y administrador vinculado a la sede, con el autor y la hora de la base', async () => {
    const r = await registrar.ejecutar(actor, comando());

    const clinica = await admin.clinica.findUniqueOrThrow({ where: { id: r.clinicaId } });
    expect(clinica).toMatchObject({
      estado: 'ACTIVA',
      zonaHoraria: 'America/Bogota',
      version: 1,
      creadoPor: SUPERADMIN,
    });
    const usuario = await admin.usuario.findUniqueOrThrow({
      where: { id: r.administrador.usuarioId },
      include: { sedes: true },
    });
    expect(usuario).toMatchObject({
      roles: ['ADMIN_CLINICA'],
      debeCambiarContrasena: true,
      clinicaId: r.clinicaId,
    });
    expect(usuario.sedes.map((s) => s.sedeId)).toEqual([r.sedeId]);
    const { contrasenaTemporal } = r.administrador;
    expect(usuario.contrasenaHash).not.toContain(contrasenaTemporal);
    expect(await hasheador.comparar(contrasenaTemporal, usuario.contrasenaHash)).toBe(true);

    // La hora la pone la base de datos (`CURRENT_TIMESTAMP`): ya pasó y es reciente.
    const [{ reciente }] = await admin.$queryRaw<Array<{ reciente: boolean }>>`
      SELECT (creado_en <= now() AND now() - creado_en < interval '1 minute') AS reciente
        FROM clinica WHERE id = ${r.clinicaId}::uuid`;
    expect(reciente).toBe(true);
  });

  it('un NIT repetido no deja nada a medias (se deshace toda la transacción)', async () => {
    const primera = comando();
    await registrar.ejecutar(actor, primera);
    const antes = [
      await admin.clinica.count(),
      await admin.sede.count(),
      await admin.usuario.count(),
    ];

    await expect(registrar.ejecutar(actor, comando({ nit: primera.nit }))).rejects.toMatchObject({
      codigo: 'NIT_DUPLICADO',
    });
    expect([
      await admin.clinica.count(),
      await admin.sede.count(),
      await admin.usuario.count(),
    ]).toEqual(antes);
  });

  it('un correo repetido no deja nada a medias', async () => {
    const primera = comando();
    await registrar.ejecutar(actor, primera);
    const antes = [
      await admin.clinica.count(),
      await admin.sede.count(),
      await admin.usuario.count(),
    ];

    await expect(
      registrar.ejecutar(
        actor,
        comando({ administrador: { nombre: 'Otra', email: primera.administrador.email } }),
      ),
    ).rejects.toMatchObject({ codigo: 'EMAIL_DUPLICADO' });
    expect([
      await admin.clinica.count(),
      await admin.sede.count(),
      await admin.usuario.count(),
    ]).toEqual(antes);
  });

  it('dos registros simultáneos con el mismo NIT: uno gana y el otro recibe NIT_DUPLICADO', async () => {
    const nit = '900.999.888-1';
    const resultados = await Promise.allSettled([
      registrar.ejecutar(actor, comando({ nit })),
      registrar.ejecutar(actor, comando({ nit })),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rechazada = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rechazada.reason).toMatchObject({ codigo: 'NIT_DUPLICADO' });
    expect(await admin.clinica.count()).toBe(1);
  });

  it('aislamiento: los conteos de sedes y usuarios activos son de cada clínica, sin mezclarse', async () => {
    const a = await registrar.ejecutar(actor, comando({ plan: 'PRO' }));
    const b = await registrar.ejecutar(actor, comando());
    await admin.sede.createMany({
      data: [
        { id: randomUUID(), clinicaId: a.clinicaId, nombre: 'Norte' },
        { id: randomUUID(), clinicaId: a.clinicaId, nombre: 'Sur', activa: false },
      ],
    });

    const fichaA = await clinicas.buscarFicha(a.clinicaId);
    const fichaB = await clinicas.buscarFicha(b.clinicaId);
    expect(fichaA).toMatchObject({ sedesActivas: 2, usuariosActivos: 1 });
    expect(fichaB).toMatchObject({ sedesActivas: 1, usuariosActivos: 1 });

    const lista = await clinicas.listar({}, { pagina: 1, tamanoPagina: 20 });
    const porId = new Map(lista.items.map((i) => [i.clinica.id, i]));
    expect(porId.get(a.clinicaId)).toMatchObject({ sedesActivas: 2, usuariosActivos: 1 });
    expect(porId.get(b.clinicaId)).toMatchObject({ sedesActivas: 1, usuariosActivos: 1 });
  });

  it('suspender y reactivar suben la versión, dejan autor y hora de la base, y conservan los datos', async () => {
    const r = await registrar.ejecutar(actor, comando({ plan: 'PRO' }));
    const antes = await admin.clinica.findUniqueOrThrow({ where: { id: r.clinicaId } });

    const suspendida = await suscripcion.cambiarEstado(actor, r.clinicaId, {
      estado: 'SUSPENDIDA',
      motivo: 'Falta de pago',
      version: 1,
    });
    expect(suspendida).toMatchObject({
      estado: 'SUSPENDIDA',
      motivoSuspension: 'Falta de pago',
      version: 2,
    });
    const fila = await admin.clinica.findUniqueOrThrow({ where: { id: r.clinicaId } });
    expect(fila.actualizadoPor).toBe(SUPERADMIN);
    expect(fila.actualizadoEn.getTime()).toBeGreaterThanOrEqual(antes.actualizadoEn.getTime());
    expect(await admin.usuario.count({ where: { clinicaId: r.clinicaId } })).toBe(1);

    const reactivada = await suscripcion.cambiarEstado(actor, r.clinicaId, {
      estado: 'ACTIVA',
      version: 2,
    });
    expect(reactivada).toMatchObject({ estado: 'ACTIVA', motivoSuspension: null, version: 3 });
  });

  it('con una versión vieja, o si otro cambio ocurre a la vez, VERSION_EN_CONFLICTO y no se pisa', async () => {
    const r = await registrar.ejecutar(actor, comando());
    await expect(
      suscripcion.cambiarPlan(actor, r.clinicaId, { plan: 'PRO', version: 9 }),
    ).rejects.toMatchObject({ codigo: 'VERSION_EN_CONFLICTO' });

    const resultados = await Promise.allSettled([
      suscripcion.cambiarPlan(actor, r.clinicaId, { plan: 'PRO', version: 1 }),
      suscripcion.cambiarEstado(actor, r.clinicaId, {
        estado: 'SUSPENDIDA',
        motivo: 'x',
        version: 1,
      }),
    ]);
    expect(resultados.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    const rechazada = resultados.find((x) => x.status === 'rejected') as PromiseRejectedResult;
    expect(rechazada.reason).toMatchObject({ codigo: 'VERSION_EN_CONFLICTO' });
    expect((await admin.clinica.findUniqueOrThrow({ where: { id: r.clinicaId } })).version).toBe(2);
  });

  it('bajar de plan con 4 sedes activas se rechaza y la clínica no cambia', async () => {
    const r = await registrar.ejecutar(actor, comando({ plan: 'PRO' }));
    await admin.sede.createMany({
      data: ['A', 'B', 'C'].map((n) => ({ id: randomUUID(), clinicaId: r.clinicaId, nombre: n })),
    });
    await expect(
      suscripcion.cambiarPlan(actor, r.clinicaId, { plan: 'BASICO', version: 1 }),
    ).rejects.toMatchObject({ codigo: 'LIMITE_PLAN_ALCANZADO' });
    expect(await admin.clinica.findUniqueOrThrow({ where: { id: r.clinicaId } })).toMatchObject({
      plan: 'PRO',
      version: 1,
    });
  });

  it('la migración rechaza un NIT que no sea solo dígitos', async () => {
    await expect(
      admin.clinica.create({
        data: {
          id: randomUUID(),
          nombreComercial: 'X',
          razonSocial: 'X',
          nit: '900.123-4',
          plan: 'BASICO',
          estado: 'ACTIVA',
        },
      }),
    ).rejects.toThrow();
  });
});
