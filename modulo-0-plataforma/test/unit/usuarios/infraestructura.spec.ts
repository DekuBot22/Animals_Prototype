// Feature M0-004
// Adaptadores de M0-004: acceso a datos Prisma (con un cliente falso) y validación de los cuerpos y
// la consulta HTTP. La prueba contra PostgreSQL real está en
// test/integration/usuarios/usuarios.repository.spec.ts.
import { Prisma } from '@prisma/client';
import { Usuario } from '../../../src/domain/model/usuarios/usuario';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import {
  CambiarEstadoUsuarioDto,
  ConsultaUsuariosDto,
  CrearUsuarioDto,
  EditarUsuarioDto,
} from '../../../src/infrastructure/adapters/in/http/usuarios/usuarios.dto';
import { crearPipeValidacion } from '../../../src/infrastructure/adapters/in/http/validacion/pipe-validacion';
import {
  PrismaUsuarioRepository,
  usuarioLeidoDeFila,
} from '../../../src/infrastructure/adapters/out/persistence/usuarios/prisma-usuario.repository';

const SEDE_A = '22222222-2222-4222-8222-222222222222';
const SEDE_B = '33333333-3333-4333-8333-333333333333';

const FILA = {
  id: 'u-1',
  clinicaId: 'c-1',
  email: 'luis@patitas.co',
  nombre: 'Luis Gómez',
  roles: ['VETERINARIO'],
  tarjetaProfesional: 'TP-1',
  activo: true,
  version: 3,
  creadoEn: new Date('2026-12-01T20:30:00Z'),
  actualizadoEn: new Date('2026-12-02T20:30:00Z'),
  sedes: [{ sedeId: SEDE_B }, { sedeId: SEDE_A }],
};

function clienteFalso() {
  return {
    usuario: {
      create: jest.fn(async (..._a: unknown[]) => ({})),
      count: jest.fn(async (..._a: unknown[]) => 2),
      findMany: jest.fn(async (..._a: unknown[]) => [FILA]),
      findFirst: jest.fn(async (..._a: unknown[]) => FILA as typeof FILA | null),
    },
    usuarioSede: {
      deleteMany: jest.fn(async (..._a: unknown[]) => ({ count: 1 })),
      createMany: jest.fn(async (..._a: unknown[]) => ({ count: 1 })),
    },
    $executeRaw: jest.fn(async (..._args: unknown[]) => 1),
  };
}
type ClienteFalso = ReturnType<typeof clienteFalso>;
const comoTx = (c: ClienteFalso) => c as unknown as ContextoTransaccion;
const repo = (c: ClienteFalso) => new PrismaUsuarioRepository(c as never);
interface ArgsDeLectura {
  where: Record<string, unknown> & { OR?: unknown[] };
  select: Record<string, unknown>;
  skip?: number;
  take?: number;
}
const sql = (llamada: unknown[]): string => (llamada[0] as string[]).join('?').replace(/\s+/g, ' ');

const usuario = new Usuario({
  id: 'u-1',
  clinicaId: 'c-1',
  email: 'luis@patitas.co',
  nombre: 'Luis Gómez',
  roles: ['VETERINARIO', 'CAJERO'],
  sedes: [SEDE_A],
  tarjetaProfesional: 'TP-1',
  activo: true,
  version: 3,
});

describe('PrismaUsuarioRepository', () => {
  it('la fila se vuelve un Usuario del dominio (sedes ordenadas) y no trae contraseña', () => {
    const leido = usuarioLeidoDeFila(FILA);
    expect(leido.usuario).toMatchObject({
      id: 'u-1',
      clinicaId: 'c-1',
      roles: ['VETERINARIO'],
      sedes: [SEDE_A, SEDE_B],
      version: 3,
    });
    expect(leido.actualizadoEn).toEqual(FILA.actualizadoEn);
    expect(JSON.stringify(leido)).not.toMatch(/hash/i);
  });

  it('la lectura pide solo columnas sin `contrasenaHash` y siempre filtra por la clínica', async () => {
    const c = clienteFalso();
    await repo(c).listar(
      'c-1',
      { q: 'lu', rol: 'VETERINARIO', activo: true },
      { pagina: 2, tamanoPagina: 5 },
    );
    const [args] = c.usuario.findMany.mock.calls[0] as [ArgsDeLectura];
    expect(args.where).toMatchObject({
      clinicaId: 'c-1',
      activo: true,
      roles: { has: 'VETERINARIO' },
    });
    expect(args.where.OR).toHaveLength(2);
    expect(args.select.contrasenaHash).toBeUndefined();
    expect(args).toMatchObject({ skip: 5, take: 5 });
    expect((c.usuario.count.mock.calls[0] as [ArgsDeLectura])[0].where.clinicaId).toBe('c-1');

    await repo(c).buscar('c-1', 'u-1');
    const [busqueda] = c.usuario.findFirst.mock.calls[0] as [ArgsDeLectura];
    expect(busqueda.where).toEqual({ id: 'u-1', clinicaId: 'c-1' });
    expect(busqueda.select.contrasenaHash).toBeUndefined();
  });

  it('crear guarda el hash, exige cambiar la contraseña, el autor y las sedes; traduce el correo repetido', async () => {
    const c = clienteFalso();
    await repo(c).crear(usuario, 'hash-bcrypt', 'admin-1', comoTx(c));
    const [{ data }] = c.usuario.create.mock.calls[0] as [{ data: Record<string, unknown> }];
    expect(data).toMatchObject({
      clinicaId: 'c-1',
      email: 'luis@patitas.co',
      contrasenaHash: 'hash-bcrypt',
      debeCambiarContrasena: true,
      creadoPor: 'admin-1',
      actualizadoPor: 'admin-1',
      sedes: { create: [{ sedeId: SEDE_A }] },
    });

    c.usuario.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique', {
        code: 'P2002',
        clientVersion: '5.22.0',
        meta: { target: ['email'] },
      }),
    );
    await expect(repo(c).crear(usuario, 'h', 'admin-1', comoTx(c))).rejects.toMatchObject({
      codigo: 'EMAIL_DUPLICADO',
    });
  });

  it('guardarDatos: un solo UPDATE con la clínica, la versión y la hora de la base; las sedes solo si la versión coincidió', async () => {
    const c = clienteFalso();
    expect(await repo(c).guardarDatos(usuario, 'admin-1', comoTx(c))).toBe(true);
    const texto = sql(c.$executeRaw.mock.calls[0]);
    expect(texto).toContain('UPDATE usuario');
    expect(texto).toContain('clinica_id = ?::uuid');
    expect(texto).toContain('AND version = ?');
    expect(texto).toContain('version = version + 1');
    expect(texto).toContain('actualizado_en = now()');
    for (const intocable of ['email', 'contrasena_hash', 'activo', 'creado_en']) {
      expect(texto).not.toContain(intocable);
    }
    expect(c.usuarioSede.deleteMany).toHaveBeenCalledWith({
      where: { usuarioId: 'u-1', sedeId: { notIn: [SEDE_A] } },
    });
    expect(c.usuarioSede.createMany).toHaveBeenCalledWith({
      data: [{ usuarioId: 'u-1', sedeId: SEDE_A }],
      skipDuplicates: true,
    });

    const perdida = clienteFalso();
    perdida.$executeRaw.mockResolvedValueOnce(0);
    expect(await repo(perdida).guardarDatos(usuario, 'admin-1', comoTx(perdida))).toBe(false);
    expect(perdida.usuarioSede.deleteMany).not.toHaveBeenCalled();
    expect(perdida.usuarioSede.createMany).not.toHaveBeenCalled();
  });

  it('guardarEstado solo cambia `activo` con clínica, versión y hora de la base', async () => {
    const c = clienteFalso();
    expect(await repo(c).guardarEstado(usuario.desactivar(), 'admin-1', comoTx(c))).toBe(true);
    const texto = sql(c.$executeRaw.mock.calls[0]);
    expect(texto).toContain('SET activo = ?');
    expect(texto).toContain('clinica_id = ?::uuid');
    expect(texto).toContain('AND version = ?');
    expect(texto).toContain('actualizado_en = now()');
    expect(texto).not.toContain('roles');
    c.$executeRaw.mockResolvedValueOnce(0);
    expect(await repo(c).guardarEstado(usuario, 'admin-1', comoTx(c))).toBe(false);
  });

  it('restablecerContrasena: nuevo hash, debe cambiarla, limpia el bloqueo, filtra por clínica; no existe → false', async () => {
    const c = clienteFalso();
    expect(
      await repo(c).restablecerContrasena('c-1', 'u-1', 'hash-nuevo', 'admin-1', comoTx(c)),
    ).toBe(true);
    const texto = sql(c.$executeRaw.mock.calls[0]);
    expect(texto).toContain('contrasena_hash = ?');
    expect(texto).toContain('debe_cambiar_contrasena = true');
    expect(texto).toContain('intentos_fallidos = 0');
    expect(texto).toContain('bloqueado_hasta = NULL');
    expect(texto).toContain('clinica_id = ?::uuid');
    expect(texto).toContain('actualizado_en = now()');
    c.$executeRaw.mockResolvedValueOnce(0);
    expect(await repo(c).restablecerContrasena('c-1', 'x', 'h', 'admin-1', comoTx(c))).toBe(false);
  });

  it('contarAdministradoresActivos: activos, con el rol, de la clínica y sin contar al usuario indicado', async () => {
    const c = clienteFalso();
    await repo(c).contarAdministradoresActivos('c-1', 'u-1', comoTx(c));
    expect((c.usuario.count.mock.calls[0] as [ArgsDeLectura])[0].where).toEqual({
      clinicaId: 'c-1',
      activo: true,
      roles: { has: 'ADMIN_CLINICA' },
      id: { not: 'u-1' },
    });
  });
});

describe('Cuerpos HTTP de M0-004', () => {
  const pipe = crearPipeValidacion();
  const validar = <T>(metatype: new () => T, valor: unknown, type: 'body' | 'query' = 'body') =>
    pipe.transform(valor, { type, metatype });
  const campos = async (promesa: unknown): Promise<string[]> => {
    try {
      await promesa;
      return [];
    } catch (error) {
      const detalles = (error as { detalles?: Array<{ campo: string }> }).detalles ?? [];
      return [...new Set(detalles.map((d) => d.campo))].sort();
    }
  };
  const ok = {
    nombre: 'Luis',
    email: 'luis@patitas.co',
    roles: ['CAJERO'],
    sedes: [SEDE_A],
  };

  it('CrearUsuarioDto: nombre, correo válido, roles y sedes obligatorios; SUPERADMIN y campos de más se rechazan', async () => {
    expect(await campos(validar(CrearUsuarioDto, ok))).toEqual([]);
    expect(await campos(validar(CrearUsuarioDto, {}))).toEqual([
      'email',
      'nombre',
      'roles',
      'sedes',
    ]);
    expect(await campos(validar(CrearUsuarioDto, { ...ok, email: 'no-es-correo' }))).toEqual([
      'email',
    ]);
    expect(await campos(validar(CrearUsuarioDto, { ...ok, roles: ['SUPERADMIN'] }))).toEqual([
      'roles',
    ]);
    expect(await campos(validar(CrearUsuarioDto, { ...ok, sedes: ['no-uuid'] }))).toEqual([
      'sedes',
    ]);
    for (const extra of [
      { activo: false },
      { clinicaId: 'c' },
      { contrasena: 'x' },
      { debeCambiarContrasena: false },
    ]) {
      expect(await campos(validar(CrearUsuarioDto, { ...ok, ...extra }))).toEqual([
        Object.keys(extra)[0],
      ]);
    }
  });

  it('CrearUsuarioDto recorta los espacios y deja pasar la tarjeta vacía (la regla la aplica el dominio)', async () => {
    const dto = (await validar(CrearUsuarioDto, {
      ...ok,
      nombre: '  Luis ',
      email: ' Luis@Patitas.co ',
      tarjetaProfesional: '  ',
    })) as CrearUsuarioDto;
    expect(dto).toMatchObject({ nombre: 'Luis', email: 'Luis@Patitas.co', tarjetaProfesional: '' });
  });

  it('EditarUsuarioDto: exige la versión y no admite correo ni estado', async () => {
    const edicion = { nombre: 'Luis', roles: ['CAJERO'], sedes: [SEDE_A], version: 1 };
    expect(await campos(validar(EditarUsuarioDto, edicion))).toEqual([]);
    expect(await campos(validar(EditarUsuarioDto, { ...edicion, version: 0 }))).toEqual([
      'version',
    ]);
    expect(await campos(validar(EditarUsuarioDto, { ...edicion, email: 'x@y.co' }))).toEqual([
      'email',
    ]);
    expect(await campos(validar(EditarUsuarioDto, { ...edicion, activo: true }))).toEqual([
      'activo',
    ]);
  });

  it('CambiarEstadoUsuarioDto: activo booleano y versión', async () => {
    expect(await campos(validar(CambiarEstadoUsuarioDto, { activo: false, version: 1 }))).toEqual(
      [],
    );
    expect(await campos(validar(CambiarEstadoUsuarioDto, { activo: 'no', version: 1 }))).toEqual([
      'activo',
    ]);
    expect(await campos(validar(CambiarEstadoUsuarioDto, {}))).toEqual(['activo', 'version']);
  });

  it('ConsultaUsuariosDto: rol y activo válidos, paginación estándar', async () => {
    expect(
      await campos(
        validar(
          ConsultaUsuariosDto,
          { q: 'lu', rol: 'CAJERO', activo: 'false', pagina: '2' },
          'query',
        ),
      ),
    ).toEqual([]);
    expect(await campos(validar(ConsultaUsuariosDto, { rol: 'SUPERADMIN' }, 'query'))).toEqual([
      'rol',
    ]);
    expect(await campos(validar(ConsultaUsuariosDto, { activo: 'quizas' }, 'query'))).toEqual([
      'activo',
    ]);
    expect(await campos(validar(ConsultaUsuariosDto, { tamanoPagina: '500' }, 'query'))).toEqual([
      'tamanoPagina',
    ]);
  });
});
