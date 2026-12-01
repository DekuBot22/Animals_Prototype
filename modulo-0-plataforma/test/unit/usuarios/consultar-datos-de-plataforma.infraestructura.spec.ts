// Feature M0-005
// Adaptadores de S-M0-01: `listarPorRol` del acceso a datos Prisma (con un cliente falso) y la
// validación de los parámetros de consulta. La prueba contra PostgreSQL real está en
// test/integration/usuarios/consultar-datos-de-plataforma.repository.spec.ts.
import {
  ConsultaSedesDePlataformaDto,
  ConsultaUsuariosDePlataformaDto,
} from '../../../src/infrastructure/adapters/in/http/usuarios/consultar-datos-de-plataforma.dto';
import { crearPipeValidacion } from '../../../src/infrastructure/adapters/in/http/validacion/pipe-validacion';
import { PrismaUsuarioRepository } from '../../../src/infrastructure/adapters/out/persistence/usuarios/prisma-usuario.repository';

const SEDE_A = '22222222-2222-4222-8222-222222222222';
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
  sedes: [{ sedeId: SEDE_A }],
};

describe('PrismaUsuarioRepository.listarPorRol (M0-005)', () => {
  const crear = () => {
    const findMany = jest.fn(async (..._a: unknown[]) => [FILA]);
    return { findMany, repo: new PrismaUsuarioRepository({ usuario: { findMany } } as never) };
  };
  const argumentos = (findMany: jest.Mock) =>
    findMany.mock.calls[0][0] as {
      where: Record<string, unknown>;
      select: Record<string, unknown>;
      orderBy: unknown;
      skip?: number;
      take?: number;
    };

  it('siempre filtra por la clínica, el rol y el estado; ordena por nombre y no pagina', async () => {
    const { findMany, repo } = crear();
    const r = await repo.listarPorRol('c-1', { rol: 'VETERINARIO', activo: true });
    const args = argumentos(findMany);
    expect(args.where).toEqual({
      clinicaId: 'c-1',
      activo: true,
      roles: { has: 'VETERINARIO' },
    });
    expect(args.orderBy).toEqual([{ nombre: 'asc' }, { id: 'asc' }]);
    expect(args.skip).toBeUndefined();
    expect(args.take).toBeUndefined();
    expect(r).toHaveLength(1);
    expect(r[0].usuario).toMatchObject({ id: 'u-1', sedes: [SEDE_A], tarjetaProfesional: 'TP-1' });
  });

  it('con sede agrega el vínculo usuario_sede; con activo=false pide los inactivos', async () => {
    const { findMany, repo } = crear();
    await repo.listarPorRol('c-1', { rol: 'CAJERO', sedeId: SEDE_A, activo: false });
    expect(argumentos(findMany).where).toEqual({
      clinicaId: 'c-1',
      activo: false,
      roles: { has: 'CAJERO' },
      sedes: { some: { sedeId: SEDE_A } },
    });
  });

  it('nunca selecciona la contraseña ni los datos de bloqueo (FR-003)', async () => {
    const { findMany, repo } = crear();
    await repo.listarPorRol('c-1', { rol: 'CAJERO', activo: true });
    const campos = Object.keys(argumentos(findMany).select);
    for (const prohibido of ['contrasenaHash', 'intentosFallidos', 'bloqueadoHasta']) {
      expect(campos).not.toContain(prohibido);
    }
  });
});

describe('Parámetros de consulta de S-M0-01', () => {
  const pipe = crearPipeValidacion();
  const validar = <T>(metatype: new () => T, valor: unknown) =>
    pipe.transform(valor, { type: 'query', metatype });
  const campos = async (promesa: unknown): Promise<string[]> => {
    try {
      await promesa;
      return [];
    } catch (error) {
      const detalles = (error as { detalles?: Array<{ campo: string }> }).detalles ?? [];
      return [...new Set(detalles.map((d) => d.campo))].sort();
    }
  };

  it('usuarios: `rol` obligatorio y de los cinco roles de clínica; sedeId uuid; activo true o false', async () => {
    expect(await campos(validar(ConsultaUsuariosDePlataformaDto, { rol: 'VETERINARIO' }))).toEqual(
      [],
    );
    expect(
      await campos(
        validar(ConsultaUsuariosDePlataformaDto, {
          rol: ' VETERINARIO ',
          sedeId: SEDE_A,
          activo: 'false',
        }),
      ),
    ).toEqual([]);
    expect(await campos(validar(ConsultaUsuariosDePlataformaDto, {}))).toEqual(['rol']);
    expect(await campos(validar(ConsultaUsuariosDePlataformaDto, { rol: 'SUPERADMIN' }))).toEqual([
      'rol',
    ]);
    expect(
      await campos(
        validar(ConsultaUsuariosDePlataformaDto, { rol: 'CAJERO', sedeId: 'x', activo: 'si' }),
      ),
    ).toEqual(['activo', 'sedeId']);
    expect(
      await campos(validar(ConsultaUsuariosDePlataformaDto, { rol: 'CAJERO', clinicaId: 'otra' })),
    ).toEqual(['clinicaId']);
  });

  it('sedes: `activa` opcional, true o false; sin parámetros de más', async () => {
    expect(await campos(validar(ConsultaSedesDePlataformaDto, {}))).toEqual([]);
    expect(await campos(validar(ConsultaSedesDePlataformaDto, { activa: 'true' }))).toEqual([]);
    expect(await campos(validar(ConsultaSedesDePlataformaDto, { activa: '1' }))).toEqual([
      'activa',
    ]);
    expect(await campos(validar(ConsultaSedesDePlataformaDto, { clinicaId: 'x' }))).toEqual([
      'clinicaId',
    ]);
  });
});
