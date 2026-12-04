// Feature M4-001
// Acceso a datos Prisma de proveedores con un cliente falso: el filtro por clínica en cada consulta,
// la traducción del índice único (P2002) a PROVEEDOR_DUPLICADO, el control de versión en el `where`
// y que ningún error de Prisma se filtre con sus datos. Lo que necesita PostgreSQL real está en
// test/integration/catalogo.
import { Prisma } from '@prisma/client';
import { ProveedorDuplicadoError } from '../../../src/domain/errors/proveedor-duplicado.error';
import { Nit } from '../../../src/domain/model/catalogo/nit';
import { Proveedor } from '../../../src/domain/model/catalogo/proveedor';
import { PrismaProveedorRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogo/prisma-proveedor.repository';

const CLINICA = 'c0000000-0000-4000-8000-00000000000a';
const AHORA = new Date('2026-12-04T15:30:00.000Z');

const fila = {
  id: 'p0000000-0000-4000-8000-000000000001',
  clinicaId: CLINICA,
  nit: '900123456',
  digitoVerificacion: '8',
  razonSocial: 'Distribuidora',
  contacto: null,
  email: 'a@b.co',
  telefono: null,
  direccion: null,
  ciudad: null,
  diasEntrega: 2,
  activo: true,
  version: 4,
  creadoPor: 'u',
  creadoEn: AHORA,
  actualizadoPor: 'u',
  actualizadoEn: AHORA,
};

function repositorioConCliente(proveedor: Record<string, jest.Mock>) {
  const cliente = { proveedor };
  return new PrismaProveedorRepository(cliente as never);
}

const unico = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed on (clinica_id, nit)', {
    code: 'P2002',
    clientVersion: 'x',
  });

describe('PrismaProveedorRepository', () => {
  it('buscar filtra por id Y clínica y rehidrata el NIT sin validarlo de nuevo', async () => {
    const findFirst = jest.fn().mockResolvedValue(fila);
    const p = await repositorioConCliente({ findFirst }).buscar(CLINICA, fila.id);
    expect(findFirst).toHaveBeenCalledWith({ where: { id: fila.id, clinicaId: CLINICA } });
    expect(p?.nit.conGuion).toBe('900123456-8');
    expect(p?.version).toBe(4);
  });

  it('buscar devuelve nulo si no hay fila', async () => {
    const r = await repositorioConCliente({ findFirst: jest.fn().mockResolvedValue(null) }).buscar(
      CLINICA,
      fila.id,
    );
    expect(r).toBeNull();
  });

  it('listar siempre lleva clinicaId, el estado y la búsqueda (razón social, contacto, NIT sin puntos)', async () => {
    const findMany = jest.fn().mockResolvedValue([fila]);
    const count = jest.fn().mockResolvedValue(1);
    const repo = repositorioConCliente({ findMany, count });
    const pagina = await repo.listar(
      CLINICA,
      { q: '900.123', activo: false },
      { pagina: 2, tamanoPagina: 5 },
    );
    const where = findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ clinicaId: CLINICA, activo: false });
    expect(where.OR).toEqual([
      { razonSocial: { contains: '900.123', mode: 'insensitive' } },
      { contacto: { contains: '900.123', mode: 'insensitive' } },
      { nit: { contains: '900123' } },
    ]);
    expect(findMany.mock.calls[0][0]).toMatchObject({ skip: 5, take: 5 });
    expect(count).toHaveBeenCalledWith({ where });
    expect(pagina).toMatchObject({ total: 1, pagina: 2, tamanoPagina: 5 });
    expect(pagina.items[0]).toBeInstanceOf(Proveedor);
  });

  it('listar sin filtros solo filtra por clínica', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    await repositorioConCliente({ findMany, count: jest.fn().mockResolvedValue(0) }).listar(
      CLINICA,
      {},
      { pagina: 1, tamanoPagina: 20 },
    );
    expect(findMany.mock.calls[0][0].where).toEqual({ clinicaId: CLINICA });
  });

  it('crear traduce el índice único (P2002) a PROVEEDOR_DUPLICADO', async () => {
    const create = jest.fn().mockRejectedValue(unico());
    const nuevo = Proveedor.crear(
      {
        id: fila.id,
        clinicaId: CLINICA,
        nit: '900123456',
        digitoVerificacion: '8',
        razonSocial: 'X',
      },
      AHORA,
    );
    await expect(repositorioConCliente({ create }).crear(nuevo, 'u')).rejects.toBeInstanceOf(
      ProveedorDuplicadoError,
    );
    expect(create.mock.calls[0][0].data).toMatchObject({
      clinicaId: CLINICA,
      nit: '900123456',
      creadoPor: 'u',
      actualizadoPor: 'u',
    });
  });

  it('guardar pone clínica y versión en el where, sube la versión y dice si alguien se adelantó', async () => {
    const updateMany = jest
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const repo = repositorioConCliente({ updateMany });
    const p = new Proveedor({
      id: fila.id,
      clinicaId: CLINICA,
      nit: Nit.desdeGuardado('900123456', '8'),
      razonSocial: 'X',
      contacto: null,
      email: null,
      telefono: null,
      direccion: null,
      ciudad: null,
      diasEntrega: null,
      activo: false,
      version: 4,
      actualizadoEn: AHORA,
    });
    expect(await repo.guardar(p, 'quien')).toBe(true);
    expect(updateMany.mock.calls[0][0].where).toEqual({
      id: fila.id,
      clinicaId: CLINICA,
      version: 4,
    });
    expect(updateMany.mock.calls[0][0].data).toMatchObject({
      activo: false,
      actualizadoPor: 'quien',
      version: { increment: 1 },
    });
    expect(await repo.guardar(p, 'quien')).toBe(false);
  });

  it('guardar con el NIT de otro proveedor (P2002) es PROVEEDOR_DUPLICADO', async () => {
    const updateMany = jest.fn().mockRejectedValue(unico());
    const p = Proveedor.crear(
      {
        id: fila.id,
        clinicaId: CLINICA,
        nit: '900123456',
        digitoVerificacion: '8',
        razonSocial: 'X',
      },
      AHORA,
    );
    await expect(repositorioConCliente({ updateMany }).guardar(p, 'u')).rejects.toBeInstanceOf(
      ProveedorDuplicadoError,
    );
  });

  it('cualquier otro fallo se reemplaza por uno sin el mensaje original (no filtra datos de la consulta)', async () => {
    const findFirst = jest
      .fn()
      .mockRejectedValue(new Error('connect postgres://vet:secreto@bd:5432 falló'));
    const error = await repositorioConCliente({ findFirst })
      .buscar(CLINICA, fila.id)
      .catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('Falló el acceso a datos de proveedores (Error)');
    expect((error as Error).message).not.toContain('secreto');

    const conocido = new Prisma.PrismaClientKnownRequestError('datos: {nit: 900123456}', {
      code: 'P2024',
      clientVersion: 'x',
    });
    const otro = await repositorioConCliente({ findFirst: jest.fn().mockRejectedValue(conocido) })
      .buscar(CLINICA, fila.id)
      .catch((e: Error) => e);
    expect((otro as Error).message).toBe('Falló el acceso a datos de proveedores (P2024)');
  });

  it('la interfaz del acceso a datos no ofrece ningún borrado', () => {
    const repo = repositorioConCliente({});
    expect(
      Object.getOwnPropertyNames(Object.getPrototypeOf(repo)).filter((n) =>
        /borrar|eliminar|delete/i.test(n),
      ),
    ).toEqual([]);
  });
});
