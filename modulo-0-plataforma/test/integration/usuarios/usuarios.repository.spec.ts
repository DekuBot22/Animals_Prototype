// Feature M0-004
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// caso de uso de usuarios y roles con su acceso a datos Prisma. Comprueba lo que los dobles en
// memoria no pueden: la hora de la base de datos, el correo único, los CHECK de la migración base,
// el control de versión, el bloqueo de la fila de la clínica (`FOR UPDATE`) frente a altas y
// desactivaciones simultáneas, la sincronización de `usuario_sede` y el aislamiento entre clínicas.
// Se omite sin TEST_DATABASE_URL.
//
// `admin` siembra y comprueba sin restricciones; `app` es el cliente de los adaptadores y lleva el
// verificador de aislamiento por `clinicaId`: si el acceso a datos consulta sin filtrar por clínica,
// la prueba falla.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { GestionarUsuariosYRolesService } from '../../../src/application/services/usuarios/gestionar-usuarios-y-roles.service';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaClinicaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinicas/prisma-clinica.repository';
import { PrismaSedeRepository } from '../../../src/infrastructure/adapters/out/persistence/clinicas/prisma-sede.repository';
import { BUSQUEDAS_PREVIAS_A_LA_AUTENTICACION } from '../../../src/infrastructure/adapters/out/persistence/identidad/busquedas-previas-a-la-autenticacion';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { PrismaUsuarioRepository } from '../../../src/infrastructure/adapters/out/persistence/usuarios/prisma-usuario.repository';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { GeneradorContrasenaTemporalCrypto } from '../../../src/infrastructure/adapters/out/security/generador-contrasena-temporal-crypto';
import { GeneradorSecretosCrypto } from '../../../src/infrastructure/adapters/out/security/generador-secretos-crypto';
import { HasheadorBcrypt } from '../../../src/infrastructure/adapters/out/security/hasheador-bcrypt';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const hasheador = new HasheadorBcrypt();

describeConBaseDeDatos('PostgreSQL: usuarios y roles (M0-004)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: GestionarUsuariosYRolesService;
  let contador = 0;

  const actorDe = (clinicaId: string, usuarioId: string): UsuarioAutenticado => ({
    usuarioId,
    clinicaId,
    nombre: 'Ana',
    roles: ['ADMIN_CLINICA'],
    sedes: [],
    zonaHoraria: 'America/Bogota',
  });

  /** Una clínica con su sede y su administrador (activo, asignado a esa sede). */
  async function sembrar(plan: 'BASICO' | 'PRO' = 'PRO', usuariosExtra = 0) {
    contador += 1;
    const clinicaId = randomUUID();
    const sedeId = randomUUID();
    const adminId = randomUUID();
    await admin.clinica.create({
      data: {
        id: clinicaId,
        nombreComercial: `Patitas ${contador}`,
        razonSocial: `Patitas ${contador} SAS`,
        nit: `91000${contador}`,
        plan,
        estado: 'ACTIVA',
      },
    });
    await admin.sede.create({ data: { id: sedeId, clinicaId, nombre: 'Sede Centro' } });
    await admin.usuario.create({
      data: {
        id: adminId,
        clinicaId,
        email: `admin${contador}@patitas.co`,
        nombre: 'Ana',
        contrasenaHash: 'hash',
        roles: ['ADMIN_CLINICA'],
        sedes: { create: [{ sedeId }] },
      },
    });
    for (let i = 0; i < usuariosExtra; i += 1) {
      await admin.usuario.create({
        data: {
          id: randomUUID(),
          clinicaId,
          email: `relleno${contador}-${i}@patitas.co`,
          nombre: `Relleno ${i}`,
          contrasenaHash: 'hash',
          roles: ['CAJERO'],
          sedes: { create: [{ sedeId }] },
        },
      });
    }
    return { clinicaId, sedeId, adminId, actor: actorDe(clinicaId, adminId) };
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
    servicio = new GestionarUsuariosYRolesService(
      new TransaccionPrisma(app),
      new PrismaClinicaRepository(app),
      new PrismaSedeRepository(app),
      new PrismaUsuarioRepository(app),
      hasheador,
      new GeneradorSecretosCrypto(),
      new GeneradorContrasenaTemporalCrypto(),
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

  it('crear guarda el usuario con el hash de la temporal, la obligación de cambiarla, sus sedes, el autor y la hora de la base', async () => {
    const { actor, sedeId, adminId } = await sembrar();
    const r = await servicio.crear(actor, {
      nombre: 'Luis Gómez',
      email: ' Luis@Patitas.co ',
      roles: ['VETERINARIO'],
      sedes: [sedeId],
      tarjetaProfesional: 'TP-1',
    });

    const fila = await admin.usuario.findUniqueOrThrow({
      where: { id: r.usuarioId },
      include: { sedes: true },
    });
    expect(fila).toMatchObject({
      email: 'luis@patitas.co',
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-1',
      activo: true,
      debeCambiarContrasena: true,
      version: 1,
      creadoPor: adminId,
      actualizadoPor: adminId,
    });
    expect(fila.sedes.map((s) => s.sedeId)).toEqual([sedeId]);
    expect(fila.contrasenaHash).not.toContain(r.contrasenaTemporal);
    expect(await hasheador.comparar(r.contrasenaTemporal, fila.contrasenaHash)).toBe(true);
    const [{ reciente }] = await admin.$queryRaw<Array<{ reciente: boolean }>>`
      SELECT (creado_en <= now() AND now() - creado_en < interval '1 minute') AS reciente
        FROM usuario WHERE id = ${r.usuarioId}::uuid`;
    expect(reciente).toBe(true);
  });

  it('los CHECK de la migración base respaldan las reglas: veterinario sin tarjeta, rol desconocido y correo sin normalizar', async () => {
    const { clinicaId } = await sembrar();
    const base = { clinicaId, nombre: 'X', contrasenaHash: 'h' };
    await expect(
      admin.usuario.create({
        data: { ...base, id: randomUUID(), email: 'v@patitas.co', roles: ['VETERINARIO'] },
      }),
    ).rejects.toThrow();
    await expect(
      admin.usuario.create({
        data: { ...base, id: randomUUID(), email: 'r@patitas.co', roles: ['DUEÑO'] },
      }),
    ).rejects.toThrow();
    await expect(
      admin.usuario.create({
        data: { ...base, id: randomUUID(), email: 'Mayus@Patitas.co', roles: ['CAJERO'] },
      }),
    ).rejects.toThrow();
  });

  it('dos altas simultáneas con el mismo correo: una gana y la otra recibe EMAIL_DUPLICADO', async () => {
    const { actor, sedeId } = await sembrar();
    const alta = () =>
      servicio.crear(actor, {
        nombre: 'X',
        email: 'repetido@patitas.co',
        roles: ['CAJERO'],
        sedes: [sedeId],
      });
    const resultados = await Promise.allSettled([alta(), alta()]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rechazada = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rechazada.reason).toMatchObject({ codigo: 'EMAIL_DUPLICADO' });
    expect(await admin.usuario.count({ where: { email: 'repetido@patitas.co' } })).toBe(1);
  });

  it('tres altas simultáneas con un solo cupo: la fila bloqueada de la clínica las serializa y solo una gana', async () => {
    const { actor, sedeId, clinicaId } = await sembrar('BASICO', 8); // 9 activos de 10
    const resultados = await Promise.allSettled(
      ['a', 'b', 'c'].map((n) =>
        servicio.crear(actor, {
          nombre: n,
          email: `${n}@patitas.co`,
          roles: ['CAJERO'],
          sedes: [sedeId],
        }),
      ),
    );
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of resultados.filter((x) => x.status === 'rejected')) {
      expect((r as PromiseRejectedResult).reason).toMatchObject({
        codigo: 'LIMITE_PLAN_ALCANZADO',
      });
    }
    expect(await admin.usuario.count({ where: { clinicaId, activo: true } })).toBe(10);
  });

  it('dos desactivaciones simultáneas de los dos únicos administradores: una gana y la otra recibe ULTIMO_ADMINISTRADOR', async () => {
    const { actor, sedeId, clinicaId, adminId } = await sembrar();
    const segundoId = randomUUID();
    await admin.usuario.create({
      data: {
        id: segundoId,
        clinicaId,
        email: 'segundo@patitas.co',
        nombre: 'Segundo',
        contrasenaHash: 'h',
        roles: ['ADMIN_CLINICA'],
        sedes: { create: [{ sedeId }] },
      },
    });
    const resultados = await Promise.allSettled([
      servicio.cambiarEstado(actor, adminId, { activo: false, version: 1 }),
      servicio.cambiarEstado(actor, segundoId, { activo: false, version: 1 }),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rechazada = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rechazada.reason).toMatchObject({ codigo: 'ULTIMO_ADMINISTRADOR' });
    expect(
      await admin.usuario.count({
        where: { clinicaId, activo: true, roles: { has: 'ADMIN_CLINICA' } },
      }),
    ).toBe(1);
  });

  it('dos ediciones con la misma versión: una gana y la otra recibe VERSION_EN_CONFLICTO', async () => {
    const { actor, sedeId, clinicaId } = await sembrar();
    const id = randomUUID();
    await admin.usuario.create({
      data: {
        id,
        clinicaId,
        email: 'u@patitas.co',
        nombre: 'U',
        contrasenaHash: 'h',
        roles: ['CAJERO'],
        sedes: { create: [{ sedeId }] },
      },
    });
    const editar = (nombre: string) =>
      servicio.editar(actor, id, { nombre, roles: ['CAJERO'], sedes: [sedeId], version: 1 });
    const resultados = await Promise.allSettled([editar('Uno'), editar('Dos')]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rechazada = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rechazada.reason).toMatchObject({ codigo: 'VERSION_EN_CONFLICTO' });
    expect((await admin.usuario.findUniqueOrThrow({ where: { id } })).version).toBe(2);
  });

  it('editar reemplaza las sedes en usuario_sede, cambia roles y tarjeta, y deja autor y hora de la base', async () => {
    const { actor, sedeId, clinicaId, adminId } = await sembrar();
    const norte = randomUUID();
    await admin.sede.create({ data: { id: norte, clinicaId, nombre: 'Sede Norte' } });
    const { usuarioId } = await servicio.crear(actor, {
      nombre: 'X',
      email: 'x@patitas.co',
      roles: ['CAJERO'],
      sedes: [sedeId],
    });

    await servicio.editar(actor, usuarioId, {
      nombre: 'Y',
      roles: ['VETERINARIO', 'CAJERO'],
      sedes: [norte],
      tarjetaProfesional: 'TP-2',
      version: 1,
    });
    const fila = await admin.usuario.findUniqueOrThrow({
      where: { id: usuarioId },
      include: { sedes: true },
    });
    expect(fila).toMatchObject({
      nombre: 'Y',
      roles: ['VETERINARIO', 'CAJERO'],
      tarjetaProfesional: 'TP-2',
      version: 2,
      actualizadoPor: adminId,
    });
    expect(fila.sedes.map((s) => s.sedeId)).toEqual([norte]);
    expect(fila.actualizadoEn.getTime()).toBeGreaterThanOrEqual(fila.creadoEn.getTime());
  });

  it('desactivar y reactivar solo cambian `activo`, suben la versión y la fila nunca se borra', async () => {
    const { actor, sedeId } = await sembrar();
    const { usuarioId } = await servicio.crear(actor, {
      nombre: 'X',
      email: 'x@patitas.co',
      roles: ['CAJERO'],
      sedes: [sedeId],
    });
    await servicio.cambiarEstado(actor, usuarioId, { activo: false, version: 1 });
    expect(await admin.usuario.findUniqueOrThrow({ where: { id: usuarioId } })).toMatchObject({
      activo: false,
      version: 2,
      roles: ['CAJERO'],
    });
    await servicio.cambiarEstado(actor, usuarioId, { activo: true, version: 2 });
    expect((await admin.usuario.findUniqueOrThrow({ where: { id: usuarioId } })).activo).toBe(true);
  });

  it('restablecer contraseña: nuevo hash, debe cambiarla, limpia el bloqueo y deja la hora de la base', async () => {
    const { actor, sedeId, clinicaId } = await sembrar();
    const id = randomUUID();
    await admin.usuario.create({
      data: {
        id,
        clinicaId,
        email: 'u@patitas.co',
        nombre: 'U',
        contrasenaHash: 'viejo',
        debeCambiarContrasena: false,
        intentosFallidos: 5,
        bloqueadoHasta: new Date(Date.now() + 600_000),
        roles: ['CAJERO'],
        sedes: { create: [{ sedeId }] },
      },
    });
    const { contrasenaTemporal } = await servicio.restablecerContrasena(actor, id);
    const fila = await admin.usuario.findUniqueOrThrow({ where: { id } });
    expect(fila).toMatchObject({
      debeCambiarContrasena: true,
      intentosFallidos: 0,
      bloqueadoHasta: null,
      version: 2,
    });
    expect(await hasheador.comparar(contrasenaTemporal, fila.contrasenaHash)).toBe(true);
  });

  it('aislamiento: un administrador no ve, edita, desactiva ni restablece a los usuarios de otra clínica', async () => {
    const a = await sembrar();
    const b = await sembrar();
    const lista = await servicio.listar(a.actor, {}, { pagina: 1, tamanoPagina: 50 });
    expect(lista.items.map((u) => u.usuarioId)).toEqual([a.adminId]);

    const cuerpo = { nombre: 'X', roles: ['CAJERO'], sedes: [a.sedeId], version: 1 };
    await expect(servicio.editar(a.actor, b.adminId, cuerpo)).rejects.toMatchObject({
      codigo: 'USUARIO_NO_ENCONTRADO',
    });
    await expect(
      servicio.cambiarEstado(a.actor, b.adminId, { activo: false, version: 1 }),
    ).rejects.toMatchObject({ codigo: 'USUARIO_NO_ENCONTRADO' });
    await expect(servicio.restablecerContrasena(a.actor, b.adminId)).rejects.toMatchObject({
      codigo: 'USUARIO_NO_ENCONTRADO',
    });
    // Una sede de la otra clínica tampoco se puede asignar.
    await expect(
      servicio.crear(a.actor, {
        nombre: 'X',
        email: 'x@patitas.co',
        roles: ['CAJERO'],
        sedes: [b.sedeId],
      }),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
    expect(await admin.usuario.findUniqueOrThrow({ where: { id: b.adminId } })).toMatchObject({
      activo: true,
      version: 1,
    });
  });
});
