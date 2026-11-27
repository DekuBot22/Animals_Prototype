// Feature M0-001
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): los
// adaptadores Prisma de identidad, el bloqueo FOR UPDATE, el canje atómico de códigos, el
// aislamiento entre clínicas y las restricciones de la migración. Se omite sin TEST_DATABASE_URL.
//
// Dos clientes: `admin` siembra y comprueba sin restricciones; `app` es el de los adaptadores y
// lleva el verificador de aislamiento por `clinicaId`: si un adaptador consulta sin filtrar por
// clínica (fuera de las búsquedas previas a la autenticación declaradas), la prueba falla.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcrypt';
import { IniciarSesionService } from '../../../src/application/services/identidad/iniciar-sesion.service';
import { CodigoAutorizacion } from '../../../src/domain/model/identidad/codigo-autorizacion';
import { SesionNavegador } from '../../../src/domain/model/identidad/sesion-navegador';
import { BUSQUEDAS_PREVIAS_A_LA_AUTENTICACION } from '../../../src/infrastructure/adapters/out/persistence/identidad/busquedas-previas-a-la-autenticacion';
import { PrismaCodigoAutorizacionRepository } from '../../../src/infrastructure/adapters/out/persistence/identidad/prisma-codigo-autorizacion.repository';
import { PrismaSesionSsoRepository } from '../../../src/infrastructure/adapters/out/persistence/identidad/prisma-sesion-sso.repository';
import { PrismaUsuarioIdentidadRepository } from '../../../src/infrastructure/adapters/out/persistence/identidad/prisma-usuario-identidad.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { GeneradorSecretosCrypto } from '../../../src/infrastructure/adapters/out/security/generador-secretos-crypto';
import { RelojSistema } from '../../../src/infrastructure/adapters/out/sistema/reloj-sistema';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import {
  crearUsuarioDePrueba,
  EmisorTokenFalso,
  HasheadorFalso,
} from '../../support/identidad-memoria';

const CLINICA_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CLINICA_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SEDE_A1 = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const SEDE_A2 = 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2';
const USUARIO_A = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';
const USUARIO_B = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';
const SUPERADMIN = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0';

describeConBaseDeDatos('PostgreSQL: identidad (M0-001)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let usuarios: PrismaUsuarioIdentidadRepository;
  let sesiones: PrismaSesionSsoRepository;
  let codigos: PrismaCodigoAutorizacionRepository;
  let transaccion: TransaccionPrisma;
  const secretos = new GeneradorSecretosCrypto();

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
    usuarios = new PrismaUsuarioIdentidadRepository(app);
    sesiones = new PrismaSesionSsoRepository(app);
    codigos = new PrismaCodigoAutorizacionRepository(app);
    transaccion = new TransaccionPrisma(app);
  });

  afterAll(async () => {
    await admin.$disconnect();
    await app.$disconnect();
  });

  beforeEach(async () => {
    await admin.$executeRawUnsafe(
      'TRUNCATE codigo_autorizacion, sesion_sso, usuario_sede, usuario, sede, clinica CASCADE',
    );
    const hashDePrueba = await hash('Contrasena123', 4);
    await admin.clinica.createMany({
      data: [
        {
          id: CLINICA_A,
          nombreComercial: 'Patitas',
          razonSocial: 'Patitas SAS',
          nit: '9001',
          plan: 'BASICO',
          estado: 'ACTIVA',
        },
        {
          id: CLINICA_B,
          nombreComercial: 'Huellas',
          razonSocial: 'Huellas SAS',
          nit: '9002',
          plan: 'PRO',
          estado: 'SUSPENDIDA',
          zonaHoraria: 'America/Mexico_City',
        },
      ],
    });
    await admin.sede.createMany({
      data: [
        { id: SEDE_A1, clinicaId: CLINICA_A, nombre: 'Centro' },
        { id: SEDE_A2, clinicaId: CLINICA_A, nombre: 'Norte', activa: false },
      ],
    });
    await admin.usuario.createMany({
      data: [
        {
          id: USUARIO_A,
          clinicaId: CLINICA_A,
          email: 'ana@patitas.co',
          nombre: 'Ana',
          contrasenaHash: hashDePrueba,
          roles: ['ADMIN_CLINICA'],
        },
        {
          id: USUARIO_B,
          clinicaId: CLINICA_B,
          email: 'beto@huellas.co',
          nombre: 'Beto',
          contrasenaHash: hashDePrueba,
          roles: ['CAJERO'],
        },
        {
          id: SUPERADMIN,
          clinicaId: null,
          email: 'super@ejemplo.test',
          nombre: 'Super',
          contrasenaHash: hashDePrueba,
          roles: ['SUPERADMIN'],
        },
      ],
    });
    await admin.usuarioSede.createMany({
      data: [
        { usuarioId: USUARIO_A, sedeId: SEDE_A1 },
        { usuarioId: USUARIO_A, sedeId: SEDE_A2 },
      ],
    });
  });

  describe('acceso a datos de usuario', () => {
    it('bloquearPorEmail devuelve el usuario con su clínica y solo sus sedes activas', async () => {
      const usuario = await transaccion.ejecutar((tx) =>
        usuarios.bloquearPorEmail('ana@patitas.co', tx),
      );
      expect(usuario).toMatchObject({
        id: USUARIO_A,
        clinicaId: CLINICA_A,
        roles: ['ADMIN_CLINICA'],
        sedes: [SEDE_A1],
        zonaHoraria: 'America/Bogota',
      });
      expect(usuario?.clinica?.estado).toBe('ACTIVA');
      expect(
        await transaccion.ejecutar((tx) => usuarios.bloquearPorEmail('nadie@x.co', tx)),
      ).toBeNull();
    });

    it('el superadministrador no tiene clínica ni sedes', async () => {
      const usuario = await transaccion.ejecutar((tx) =>
        usuarios.bloquearPorEmail('super@ejemplo.test', tx),
      );
      expect(usuario).toMatchObject({ clinicaId: null, sedes: [], esSuperadmin: true });
    });

    it('aislamiento: buscarPorId solo encuentra al usuario dentro de su clínica', async () => {
      expect(await usuarios.buscarPorId(USUARIO_A, CLINICA_A)).not.toBeNull();
      expect(await usuarios.buscarPorId(USUARIO_A, CLINICA_B)).toBeNull();
      expect(await usuarios.buscarPorId(USUARIO_A, null)).toBeNull();
      expect(await usuarios.buscarPorId(SUPERADMIN, null)).not.toBeNull();
      expect(await usuarios.buscarPorId(SUPERADMIN, CLINICA_A)).toBeNull();
    });

    it('aislamiento: guardar intentos o contraseña con otra clínica no modifica al usuario', async () => {
      // Un usuario con el id de Ana pero la clínica de Beto: ninguna fila coincide.
      const suplantada = crearUsuarioDePrueba({
        id: USUARIO_A,
        clinica: { id: CLINICA_B, estado: 'ACTIVA', zonaHoraria: 'America/Bogota' },
      });
      await transaccion.ejecutar(async (tx) => {
        await usuarios.guardarIntentos(suplantada.conIntentoFallido(new Date()), tx);
        await usuarios.guardarContrasena(suplantada.conContrasena('hash-ajeno'), tx);
      });
      const fila = await admin.usuario.findUniqueOrThrow({ where: { id: USUARIO_A } });
      expect(fila.intentosFallidos).toBe(0);
      expect(fila.contrasenaHash).not.toBe('hash-ajeno');
    });

    it('guardarContrasena cambia el hash, apaga la bandera y sube la versión', async () => {
      const ana = (await usuarios.buscarPorId(USUARIO_A, CLINICA_A))!;
      await transaccion.ejecutar((tx) =>
        usuarios.guardarContrasena(ana.conContrasena('nuevo-hash'), tx),
      );
      const fila = await admin.usuario.findUniqueOrThrow({ where: { id: USUARIO_A } });
      expect(fila).toMatchObject({
        contrasenaHash: 'nuevo-hash',
        debeCambiarContrasena: false,
        version: 2,
      });
    });
  });

  describe('iniciar sesión con la base real', () => {
    function servicio(hasheador = new HasheadorFalso()) {
      return new IniciarSesionService(
        transaccion,
        usuarios,
        sesiones,
        {
          hashear: (c) => hasheador.hashear(c),
          comparar: async (c, h) => (await import('bcrypt')).compare(c, h),
          compararConHashFalso: async () => undefined,
        },
        new EmisorTokenFalso(),
        secretos,
        new RelojSistema(),
      );
    }

    it('crea la sesión de navegador y guarda quién es y su clínica', async () => {
      const r = await servicio().ejecutar({
        email: 'ANA@patitas.co ',
        contrasena: 'Contrasena123',
      });
      const fila = await admin.sesionSso.findUniqueOrThrow({ where: { id: r.sesionNavegador.id } });
      expect(fila).toMatchObject({ usuarioId: USUARIO_A, clinicaId: CLINICA_A, revocadaEn: null });
      expect(fila.expiraEn.getTime() - fila.creadaEn.getTime()).toBeGreaterThanOrEqual(
        8 * 3_600_000 - 1000,
      );
    });

    it('un fallo de contraseña persiste el intento (no se revierte con el error)', async () => {
      await expect(
        servicio().ejecutar({ email: 'ana@patitas.co', contrasena: 'incorrecta1' }),
      ).rejects.toMatchObject({ codigo: 'CREDENCIALES_INVALIDAS' });
      const fila = await admin.usuario.findUniqueOrThrow({ where: { id: USUARIO_A } });
      expect(fila.intentosFallidos).toBe(1);
    });

    it('cinco intentos fallidos simultáneos no pierden ningún conteo (SELECT … FOR UPDATE) y bloquean', async () => {
      const resultados = await Promise.allSettled(
        Array.from({ length: 5 }, () =>
          servicio().ejecutar({ email: 'ana@patitas.co', contrasena: 'incorrecta1' }),
        ),
      );
      expect(resultados.every((r) => r.status === 'rejected')).toBe(true);
      const fila = await admin.usuario.findUniqueOrThrow({ where: { id: USUARIO_A } });
      expect(fila.intentosFallidos).toBe(5);
      expect(fila.bloqueadoHasta).not.toBeNull();
      await expect(
        servicio().ejecutar({ email: 'ana@patitas.co', contrasena: 'Contrasena123' }),
      ).rejects.toMatchObject({ codigo: 'USUARIO_BLOQUEADO' });
    });

    it('un usuario de clínica suspendida no inicia sesión', async () => {
      await expect(
        servicio().ejecutar({ email: 'beto@huellas.co', contrasena: 'Contrasena123' }),
      ).rejects.toMatchObject({ codigo: 'CLINICA_SUSPENDIDA' });
    });
  });

  describe('sesión de navegador', () => {
    it('crear, buscar y revocar; revocar exige la misma clínica y el mismo usuario', async () => {
      const sesion = SesionNavegador.crear(randomUUID(), USUARIO_A, CLINICA_A, new Date());
      await sesiones.crear(sesion);
      expect((await sesiones.buscarPorId(sesion.id))?.estaVigente(new Date())).toBe(true);

      expect(await sesiones.revocar(sesion.id, USUARIO_A, CLINICA_B, new Date())).toBe(false);
      expect(await sesiones.revocar(sesion.id, USUARIO_B, CLINICA_A, new Date())).toBe(false);
      expect((await sesiones.buscarPorId(sesion.id))?.estaVigente(new Date())).toBe(true);

      expect(await sesiones.revocar(sesion.id, USUARIO_A, CLINICA_A, new Date())).toBe(true);
      expect((await sesiones.buscarPorId(sesion.id))?.estaVigente(new Date())).toBe(false);
      expect(await sesiones.revocar(sesion.id, USUARIO_A, CLINICA_A, new Date())).toBe(false);
    });

    it('el superadministrador (sin clínica) puede tener y revocar su sesión', async () => {
      const sesion = SesionNavegador.crear(randomUUID(), SUPERADMIN, null, new Date());
      await sesiones.crear(sesion);
      expect(await sesiones.revocar(sesion.id, SUPERADMIN, null, new Date())).toBe(true);
    });

    it('un id de cookie que no es uuid no llega a la base: no existe', async () => {
      expect(await sesiones.buscarPorId("x'; DROP TABLE usuario; --")).toBeNull();
      expect(await sesiones.revocar('no-es-uuid', USUARIO_A, CLINICA_A, new Date())).toBe(false);
    });
  });

  describe('código de autorización', () => {
    const nuevo = (ahora = new Date(), hash = secretos.hashear(randomUUID())) =>
      CodigoAutorizacion.crear(hash, USUARIO_A, CLINICA_A, 'http://localhost:5171/', ahora);

    it('se consume una sola vez, devolviendo a quién pertenece', async () => {
      const codigo = nuevo();
      await codigos.crear(codigo);
      const primero = await codigos.consumir(codigo.codigoHash, new Date());
      expect(primero).toMatchObject({ usuarioId: USUARIO_A, clinicaId: CLINICA_A });
      expect(await codigos.consumir(codigo.codigoHash, new Date())).toBeNull();
    });

    it('dos canjes simultáneos: solo uno gana', async () => {
      const codigo = nuevo();
      await codigos.crear(codigo);
      const resultados = await Promise.all([
        codigos.consumir(codigo.codigoHash, new Date()),
        codigos.consumir(codigo.codigoHash, new Date()),
      ]);
      expect(resultados.filter((r) => r !== null)).toHaveLength(1);
    });

    it('un código vencido o inexistente no se consume', async () => {
      const vencido = nuevo(new Date(Date.now() - 61_000));
      await codigos.crear(vencido);
      expect(await codigos.consumir(vencido.codigoHash, new Date())).toBeNull();
      expect(await codigos.consumir('f'.repeat(64), new Date())).toBeNull();
    });

    it('solo se guarda el hash de 64 caracteres (la migración lo exige)', async () => {
      await expect(codigos.crear(nuevo(new Date(), 'corto'))).rejects.toThrow();
    });
  });

  describe('restricciones de la migración', () => {
    const base = {
      nombre: 'X',
      contrasenaHash: 'h',
    };

    it('el correo es único y se guarda normalizado (minúsculas, sin espacios)', async () => {
      await expect(
        admin.usuario.create({
          data: {
            id: randomUUID(),
            clinicaId: CLINICA_A,
            email: 'ana@patitas.co',
            roles: ['CAJERO'],
            ...base,
          },
        }),
      ).rejects.toThrow();
      await expect(
        admin.usuario.create({
          data: {
            id: randomUUID(),
            clinicaId: CLINICA_A,
            email: 'Otro@Patitas.co',
            roles: ['CAJERO'],
            ...base,
          },
        }),
      ).rejects.toThrow();
    });

    it('los roles deben ser de la lista y al menos uno', async () => {
      await expect(
        admin.usuario.create({
          data: {
            id: randomUUID(),
            clinicaId: CLINICA_A,
            email: 'a@a.co',
            roles: ['INVENTADO'],
            ...base,
          },
        }),
      ).rejects.toThrow();
      await expect(
        admin.usuario.create({
          data: { id: randomUUID(), clinicaId: CLINICA_A, email: 'b@a.co', roles: [], ...base },
        }),
      ).rejects.toThrow();
    });

    it('solo el SUPERADMIN puede no tener clínica', async () => {
      await expect(
        admin.usuario.create({
          data: { id: randomUUID(), clinicaId: null, email: 'c@a.co', roles: ['CAJERO'], ...base },
        }),
      ).rejects.toThrow();
    });

    it('un VETERINARIO exige tarjeta profesional', async () => {
      await expect(
        admin.usuario.create({
          data: {
            id: randomUUID(),
            clinicaId: CLINICA_A,
            email: 'd@a.co',
            roles: ['VETERINARIO'],
            ...base,
          },
        }),
      ).rejects.toThrow();
      await admin.usuario.create({
        data: {
          id: randomUUID(),
          clinicaId: CLINICA_A,
          email: 'e@a.co',
          roles: ['VETERINARIO'],
          tarjetaProfesional: 'TP-1',
          ...base,
        },
      });
    });

    it('el nombre de la sede es único por clínica sin distinguir mayúsculas, pero no entre clínicas', async () => {
      await expect(
        admin.sede.create({ data: { id: randomUUID(), clinicaId: CLINICA_A, nombre: 'CENTRO' } }),
      ).rejects.toThrow();
      await admin.sede.create({
        data: { id: randomUUID(), clinicaId: CLINICA_B, nombre: 'Centro' },
      });
    });

    it('plan y estado de la clínica solo admiten los valores del plan', async () => {
      await expect(
        admin.clinica.create({
          data: {
            id: randomUUID(),
            nombreComercial: 'X',
            razonSocial: 'X',
            nit: '9',
            plan: 'GRATIS',
            estado: 'ACTIVA',
          },
        }),
      ).rejects.toThrow();
    });
  });
});
