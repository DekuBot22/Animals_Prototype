// Feature M0-005
// Caso de uso «Consultar datos de plataforma» (S-M0-01) y el resumen de usuario, con puertos en
// memoria. Cada escenario de la spec lleva su nombre.
import { ConsultarDatosDePlataformaService } from '../../../src/application/services/usuarios/consultar-datos-de-plataforma.service';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { ResumenUsuario } from '../../../src/domain/model/usuarios/resumen-usuario';
import { Usuario } from '../../../src/domain/model/usuarios/usuario';
import { ClinicasMemoria, SedesMemoria } from '../../support/clinicas-memoria';
import { crearUsuarioDePrueba, UsuarioIdentidadMemoria } from '../../support/identidad-memoria';
import { UsuariosMemoria } from '../../support/usuarios-memoria';

function armar() {
  const identidad = new UsuarioIdentidadMemoria();
  const clinicas = new ClinicasMemoria(identidad);
  const sedes = new SedesMemoria(clinicas, identidad);
  const gestion = new UsuariosMemoria(identidad, clinicas);
  const servicio = new ConsultarDatosDePlataformaService(clinicas, sedes, gestion);

  const clinica = clinicas.agregarClinica({ nombre: 'Patitas', plan: 'PRO' });
  clinicas.agregarSedes(clinica.id, 2);
  const [sedeA, sedeB] = [...clinicas.sedes.keys()];
  const otra = clinicas.agregarClinica({ nombre: 'Otra' });
  clinicas.agregarSedes(otra.id, 1);
  const [sedeOtra] = [...clinicas.sedes.keys()].slice(2);

  const sembrar = (
    cambios: Partial<Parameters<typeof crearUsuarioDePrueba>[0]>,
    clinicaId = clinica.id,
  ) =>
    identidad.agregar(
      crearUsuarioDePrueba({
        email: `u${identidad.usuarios.size}@patitas.co`,
        nombre: `Usuario ${identidad.usuarios.size}`,
        clinica: { id: clinicaId, estado: 'ACTIVA', zonaHoraria: 'America/Bogota' },
        roles: ['RECEPCIONISTA'],
        sedes: [sedeA],
        ...cambios,
      }),
    );
  const actor = (cambios: Partial<UsuarioAutenticado> = {}): UsuarioAutenticado => ({
    usuarioId: 'u-admin',
    clinicaId: clinica.id,
    nombre: 'Ana',
    roles: ['ADMIN_CLINICA'],
    sedes: [sedeA],
    zonaHoraria: 'America/Bogota',
    ...cambios,
  });
  return { identidad, clinicas, servicio, clinica, otra, sedeA, sedeB, sedeOtra, sembrar, actor };
}

const nombres = (r: { items: Array<{ nombre: string }> }) => r.items.map((i) => i.nombre);

describe('US1 · Los módulos consultan el personal y las sedes (usuarios)', () => {
  it('Veterinarios de una sede: con tres veterinarios, dos en la sede A, devuelve los dos activos de la sede A', async () => {
    const { servicio, sembrar, actor, sedeA, sedeB } = armar();
    sembrar({
      nombre: 'Vet 1',
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-1',
      sedes: [sedeA],
    });
    sembrar({
      nombre: 'Vet 2',
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-2',
      sedes: [sedeA, sedeB],
    });
    sembrar({
      nombre: 'Vet 3',
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-3',
      sedes: [sedeB],
    });
    sembrar({ nombre: 'Cajero', roles: ['CAJERO'], sedes: [sedeA] });

    const r = await servicio.consultarUsuarios(actor(), { rol: 'VETERINARIO', sedeId: sedeA });
    expect(nombres(r)).toEqual(['Vet 1', 'Vet 2']);
    expect(r.items[1]).toMatchObject({
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-2',
      activo: true,
    });
    expect([...r.items[1].sedes].sort()).toEqual([sedeA, sedeB].sort());
  });

  it('Otra clínica: nunca devuelve usuarios de otra clínica, ni pidiendo su sede', async () => {
    const { servicio, sembrar, actor, otra, sedeOtra, sedeA } = armar();
    sembrar({ nombre: 'Mia', roles: ['VETERINARIO'], tarjetaProfesional: 'TP-1', sedes: [sedeA] });
    sembrar(
      { nombre: 'Ajena', roles: ['VETERINARIO'], tarjetaProfesional: 'TP-9', sedes: [sedeOtra] },
      otra.id,
    );

    expect(nombres(await servicio.consultarUsuarios(actor(), { rol: 'VETERINARIO' }))).toEqual([
      'Mia',
    ]);
    const conSedeAjena = await servicio.consultarUsuarios(actor(), {
      rol: 'VETERINARIO',
      sedeId: sedeOtra,
    });
    expect(conSedeAjena.items).toEqual([]);
  });

  it('Datos de la clínica: devuelve nombre comercial, razón social, NIT, zona horaria y plan de SU clínica', async () => {
    const { servicio, actor, clinica } = armar();
    expect(await servicio.consultarClinica(actor())).toEqual({
      clinicaId: clinica.id,
      nombreComercial: 'Patitas',
      razonSocial: 'Patitas SAS',
      nit: clinica.nit,
      zonaHoraria: 'America/Bogota',
      plan: 'PRO',
    });
  });

  it('Caso límite: sin rol (o con un rol que no existe) la consulta de usuarios se rechaza con DATOS_INVALIDOS', async () => {
    const { servicio, sembrar, actor } = armar();
    sembrar({ roles: ['VETERINARIO'], tarjetaProfesional: 'TP-1' });
    for (const rol of [undefined, '', '   ', 'DIOS', 'SUPERADMIN']) {
      await expect(servicio.consultarUsuarios(actor(), { rol })).rejects.toMatchObject({
        codigo: 'DATOS_INVALIDOS',
        http: 400,
        detalles: [{ campo: 'rol' }],
      });
    }
  });

  it('Caso límite: los usuarios inactivos solo aparecen si se piden expresamente (activo=false) y nunca mezclados', async () => {
    const { servicio, sembrar, actor } = armar();
    sembrar({ nombre: 'Activo', roles: ['VETERINARIO'], tarjetaProfesional: 'TP-1' });
    sembrar({
      nombre: 'Inactivo',
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-2',
      activo: false,
    });

    expect(nombres(await servicio.consultarUsuarios(actor(), { rol: 'VETERINARIO' }))).toEqual([
      'Activo',
    ]);
    expect(
      nombres(await servicio.consultarUsuarios(actor(), { rol: 'VETERINARIO', activo: true })),
    ).toEqual(['Activo']);
    expect(
      nombres(await servicio.consultarUsuarios(actor(), { rol: 'VETERINARIO', activo: false })),
    ).toEqual(['Inactivo']);
  });

  it('FR-003: un usuario con intentos fallidos y bloqueo sale solo con los campos del contrato', async () => {
    const { servicio, sembrar, actor } = armar();
    sembrar({
      roles: ['CAJERO'],
      contrasenaHash: 'hash-secreto',
      intentosFallidos: 4,
      bloqueadoHasta: new Date('2030-01-01T00:00:00Z'),
    });
    const [item] = (await servicio.consultarUsuarios(actor(), { rol: 'CAJERO' })).items;
    expect(Object.keys(item).sort()).toEqual([
      'activo',
      'email',
      'nombre',
      'roles',
      'sedes',
      'tarjetaProfesional',
      'usuarioId',
    ]);
    expect(JSON.stringify(item)).not.toMatch(/hash-secreto|intentos|bloque/i);
  });

  it('Un token sin clínica (superadministrador) responde PROHIBIDO en las tres consultas', async () => {
    const { servicio, actor } = armar();
    const superadmin = actor({ clinicaId: null, roles: ['SUPERADMIN'], sedes: [] });
    await expect(
      servicio.consultarUsuarios(superadmin, { rol: 'VETERINARIO' }),
    ).rejects.toMatchObject({
      codigo: 'PROHIBIDO',
      http: 403,
    });
    await expect(servicio.consultarSedes(superadmin, {})).rejects.toMatchObject({
      codigo: 'PROHIBIDO',
      http: 403,
    });
    await expect(servicio.consultarClinica(superadmin)).rejects.toMatchObject({
      codigo: 'PROHIBIDO',
      http: 403,
    });
  });
});

describe('US1 · Los módulos consultan el personal y las sedes (sedes)', () => {
  it('FR-002: devuelve las sedes de la clínica con teléfono nulo si no lo tienen, y texto vacío en lo que falta', async () => {
    const { servicio, actor, clinicas, sedeA, sedeB } = armar();
    const fila = clinicas.sedes.get(sedeA)!;
    clinicas.sedes.set(sedeA, {
      ...fila,
      nombre: 'Centro',
      ciudad: 'Santa Marta',
      direccion: 'Calle 1',
      telefono: '+57 605 4210001',
    });
    clinicas.sedes.set(sedeB, { ...clinicas.sedes.get(sedeB)!, nombre: 'Norte' });

    const r = await servicio.consultarSedes(actor(), {});
    expect(r.items).toEqual([
      {
        sedeId: sedeA,
        nombre: 'Centro',
        ciudad: 'Santa Marta',
        direccion: 'Calle 1',
        telefono: '+57 605 4210001',
        activa: true,
      },
      { sedeId: sedeB, nombre: 'Norte', ciudad: '', direccion: '', telefono: null, activa: true },
    ]);
  });

  it('el filtro activa separa activas e inactivas; sin filtro salen todas; nunca las de otra clínica', async () => {
    const { servicio, actor, clinicas, sedeB, sedeOtra } = armar();
    clinicas.sedes.set(sedeB, { ...clinicas.sedes.get(sedeB)!, activa: false });

    expect((await servicio.consultarSedes(actor(), {})).items).toHaveLength(2);
    expect((await servicio.consultarSedes(actor(), { activa: true })).items).toHaveLength(1);
    const inactivas = await servicio.consultarSedes(actor(), { activa: false });
    expect(inactivas.items.map((s) => s.sedeId)).toEqual([sedeB]);
    const todas = (await servicio.consultarSedes(actor(), {})).items.map((s) => s.sedeId);
    expect(todas).not.toContain(sedeOtra);
  });
});

describe('ResumenUsuario (dominio)', () => {
  const usuario = new Usuario({
    id: 'u-1',
    clinicaId: 'c-1',
    email: 'luis@patitas.co',
    nombre: 'Luis',
    roles: ['VETERINARIO'],
    sedes: ['s-1'],
    tarjetaProfesional: 'TP-1',
    activo: true,
    version: 7,
  });

  it('copia solo los campos del contrato: no lleva versión ni clínica ni nada de acceso', () => {
    const resumen = ResumenUsuario.desde(usuario);
    expect({ ...resumen }).toEqual({
      usuarioId: 'u-1',
      nombre: 'Luis',
      email: 'luis@patitas.co',
      roles: ['VETERINARIO'],
      sedes: ['s-1'],
      tarjetaProfesional: 'TP-1',
      activo: true,
    });
  });

  it('exige identidad y al menos un rol', () => {
    const base = { ...ResumenUsuario.desde(usuario) };
    expect(() => new ResumenUsuario({ ...base, roles: [] })).toThrow();
    expect(() => new ResumenUsuario({ ...base, usuarioId: ' ' })).toThrow();
  });
});
