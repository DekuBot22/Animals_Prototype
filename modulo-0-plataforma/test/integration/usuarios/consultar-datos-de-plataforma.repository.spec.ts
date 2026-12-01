// Feature M0-005
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// servicio S-M0-01 con su acceso a datos Prisma. Comprueba lo que los dobles en memoria no pueden:
// el filtro `roles: { has }` sobre `text[]`, el vínculo `usuario_sede`, el estado y, sobre todo, el
// aislamiento entre clínicas (NFR-002, SC-002). Se omite sin TEST_DATABASE_URL.
//
// `admin` siembra sin restricciones; `app` es el cliente de los adaptadores y lleva el verificador
// de aislamiento por `clinicaId`: si el acceso a datos consulta sin filtrar por clínica, falla.
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ConsultarDatosDePlataformaService } from '../../../src/application/services/usuarios/consultar-datos-de-plataforma.service';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaClinicaRepository } from '../../../src/infrastructure/adapters/out/persistence/clinicas/prisma-clinica.repository';
import { PrismaSedeRepository } from '../../../src/infrastructure/adapters/out/persistence/clinicas/prisma-sede.repository';
import { BUSQUEDAS_PREVIAS_A_LA_AUTENTICACION } from '../../../src/infrastructure/adapters/out/persistence/identidad/busquedas-previas-a-la-autenticacion';
import { PrismaUsuarioRepository } from '../../../src/infrastructure/adapters/out/persistence/usuarios/prisma-usuario.repository';
import { crearVerificadorFiltroClinica } from '../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

describeConBaseDeDatos('PostgreSQL: consultar datos de plataforma (M0-005)', () => {
  let admin: PrismaClient;
  let app: PrismaClient;
  let servicio: ConsultarDatosDePlataformaService;
  let contador = 0;

  const actorDe = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: randomUUID(),
    clinicaId,
    nombre: 'Ana',
    roles: ['ADMIN_CLINICA'],
    sedes: [],
    zonaHoraria: 'America/Bogota',
  });

  /** Una clínica con dos sedes (la B con teléfono) y veterinarios: 2 en la A, 1 en la B, 1 inactivo. */
  async function sembrar() {
    contador += 1;
    const clinicaId = randomUUID();
    const sedeA = randomUUID();
    const sedeB = randomUUID();
    await admin.clinica.create({
      data: {
        id: clinicaId,
        nombreComercial: `Patitas ${contador}`,
        razonSocial: `Patitas ${contador} SAS`,
        nit: `92000${contador}`,
        plan: 'PRO',
        estado: 'ACTIVA',
      },
    });
    await admin.sede.create({
      data: { id: sedeA, clinicaId, nombre: 'Sede A', ciudad: 'Santa Marta', direccion: 'Calle 1' },
    });
    await admin.sede.create({
      data: { id: sedeB, clinicaId, nombre: 'Sede B', telefono: '+57 605 4210001', activa: false },
    });
    const usuario = (nombre: string, roles: string[], sedes: string[], activo = true) =>
      admin.usuario.create({
        data: {
          id: randomUUID(),
          clinicaId,
          email: `${nombre.toLowerCase().replace(/\s/g, '')}${contador}@patitas.co`,
          nombre,
          contrasenaHash: 'hash-secreto',
          roles,
          tarjetaProfesional: roles.includes('VETERINARIO') ? 'TP-1' : null,
          activo,
          sedes: { create: sedes.map((sedeId) => ({ sedeId })) },
        },
      });
    await usuario('Vet 1', ['VETERINARIO'], [sedeA]);
    await usuario('Vet 2', ['VETERINARIO', 'CAJERO'], [sedeA, sedeB]);
    await usuario('Vet 3', ['VETERINARIO'], [sedeB]);
    await usuario('Vet 4 inactivo', ['VETERINARIO'], [sedeA], false);
    await usuario('Cajero', ['CAJERO'], [sedeA]);
    return { clinicaId, sedeA, sedeB, actor: actorDe(clinicaId) };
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
    servicio = new ConsultarDatosDePlataformaService(
      new PrismaClinicaRepository(app),
      new PrismaSedeRepository(app),
      new PrismaUsuarioRepository(app),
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

  it('Veterinarios de una sede: devuelve los activos de la sede A, con sus sedes y sin datos de acceso', async () => {
    const { actor, sedeA, sedeB } = await sembrar();
    const r = await servicio.consultarUsuarios(actor, { rol: 'VETERINARIO', sedeId: sedeA });
    expect(r.items.map((i) => i.nombre)).toEqual(['Vet 1', 'Vet 2']);
    expect([...r.items[1].sedes].sort()).toEqual([sedeA, sedeB].sort());
    expect(r.items[1].roles.sort()).toEqual(['CAJERO', 'VETERINARIO']);
    expect(JSON.stringify(r)).not.toMatch(/hash-secreto|contrasena|intentos|bloque/i);
  });

  it('los inactivos solo salen con activo=false, y el rol filtra sobre el arreglo de roles', async () => {
    const { actor } = await sembrar();
    const activos = await servicio.consultarUsuarios(actor, { rol: 'VETERINARIO' });
    expect(activos.items.map((i) => i.nombre)).toEqual(['Vet 1', 'Vet 2', 'Vet 3']);
    const inactivos = await servicio.consultarUsuarios(actor, {
      rol: 'VETERINARIO',
      activo: false,
    });
    expect(inactivos.items.map((i) => i.nombre)).toEqual(['Vet 4 inactivo']);
    const cajeros = await servicio.consultarUsuarios(actor, { rol: 'CAJERO' });
    expect(cajeros.items.map((i) => i.nombre)).toEqual(['Cajero', 'Vet 2']);
  });

  it('Otra clínica (SC-002): nunca devuelve usuarios, sedes ni datos de otra clínica, ni pidiendo su sede', async () => {
    const x = await sembrar();
    const y = await sembrar();

    const deX = await servicio.consultarUsuarios(x.actor, { rol: 'VETERINARIO' });
    expect(deX.items).toHaveLength(3);
    const ajena = await servicio.consultarUsuarios(x.actor, {
      rol: 'VETERINARIO',
      sedeId: y.sedeA,
    });
    expect(ajena.items).toEqual([]);

    const sedesX = (await servicio.consultarSedes(x.actor, {})).items.map((s) => s.sedeId);
    expect(sedesX.sort()).toEqual([x.sedeA, x.sedeB].sort());
    expect((await servicio.consultarClinica(y.actor)).clinicaId).toBe(y.clinicaId);
  });

  it('Sedes: ciudad y dirección sin dato salen vacías, el teléfono nulo, y activa filtra', async () => {
    const { actor, sedeA, sedeB } = await sembrar();
    const todas = await servicio.consultarSedes(actor, {});
    expect(todas.items).toEqual([
      {
        sedeId: sedeA,
        nombre: 'Sede A',
        ciudad: 'Santa Marta',
        direccion: 'Calle 1',
        telefono: null,
        activa: true,
      },
      {
        sedeId: sedeB,
        nombre: 'Sede B',
        ciudad: '',
        direccion: '',
        telefono: '+57 605 4210001',
        activa: false,
      },
    ]);
    expect(
      (await servicio.consultarSedes(actor, { activa: true })).items.map((s) => s.sedeId),
    ).toEqual([sedeA]);
  });

  it('Datos de la clínica: nombre comercial, razón social, NIT, zona horaria y plan', async () => {
    const { actor, clinicaId } = await sembrar();
    expect(await servicio.consultarClinica(actor)).toMatchObject({
      clinicaId,
      nombreComercial: expect.stringMatching(/^Patitas/),
      razonSocial: expect.stringMatching(/SAS$/),
      plan: 'PRO',
    });
  });
});
