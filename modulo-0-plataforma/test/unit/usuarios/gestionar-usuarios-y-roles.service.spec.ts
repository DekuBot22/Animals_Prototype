// Feature M0-004
// Caso de uso «Gestionar usuarios y roles» con puertos en memoria. Cada escenario de la spec lleva
// su nombre.
import { GestionarUsuariosYRolesService } from '../../../src/application/services/usuarios/gestionar-usuarios-y-roles.service';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import {
  ClinicasMemoria,
  GeneradorContrasenaTemporalFalso,
  SedesMemoria,
} from '../../support/clinicas-memoria';
import { TransaccionMemoria } from '../../support/dobles';
import {
  crearUsuarioDePrueba,
  GeneradorSecretosFalso,
  HasheadorFalso,
  UsuarioIdentidadMemoria,
} from '../../support/identidad-memoria';
import { UsuariosMemoria } from '../../support/usuarios-memoria';

const ADMIN_ID = '77777777-7777-4777-8777-777777777777';
const MENSAJE_LIMITE = 'El plan de la clínica no permite más sedes o usuarios.';

function armar(plan: 'BASICO' | 'PRO' = 'PRO', zonaHoraria = 'America/Bogota') {
  const identidad = new UsuarioIdentidadMemoria();
  const clinicas = new ClinicasMemoria(identidad);
  const sedes = new SedesMemoria(clinicas, identidad);
  const gestion = new UsuariosMemoria(identidad, clinicas);
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(identidad);
  transaccion.registrar(clinicas);
  transaccion.registrar(gestion);
  const clinica = clinicas.agregarClinica({ plan, zonaHoraria });
  clinicas.agregarSedes(clinica.id, 2);
  const [sede1, sede2] = [...clinicas.sedes.keys()];
  const hasheador = new HasheadorFalso();
  const temporales = new GeneradorContrasenaTemporalFalso();
  const servicio = new GestionarUsuariosYRolesService(
    transaccion,
    clinicas,
    sedes,
    gestion,
    hasheador,
    new GeneradorSecretosFalso(),
    temporales,
  );
  const actor: UsuarioAutenticado = {
    usuarioId: ADMIN_ID,
    clinicaId: clinica.id,
    nombre: 'Ana',
    roles: ['ADMIN_CLINICA'],
    sedes: [sede1],
    zonaHoraria,
  };
  const sembrar = (
    cambios: Partial<Parameters<typeof crearUsuarioDePrueba>[0]> = {},
    clinicaId = clinica.id,
  ) =>
    identidad.agregar(
      crearUsuarioDePrueba({
        email: `u${identidad.usuarios.size}@patitas.co`,
        nombre: `Usuario ${identidad.usuarios.size}`,
        clinica: { id: clinicaId, estado: 'ACTIVA', zonaHoraria },
        roles: ['RECEPCIONISTA'],
        sedes: [sede1],
        ...cambios,
      }),
    );
  // El administrador que ejecuta las pruebas existe de verdad en la clínica.
  sembrar({ id: ADMIN_ID, email: 'ana@patitas.co', nombre: 'Ana', roles: ['ADMIN_CLINICA'] });
  return {
    identidad,
    clinicas,
    sedes,
    gestion,
    transaccion,
    clinica,
    actor,
    servicio,
    sembrar,
    hasheador,
    sede1,
    sede2,
  };
}

const activos = (identidad: UsuarioIdentidadMemoria, clinicaId: string) =>
  [...identidad.usuarios.values()].filter((u) => u.clinicaId === clinicaId && u.activo).length;

describe('US1 · Crear usuarios', () => {
  it('Crear veterinario: queda activo con contraseña temporal (solo su hash se guarda) y aparece en la lista de veterinarios', async () => {
    const { servicio, actor, identidad, gestion, sede1, hasheador } = armar('BASICO');
    const r = await servicio.crear(actor, {
      nombre: ' Luis Gómez ',
      email: ' Luis@Patitas.CO ',
      roles: ['VETERINARIO'],
      sedes: [sede1],
      tarjetaProfesional: 'TP-123',
    });

    expect(r.contrasenaTemporal).toMatch(/^Temporal/);
    const guardado = identidad.actual(r.usuarioId);
    expect(guardado).toMatchObject({
      email: 'luis@patitas.co', // normalizarEmail (nota de M0-001)
      nombre: 'Luis Gómez',
      activo: true,
      debeCambiarContrasena: true,
      tarjetaProfesional: 'TP-123',
      roles: ['VETERINARIO'],
    });
    expect(guardado.contrasenaHash).toBe(`hash:${r.contrasenaTemporal}`);
    expect(hasheador.comparaciones).toEqual([]);
    expect(gestion.autoresDe(r.usuarioId)).toEqual({
      creadoPor: ADMIN_ID,
      actualizadoPor: ADMIN_ID,
    });

    const lista = await servicio.listar(
      actor,
      { rol: 'VETERINARIO' },
      { pagina: 1, tamanoPagina: 20 },
    );
    expect(lista.items).toMatchObject([
      { usuarioId: r.usuarioId, tarjetaProfesional: 'TP-123', activo: true, version: 1 },
    ]);
    expect(lista.items[0].actualizadoEn).toMatch(/-05:00$/);
  });

  it('Límite de usuarios del plan: con Básico y 10 usuarios activos, crear uno más lanza LIMITE_PLAN_ALCANZADO y no guarda nada', async () => {
    const { servicio, actor, identidad, clinica, sembrar, sede1 } = armar('BASICO');
    for (let i = 0; i < 9; i += 1) sembrar(); // 9 + el administrador = 10
    expect(activos(identidad, clinica.id)).toBe(10);

    await expect(
      servicio.crear(actor, {
        nombre: 'Uno más',
        email: 'mas@patitas.co',
        roles: ['CAJERO'],
        sedes: [sede1],
      }),
    ).rejects.toMatchObject({
      codigo: 'LIMITE_PLAN_ALCANZADO',
      http: 409,
      message: MENSAJE_LIMITE,
    });
    expect(activos(identidad, clinica.id)).toBe(10);
  });

  it('el límite cuenta usuarios ACTIVOS: con uno inactivo todavía cabe uno nuevo (nota de M0-002)', async () => {
    const { servicio, actor, identidad, clinica, sembrar, sede1 } = armar('BASICO');
    for (let i = 0; i < 8; i += 1) sembrar();
    sembrar({ activo: false });
    expect(activos(identidad, clinica.id)).toBe(9);
    await expect(
      servicio.crear(actor, {
        nombre: 'Nuevo',
        email: 'nuevo@patitas.co',
        roles: ['CAJERO'],
        sedes: [sede1],
      }),
    ).resolves.toMatchObject({ usuarioId: expect.any(String) });
  });

  it('Veterinario sin tarjeta: lanza TARJETA_PROFESIONAL_REQUERIDA y no guarda nada', async () => {
    const { servicio, actor, identidad, sede1, clinica } = armar();
    const antes = identidad.usuarios.size;
    await expect(
      servicio.crear(actor, {
        nombre: 'Luis',
        email: 'luis@patitas.co',
        roles: ['VETERINARIO'],
        sedes: [sede1],
      }),
    ).rejects.toMatchObject({ codigo: 'TARJETA_PROFESIONAL_REQUERIDA', http: 400 });
    expect(identidad.usuarios.size).toBe(antes);
    expect(activos(identidad, clinica.id)).toBe(1);
  });

  it('Varios roles: recepcionista y cajero en la misma persona', async () => {
    const { servicio, actor, identidad, sede1 } = armar();
    const r = await servicio.crear(actor, {
      nombre: 'Marta',
      email: 'marta@patitas.co',
      roles: ['RECEPCIONISTA', 'CAJERO'],
      sedes: [sede1],
    });
    expect(identidad.actual(r.usuarioId).roles).toEqual(['RECEPCIONISTA', 'CAJERO']);
  });
});

describe('US1 · Editar usuarios', () => {
  it('FR-001: editar cambia nombre, roles, sedes y tarjeta, sube la versión y deja quién y cuándo', async () => {
    const { servicio, actor, sembrar, gestion, sede1, sede2 } = armar();
    const u = sembrar({ roles: ['RECEPCIONISTA'] });
    const r = await servicio.editar(actor, u.id, {
      nombre: ' Ana María ',
      roles: ['VETERINARIO', 'CAJERO'],
      sedes: [sede1, sede2],
      tarjetaProfesional: 'TP-9',
      version: 1,
    });
    expect(r).toMatchObject({
      usuarioId: u.id,
      nombre: 'Ana María',
      roles: ['VETERINARIO', 'CAJERO'],
      sedes: [sede1, sede2].sort(),
      tarjetaProfesional: 'TP-9',
      version: 2,
      activo: true,
    });
    expect(r.email).toBe(u.email);
    expect(gestion.autoresDe(u.id).actualizadoPor).toBe(ADMIN_ID);
  });

  it('un veterinario editado sin tarjeta lanza TARJETA_PROFESIONAL_REQUERIDA y no cambia nada', async () => {
    const { servicio, actor, sembrar, identidad, sede1 } = armar();
    const u = sembrar();
    await expect(
      servicio.editar(actor, u.id, {
        nombre: 'X',
        roles: ['VETERINARIO'],
        sedes: [sede1],
        version: 1,
      }),
    ).rejects.toMatchObject({ codigo: 'TARJETA_PROFESIONAL_REQUERIDA' });
    expect(identidad.actual(u.id).roles).toEqual(['RECEPCIONISTA']);
  });

  it('VERSION_EN_CONFLICTO: con una versión vieja, o si otra persona se adelanta al guardar', async () => {
    const { servicio, actor, sembrar, gestion, sede1 } = armar();
    const u = sembrar();
    const cuerpo = { nombre: 'X', roles: ['CAJERO'], sedes: [sede1] };
    await expect(servicio.editar(actor, u.id, { ...cuerpo, version: 7 })).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
    gestion.conflictosPendientes = 1;
    await expect(servicio.editar(actor, u.id, { ...cuerpo, version: 1 })).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
  });

  it('USUARIO_NO_ENCONTRADO: un usuario de otra clínica no existe para este administrador (NFR-001)', async () => {
    const { servicio, actor, clinicas, sembrar, sede1 } = armar();
    const otra = clinicas.agregarClinica({ nombre: 'Otra' });
    const ajeno = sembrar({}, otra.id);
    const cuerpo = { nombre: 'X', roles: ['CAJERO'], sedes: [sede1], version: 1 };
    await expect(servicio.editar(actor, ajeno.id, cuerpo)).rejects.toMatchObject({
      codigo: 'USUARIO_NO_ENCONTRADO',
      http: 404,
      message: 'El usuario no existe en la clínica.',
    });
    await expect(
      servicio.cambiarEstado(actor, ajeno.id, { activo: false, version: 1 }),
    ).rejects.toMatchObject({
      codigo: 'USUARIO_NO_ENCONTRADO',
    });
    await expect(servicio.restablecerContrasena(actor, ajeno.id)).rejects.toMatchObject({
      codigo: 'USUARIO_NO_ENCONTRADO',
    });
    const lista = await servicio.listar(actor, {}, { pagina: 1, tamanoPagina: 50 });
    expect(lista.items.some((i) => i.usuarioId === ajeno.id)).toBe(false);
  });

  it('un token sin clínica (superadministrador) recibe PROHIBIDO', async () => {
    const { servicio } = armar();
    const sin: UsuarioAutenticado = {
      usuarioId: ADMIN_ID,
      clinicaId: null,
      nombre: 'Root',
      roles: ['SUPERADMIN'],
      sedes: [],
      zonaHoraria: 'America/Bogota',
    };
    await expect(servicio.listar(sin, {}, { pagina: 1, tamanoPagina: 20 })).rejects.toMatchObject({
      codigo: 'PROHIBIDO',
    });
  });
});

describe('Casos límite', () => {
  it('El correo es único en toda la plataforma: otro usuario, de cualquier clínica, lo bloquea (también con otras mayúsculas)', async () => {
    const { servicio, actor, clinicas, sembrar, identidad, sede1 } = armar();
    const otra = clinicas.agregarClinica({ nombre: 'Otra' });
    sembrar({ email: 'repetido@otra.co' }, otra.id);
    const antes = identidad.usuarios.size;
    await expect(
      servicio.crear(actor, {
        nombre: 'X',
        email: ' REPETIDO@otra.co ',
        roles: ['CAJERO'],
        sedes: [sede1],
      }),
    ).rejects.toMatchObject({
      codigo: 'EMAIL_DUPLICADO',
      http: 409,
      message: 'Ya existe un usuario con ese correo.',
    });
    expect(identidad.usuarios.size).toBe(antes);
  });

  it('EMAIL_DUPLICADO también si la base lo rechaza en una carrera entre dos altas', async () => {
    const { servicio, actor, gestion, sede1 } = armar();
    gestion.duplicadoDeLaBase = true;
    await expect(
      servicio.crear(actor, {
        nombre: 'X',
        email: 'nuevo@patitas.co',
        roles: ['CAJERO'],
        sedes: [sede1],
      }),
    ).rejects.toMatchObject({ codigo: 'EMAIL_DUPLICADO' });
  });

  it('Un usuario necesita al menos un rol y al menos una sede activa', async () => {
    const { servicio, actor, clinicas, sede1 } = armar();
    const base = { nombre: 'X', email: 'x@patitas.co', roles: ['CAJERO'], sedes: [sede1] };
    await expect(servicio.crear(actor, { ...base, roles: [] })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
    });
    await expect(servicio.crear(actor, { ...base, roles: ['SUPERADMIN'] })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
    });
    await expect(servicio.crear(actor, { ...base, sedes: [] })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
    });
    // Una sede inactiva no cuenta: SEDE_INACTIVA.
    clinicas.agregarSedes(actor.clinicaId!, 1, false);
    const inactiva = [...clinicas.sedes.values()].find((s) => !s.activa)!.id;
    await expect(servicio.crear(actor, { ...base, sedes: [inactiva] })).rejects.toMatchObject({
      codigo: 'SEDE_INACTIVA',
      http: 409,
      message: 'No se puede asignar una sede inactiva.',
    });
    await expect(
      servicio.crear(actor, { ...base, sedes: [sede1, inactiva] }),
    ).rejects.toMatchObject({ codigo: 'SEDE_INACTIVA' });
  });

  it('una sede de otra clínica o inexistente es DATOS_INVALIDOS (campo sedes), no se asigna', async () => {
    const { servicio, actor, clinicas } = armar();
    const otra = clinicas.agregarClinica({ nombre: 'Otra' });
    clinicas.agregarSedes(otra.id, 1);
    const ajena = [...clinicas.sedes.values()].find((s) => s.clinicaId === otra.id)!.id;
    await expect(
      servicio.crear(actor, {
        nombre: 'X',
        email: 'x@patitas.co',
        roles: ['CAJERO'],
        sedes: [ajena],
      }),
    ).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'sedes', problema: expect.any(String) }],
    });
  });

  it('al editar, una sede inactiva que el usuario ya tenía puede quedarse, pero debe haber otra activa', async () => {
    const { servicio, actor, clinicas, sembrar, sede1 } = armar();
    clinicas.agregarSedes(actor.clinicaId!, 1, false);
    const inactiva = [...clinicas.sedes.values()].find((s) => !s.activa)!.id;
    const u = sembrar({ sedes: [sede1, inactiva] });
    await expect(
      servicio.editar(actor, u.id, {
        nombre: 'X',
        roles: ['CAJERO'],
        sedes: [sede1, inactiva],
        version: 1,
      }),
    ).resolves.toMatchObject({ version: 2 });
    await expect(
      servicio.editar(actor, u.id, {
        nombre: 'X',
        roles: ['CAJERO'],
        sedes: [inactiva],
        version: 2,
      }),
    ).rejects.toMatchObject({ codigo: 'SEDE_INACTIVA' });
  });

  it('Reactivar un usuario cuenta contra el límite del plan', async () => {
    const { servicio, actor, sembrar, identidad, clinica } = armar('BASICO');
    const inactivo = sembrar({ activo: false });
    for (let i = 0; i < 9; i += 1) sembrar(); // 9 + el administrador = 10 activos
    expect(activos(identidad, clinica.id)).toBe(10);
    await expect(
      servicio.cambiarEstado(actor, inactivo.id, { activo: true, version: 1 }),
    ).rejects.toMatchObject({
      codigo: 'LIMITE_PLAN_ALCANZADO',
      message: MENSAJE_LIMITE,
    });
    expect(identidad.actual(inactivo.id).activo).toBe(false);
  });

  it('Reactivar con cupo deja al usuario activo; reactivar sin ninguna sede activa lanza USUARIO_SIN_SEDES', async () => {
    const { servicio, actor, sembrar, clinicas, identidad, sede1 } = armar('PRO');
    const bien = sembrar({ activo: false });
    await expect(
      servicio.cambiarEstado(actor, bien.id, { activo: true, version: 1 }),
    ).resolves.toMatchObject({ activo: true, version: 2 });
    expect(identidad.actual(bien.id).activo).toBe(true);

    const sinSedes = sembrar({ activo: false });
    const f = clinicas.sedes.get(sede1)!;
    clinicas.sedes.set(sede1, { ...f, activa: false });
    await expect(
      servicio.cambiarEstado(actor, sinSedes.id, { activo: true, version: 1 }),
    ).rejects.toMatchObject({ codigo: 'USUARIO_SIN_SEDES' });
  });
});

describe('US2 · Desactivar y restablecer contraseña', () => {
  it('Desactivar: el usuario queda inactivo, sube la versión y ya no puede ingresar', async () => {
    const { servicio, actor, sembrar, identidad } = armar();
    const u = sembrar();
    const r = await servicio.cambiarEstado(actor, u.id, { activo: false, version: 1 });
    expect(r).toMatchObject({ activo: false, version: 2 });
    expect(() => identidad.actual(u.id).asegurarQuePuedeIngresar()).toThrow(
      'El usuario está desactivado',
    );
  });

  it('pedir el estado que el usuario ya tiene no cambia nada (ni la versión)', async () => {
    const { servicio, actor, sembrar } = armar();
    const u = sembrar();
    await expect(
      servicio.cambiarEstado(actor, u.id, { activo: true, version: 1 }),
    ).resolves.toMatchObject({ activo: true, version: 1 });
  });

  it('Último administrador: desactivarlo o quitarle el rol lanza ULTIMO_ADMINISTRADOR', async () => {
    const { servicio, actor, identidad, sede1 } = armar();
    await expect(
      servicio.cambiarEstado(actor, ADMIN_ID, { activo: false, version: 1 }),
    ).rejects.toMatchObject({
      codigo: 'ULTIMO_ADMINISTRADOR',
      http: 409,
      message: 'La clínica debe conservar al menos un administrador activo.',
    });
    await expect(
      servicio.editar(actor, ADMIN_ID, {
        nombre: 'Ana',
        roles: ['RECEPCIONISTA'],
        sedes: [sede1],
        version: 1,
      }),
    ).rejects.toMatchObject({ codigo: 'ULTIMO_ADMINISTRADOR' });
    expect(identidad.actual(ADMIN_ID)).toMatchObject({ activo: true, roles: ['ADMIN_CLINICA'] });
  });

  it('con otro administrador activo, el primero sí puede desactivarse o perder el rol; el segundo ya no', async () => {
    const { servicio, actor, sembrar, identidad, sede1 } = armar();
    const segundo = sembrar({ roles: ['ADMIN_CLINICA'] });
    await servicio.cambiarEstado(actor, ADMIN_ID, { activo: false, version: 1 });
    expect(identidad.actual(ADMIN_ID).activo).toBe(false);
    await expect(
      servicio.cambiarEstado(actor, segundo.id, { activo: false, version: 1 }),
    ).rejects.toMatchObject({ codigo: 'ULTIMO_ADMINISTRADOR' });
    await expect(
      servicio.editar(actor, segundo.id, {
        nombre: 'X',
        roles: ['CAJERO'],
        sedes: [sede1],
        version: 1,
      }),
    ).rejects.toMatchObject({ codigo: 'ULTIMO_ADMINISTRADOR' });
  });

  it('un administrador INACTIVO no cuenta como administrador de reserva', async () => {
    const { servicio, actor, sembrar } = armar();
    sembrar({ roles: ['ADMIN_CLINICA'], activo: false });
    await expect(
      servicio.cambiarEstado(actor, ADMIN_ID, { activo: false, version: 1 }),
    ).rejects.toMatchObject({ codigo: 'ULTIMO_ADMINISTRADOR' });
  });

  it('desactivar a un usuario que no es administrador ni siquiera consulta cuántos administradores hay', async () => {
    const { servicio, actor, sembrar, gestion } = armar();
    const u = sembrar();
    await servicio.cambiarEstado(actor, u.id, { activo: false, version: 1 });
    expect(gestion.conteosDeAdministradores).toBe(0);
  });

  it('Restablecer contraseña: queda una temporal (solo el hash), debe cambiarla al entrar y se limpia el bloqueo', async () => {
    const { servicio, actor, sembrar, identidad, gestion } = armar();
    const u = sembrar({
      intentosFallidos: 5,
      bloqueadoHasta: new Date(Date.now() + 600000),
      debeCambiarContrasena: false,
    });
    const r = await servicio.restablecerContrasena(actor, u.id);
    expect(r.contrasenaTemporal).toMatch(/^Temporal/);
    const actual = identidad.actual(u.id);
    expect(actual).toMatchObject({
      debeCambiarContrasena: true,
      intentosFallidos: 0,
      bloqueadoHasta: null,
    });
    expect(actual.contrasenaHash).toBe(`hash:${r.contrasenaTemporal}`);
    expect(gestion.autoresDe(u.id).actualizadoPor).toBe(ADMIN_ID);
    expect(Object.keys(r)).toEqual(['contrasenaTemporal']);
  });
});

describe('Lista, atomicidad y seguridad', () => {
  it('lista solo los usuarios de la clínica, con filtros por texto, rol y estado, y paginada', async () => {
    const { servicio, actor, sembrar } = armar();
    sembrar({ nombre: 'Beatriz', email: 'bea@patitas.co', roles: ['CAJERO'] });
    sembrar({
      nombre: 'Carlos',
      email: 'carlos@patitas.co',
      roles: ['VETERINARIO'],
      tarjetaProfesional: 'TP-1',
      activo: false,
    });
    const todos = await servicio.listar(actor, {}, { pagina: 1, tamanoPagina: 20 });
    expect(todos.total).toBe(3);
    expect(todos.items.map((i) => i.nombre)).toEqual(['Ana', 'Beatriz', 'Carlos']);
    expect(
      (await servicio.listar(actor, { q: 'BEA' }, { pagina: 1, tamanoPagina: 20 })).items,
    ).toHaveLength(1);
    expect(
      (await servicio.listar(actor, { rol: 'VETERINARIO' }, { pagina: 1, tamanoPagina: 20 }))
        .items[0].nombre,
    ).toBe('Carlos');
    expect(
      (await servicio.listar(actor, { activo: false }, { pagina: 1, tamanoPagina: 20 })).items.map(
        (i) => i.nombre,
      ),
    ).toEqual(['Carlos']);
    const pagina2 = await servicio.listar(actor, {}, { pagina: 2, tamanoPagina: 2 });
    expect(pagina2).toMatchObject({ pagina: 2, tamanoPagina: 2, total: 3 });
    expect(pagina2.items.map((i) => i.nombre)).toEqual(['Carlos']);
    await expect(
      servicio.listar(actor, { rol: 'SUPERADMIN' }, { pagina: 1, tamanoPagina: 20 }),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('NFR-001: ninguna vista incluye el hash de la contraseña', async () => {
    const { servicio, actor, sembrar } = armar();
    const u = sembrar();
    const lista = await servicio.listar(actor, {}, { pagina: 1, tamanoPagina: 20 });
    const editada = await servicio.editar(actor, u.id, {
      nombre: 'X',
      roles: ['CAJERO'],
      sedes: u.sedes,
      version: 1,
    });
    for (const vista of [...lista.items, editada]) {
      expect(JSON.stringify(vista)).not.toMatch(/hash|contrasena/i);
    }
  });

  it('la creación es atómica: si algo falla después de guardar, no queda el usuario', async () => {
    const { servicio, actor, gestion, identidad, sede1 } = armar();
    gestion.falloDespuesDeGuardar = new Error('la base se cayó');
    const antes = identidad.usuarios.size;
    await expect(
      servicio.crear(actor, {
        nombre: 'X',
        email: 'x@patitas.co',
        roles: ['CAJERO'],
        sedes: [sede1],
      }),
    ).rejects.toThrow('la base se cayó');
    expect(identidad.usuarios.size).toBe(antes);
  });

  it('crear, editar y cambiar el estado bloquean la fila de la clínica antes de contar (nota de M0-002)', async () => {
    const { servicio, actor, clinicas, sembrar, sede1 } = armar();
    const espiar = jest.spyOn(clinicas, 'bloquearFicha');
    const u = sembrar();
    await servicio.crear(actor, {
      nombre: 'X',
      email: 'x@patitas.co',
      roles: ['CAJERO'],
      sedes: [sede1],
    });
    await servicio.editar(actor, u.id, {
      nombre: 'Y',
      roles: ['CAJERO'],
      sedes: [sede1],
      version: 1,
    });
    await servicio.cambiarEstado(actor, u.id, { activo: false, version: 2 });
    expect(espiar).toHaveBeenCalledTimes(3);
  });
});
