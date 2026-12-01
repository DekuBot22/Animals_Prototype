// Feature M0-003
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// caso de uso de sedes y datos de la clínica con su acceso a datos Prisma. Comprueba lo que los
// dobles en memoria no pueden: la hora de la base de datos, el índice único sobre lower(nombre),
// el control de versión, el bloqueo de la fila de la clínica (`FOR UPDATE`) frente a altas
// simultáneas y el aislamiento entre clínicas. Se omite sin TEST_DATABASE_URL.
//
// `admin` siembra y comprueba sin restricciones; `app` es el cliente de los adaptadores y lleva el
// verificador de aislamiento por `clinicaId`: si el acceso a datos consulta sin filtrar por clínica,
// la prueba falla.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { GestionarSedesYDatosDeLaClinicaService } from '../../../src/application/services/clinicas/gestionar-sedes-y-datos-de-la-clinica.service';
import { Sede } from '../../../src/domain/model/clinicas/sede';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaClinicaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinicas/prisma-clinica.repository';
import { PrismaSedeRepository } from '../../../src/infrastructure/adapters/out/persistence/clinicas/prisma-sede.repository';
import { BUSQUEDAS_PREVIAS_A_LA_AUTENTICACION } from '../../../src/infrastructure/adapters/out/persistence/identidad/busquedas-previas-a-la-autenticacion';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { GeneradorSecretosCrypto } from '../../../src/infrastructure/adapters/out/security/generador-secretos-crypto';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const ADMIN_A = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';

describeConBaseDeDatos('PostgreSQL: sedes y datos de la clínica (M0-003)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: GestionarSedesYDatosDeLaClinicaService;
  let contador = 0;

  const actorDe = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: ADMIN_A,
    clinicaId,
    nombre: 'Ana',
    roles: ['ADMIN_CLINICA'],
    sedes: [],
    zonaHoraria: 'America/Bogota',
  });

  /** Una clínica con su primera sede y su administrador (activo, asignado a esa sede). */
  async function sembrar(plan: 'BASICO' | 'PRO') {
    contador += 1;
    const clinicaId = randomUUID();
    const sedeId = randomUUID();
    const usuarioId = randomUUID();
    await admin.clinica.create({
      data: {
        id: clinicaId,
        nombreComercial: `Patitas ${contador}`,
        razonSocial: `Patitas ${contador} SAS`,
        nit: `90000${contador}`,
        plan,
        estado: 'ACTIVA',
      },
    });
    await admin.sede.create({ data: { id: sedeId, clinicaId, nombre: 'Sede Centro' } });
    await admin.usuario.create({
      data: {
        id: usuarioId,
        clinicaId,
        email: `admin${contador}@patitas.co`,
        nombre: 'Ana',
        contrasenaHash: 'hash',
        roles: ['ADMIN_CLINICA'],
        sedes: { create: [{ sedeId }] },
      },
    });
    return { clinicaId, sedeId, usuarioId };
  }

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
    servicio = new GestionarSedesYDatosDeLaClinicaService(
      new TransaccionPrisma(app),
      new PrismaClinicaRepository(app),
      new PrismaSedeRepository(app),
      new GeneradorSecretosCrypto(),
    );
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

  it('crear guarda la sede activa, con el autor y la hora de la base de datos', async () => {
    const { clinicaId } = await sembrar('PRO');
    const creada = await servicio.crearSede(actorDe(clinicaId), {
      nombre: 'Sede Norte',
      ciudad: 'Santa Marta',
    });

    const fila = await admin.sede.findUniqueOrThrow({ where: { id: creada.sedeId } });
    expect(fila).toMatchObject({
      clinicaId,
      nombre: 'Sede Norte',
      activa: true,
      version: 1,
      creadoPor: ADMIN_A,
      actualizadoPor: ADMIN_A,
    });
    const [{ reciente }] = await admin.$queryRaw<Array<{ reciente: boolean }>>`
      SELECT (creado_en <= now() AND now() - creado_en < interval '1 minute') AS reciente
        FROM sede WHERE id = ${creada.sedeId}::uuid`;
    expect(reciente).toBe(true);
  });

  it('editar y cambiar el estado suben la versión, dejan el autor y no tocan creado_en', async () => {
    const { clinicaId, sedeId } = await sembrar('PRO');
    const antes = await admin.sede.findUniqueOrThrow({ where: { id: sedeId } });
    await servicio.crearSede(actorDe(clinicaId), { nombre: 'Sede Norte' });

    await servicio.editarSede(actorDe(clinicaId), sedeId, {
      nombre: 'Sede Centro 2',
      ciudad: 'Ciénaga',
      version: 1,
    });
    const editada = await admin.sede.findUniqueOrThrow({ where: { id: sedeId } });
    expect(editada).toMatchObject({
      nombre: 'Sede Centro 2',
      ciudad: 'Ciénaga',
      version: 2,
      actualizadoPor: ADMIN_A,
    });
    expect(editada.creadoEn).toEqual(antes.creadoEn);
    expect(editada.actualizadoEn.getTime()).toBeGreaterThanOrEqual(antes.actualizadoEn.getTime());
  });

  it('USUARIO_SIN_SEDES: no se desactiva la sede de la que depende un usuario activo; con otra sede activa sí', async () => {
    const { clinicaId, sedeId, usuarioId } = await sembrar('PRO');
    const norte = await servicio.crearSede(actorDe(clinicaId), { nombre: 'Sede Norte' });

    await expect(
      servicio.cambiarEstadoSede(actorDe(clinicaId), sedeId, { activa: false, version: 1 }),
    ).rejects.toMatchObject({ codigo: 'USUARIO_SIN_SEDES' });

    await admin.usuarioSede.create({ data: { usuarioId, sedeId: norte.sedeId } });
    await servicio.cambiarEstadoSede(actorDe(clinicaId), sedeId, { activa: false, version: 1 });
    const fila = await admin.sede.findUniqueOrThrow({ where: { id: sedeId } });
    expect(fila).toMatchObject({ activa: false, version: 2, actualizadoPor: ADMIN_A });
    // El usuario sigue activo y su vínculo con la sede desactivada se conserva (datos históricos).
    expect(await admin.usuario.findUniqueOrThrow({ where: { id: usuarioId } })).toMatchObject({
      activo: true,
    });
    expect(await admin.usuarioSede.count({ where: { usuarioId } })).toBe(2);
  });

  it('el nombre es único por clínica sin distinguir mayúsculas (índice sobre lower(nombre)), y se puede repetir en otra clínica', async () => {
    const a = await sembrar('PRO');
    const b = await sembrar('PRO');
    await servicio.crearSede(actorDe(a.clinicaId), { nombre: 'Sede Norte' });
    await expect(
      servicio.crearSede(actorDe(a.clinicaId), { nombre: 'SEDE NORTE' }),
    ).rejects.toMatchObject({ codigo: 'SEDE_DUPLICADA' });
    await servicio.crearSede(actorDe(b.clinicaId), { nombre: 'Sede Norte' });

    // Sin la comprobación previa del caso de uso, el índice de la base lo rechaza igual.
    const repo = new PrismaSedeRepository(app);
    const intento = new TransaccionPrisma(app).ejecutar((tx) =>
      repo.crear(
        new Sede({
          id: randomUUID(),
          clinicaId: a.clinicaId,
          nombre: 'sede norte',
          direccion: null,
          ciudad: null,
          telefono: null,
          activa: true,
          version: 1,
        }),
        ADMIN_A,
        tx,
      ),
    );
    await expect(intento).rejects.toMatchObject({ codigo: 'SEDE_DUPLICADA' });
  });

  it('dos altas simultáneas con un solo cupo: la fila bloqueada de la clínica las serializa y solo una gana', async () => {
    const { clinicaId } = await sembrar('BASICO'); // 1 activa de 2
    const resultados = await Promise.allSettled([
      servicio.crearSede(actorDe(clinicaId), { nombre: 'Sede A' }),
      servicio.crearSede(actorDe(clinicaId), { nombre: 'Sede B' }),
      servicio.crearSede(actorDe(clinicaId), { nombre: 'Sede C' }),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of resultados.filter((x) => x.status === 'rejected')) {
      expect((r as PromiseRejectedResult).reason).toMatchObject({
        codigo: 'LIMITE_PLAN_ALCANZADO',
      });
    }
    expect(await admin.sede.count({ where: { clinicaId, activa: true } })).toBe(2);
  });

  it('dos cambios con la misma versión: uno gana y el otro recibe VERSION_EN_CONFLICTO', async () => {
    const { clinicaId, sedeId } = await sembrar('PRO');
    const resultados = await Promise.allSettled([
      servicio.editarSede(actorDe(clinicaId), sedeId, { nombre: 'Uno', version: 1 }),
      servicio.editarSede(actorDe(clinicaId), sedeId, { nombre: 'Dos', version: 1 }),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rechazada = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rechazada.reason).toMatchObject({ codigo: 'VERSION_EN_CONFLICTO' });
  });

  it('datos de la clínica: cambia nombre, contacto y zona con la hora de la base; NIT y razón social quedan igual', async () => {
    const { clinicaId } = await sembrar('BASICO');
    const antes = await admin.clinica.findUniqueOrThrow({ where: { id: clinicaId } });
    const r = await servicio.actualizarClinica(actorDe(clinicaId), {
      nombreComercial: 'Patitas Felices',
      telefono: '605 4210000',
      zonaHoraria: 'America/Lima',
      version: 1,
    });
    expect(r).toMatchObject({ zonaHoraria: 'America/Lima', version: 2, direccion: null });

    const despues = await admin.clinica.findUniqueOrThrow({ where: { id: clinicaId } });
    expect(despues).toMatchObject({
      nombreComercial: 'Patitas Felices',
      telefono: '605 4210000',
      zonaHoraria: 'America/Lima',
      version: 2,
      actualizadoPor: ADMIN_A,
      nit: antes.nit,
      razonSocial: antes.razonSocial,
      plan: antes.plan,
      creadoEn: antes.creadoEn,
    });
    expect(despues.actualizadoEn.getTime()).toBeGreaterThanOrEqual(antes.actualizadoEn.getTime());

    await expect(
      servicio.actualizarClinica(actorDe(clinicaId), {
        nombreComercial: 'Otro',
        zonaHoraria: 'America/Lima',
        version: 1,
      }),
    ).rejects.toMatchObject({ codigo: 'VERSION_EN_CONFLICTO' });
  });

  it('aislamiento: un administrador lista, lee y edita solo su clínica; la sede de otra no existe para él', async () => {
    const a = await sembrar('PRO');
    const b = await sembrar('PRO');
    await servicio.crearSede(actorDe(b.clinicaId), { nombre: 'Solo de B' });

    const deA = await servicio.listarSedes(actorDe(a.clinicaId));
    expect(deA.items.map((s) => s.sedeId)).toEqual([a.sedeId]);
    await expect(
      servicio.editarSede(actorDe(a.clinicaId), b.sedeId, { nombre: 'X', version: 1 }),
    ).rejects.toMatchObject({ codigo: 'SEDE_NO_ENCONTRADA' });
    await expect(
      servicio.cambiarEstadoSede(actorDe(a.clinicaId), b.sedeId, { activa: false, version: 1 }),
    ).rejects.toMatchObject({ codigo: 'SEDE_NO_ENCONTRADA' });
    expect(await admin.sede.findUniqueOrThrow({ where: { id: b.sedeId } })).toMatchObject({
      activa: true,
      nombre: 'Sede Centro',
      version: 1,
    });
  });
});
