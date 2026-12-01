// Feature M1-003
// Adaptadores de M1-003: acceso a datos Prisma (con un cliente falso), validación de los cuerpos
// HTTP y el adaptador del outbox. La prueba contra PostgreSQL real está en test/integration/registro/.
import { Prisma } from '@prisma/client';
import { DocumentoDuplicadoError } from '../../../src/domain/errors/documento-duplicado.error';
import { DocumentoIdentidad } from '../../../src/domain/model/registro/documento-identidad';
import { Tutor } from '../../../src/domain/model/registro/tutor';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import {
  ConsultaTutoresDto,
  EditarTutorDto,
  RegistrarTutorDto,
} from '../../../src/infrastructure/adapters/in/http/registro/tutores.dto';
import { crearPipeValidacion } from '../../../src/infrastructure/adapters/in/http/validacion/pipe-validacion';
import {
  escaparParaLike,
  PrismaTutorRepository,
} from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-tutor.repository';

const FILA = {
  id: 't-1',
  clinicaId: 'c-1',
  tipoDocumento: 'CC',
  numeroDocumento: '1082345678',
  nombres: 'Ana',
  apellidos: 'Pérez',
  email: 'ana@example.com',
  telefono: '3001234567',
  direccion: null as string | null,
  ciudad: null as string | null,
  aceptaRecordatorios: true,
  version: 3,
  creadoPor: 'u-1',
  creadoEn: new Date('2026-12-01T15:00:00Z'),
  actualizadoPor: 'u-1',
  actualizadoEn: new Date('2026-12-03T15:00:00Z'),
};

function clienteFalso() {
  const consultas: Array<{ sql: string; valores: unknown[] }> = [];
  return {
    consultas,
    tutor: {
      findFirst: jest.fn(async (..._a: unknown[]) => FILA as typeof FILA | null),
      create: jest.fn(async (..._a: unknown[]) => ({})),
      updateMany: jest.fn(async (..._a: unknown[]) => ({ count: 1 })),
    },
    $queryRaw: jest.fn(async (cadenas: TemplateStringsArray, ...valores: unknown[]) => {
      const sql = cadenas.join('?');
      consultas.push({ sql, valores });
      return /count\(\*\)/.test(sql) ? [{ total: BigInt(7) }] : [{ ...FILA, version: BigInt(3) }];
    }),
  };
}
type ClienteFalso = ReturnType<typeof clienteFalso>;
const comoTx = (c: ClienteFalso) => c as unknown as ContextoTransaccion;
const repo = (c: ClienteFalso) => new PrismaTutorRepository(c as never);
const tutor = (cambios: Record<string, unknown> = {}) =>
  Tutor.crear(
    {
      id: 't-1',
      clinicaId: 'c-1',
      tipoDocumento: 'CC',
      numeroDocumento: '1082345678',
      nombres: 'Ana',
      apellidos: 'Pérez',
      ...cambios,
    },
    new Date('2026-12-03T15:00:00Z'),
  );
const unicidad = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed on (1082345678)', {
    code: 'P2002',
    clientVersion: 'test',
  });

describe('PrismaTutorRepository', () => {
  it('buscar y guardar siempre filtran por clinicaId', async () => {
    const c = clienteFalso();
    const r = repo(c);
    await r.buscar('c-1', 't-1', comoTx(c));
    expect(c.tutor.findFirst).toHaveBeenCalledWith({ where: { id: 't-1', clinicaId: 'c-1' } });
    await r.guardar(tutor(), 'u-2', comoTx(c));
    const { where } = c.tutor.updateMany.mock.calls[0][0] as { where: Record<string, unknown> };
    expect(where).toEqual({ id: 't-1', clinicaId: 'c-1', version: 1 });
  });

  it('guardar sube la versión en uno, escribe actualizado_en y devuelve false si otra persona se adelantó', async () => {
    const c = clienteFalso();
    const r = repo(c);
    expect(await r.guardar(tutor(), 'u-2', comoTx(c))).toBe(true);
    const { data } = c.tutor.updateMany.mock.calls[0][0] as { data: Record<string, unknown> };
    expect(data).toMatchObject({
      version: { increment: 1 },
      actualizadoPor: 'u-2',
      actualizadoEn: new Date('2026-12-03T15:00:00Z'),
      aceptaRecordatorios: false,
    });
    expect(data).not.toHaveProperty('creadoPor');
    c.tutor.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await r.guardar(tutor(), 'u-2', comoTx(c))).toBe(false);
  });

  it('crear escribe quién lo creó y el documento normalizado; no hay ningún borrado en el adaptador', async () => {
    const c = clienteFalso();
    await repo(c).crear(tutor(), 'u-9', comoTx(c));
    expect(c.tutor.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: 't-1',
        clinicaId: 'c-1',
        tipoDocumento: 'CC',
        numeroDocumento: '1082345678',
        creadoPor: 'u-9',
        actualizadoPor: 'u-9',
      }),
    });
    expect(Object.keys(c.tutor)).not.toContain('delete');
  });

  it('la violación del índice único (P2002) al crear o guardar es DOCUMENTO_DUPLICADO', async () => {
    const c = clienteFalso();
    c.tutor.create.mockRejectedValueOnce(unicidad());
    await expect(repo(c).crear(tutor(), 'u-1', comoTx(c))).rejects.toThrow(DocumentoDuplicadoError);
    c.tutor.updateMany.mockRejectedValueOnce(unicidad());
    await expect(repo(c).guardar(tutor(), 'u-1', comoTx(c))).rejects.toThrow(
      DocumentoDuplicadoError,
    );
  });

  it('NFR-001: otro fallo de Prisma no deja pasar el mensaje original (trae el documento) sino un mensaje genérico', async () => {
    const c = clienteFalso();
    c.tutor.create.mockRejectedValueOnce(
      new Prisma.PrismaClientValidationError(
        'Argument numeroDocumento: 1082345678 ana@example.com',
        {
          clientVersion: 'test',
        },
      ),
    );
    const error = await repo(c)
      .crear(tutor(), 'u-1', comoTx(c))
      .catch((e: Error) => e);
    expect((error as Error).message).toBe(
      'Falló el acceso a datos de tutores (PrismaClientValidationError)',
    );
    expect((error as Error).message).not.toContain('1082345678');
    expect(String((error as Error).stack)).not.toContain('ana@example.com');
  });

  it('la búsqueda es SQL parametrizado con f_sin_tildes, filtro por clínica, paginación y total', async () => {
    const c = clienteFalso();
    const pagina = await repo(c).buscarPorTexto(
      'c-1',
      'José',
      { pagina: 2, tamanoPagina: 5 },
      comoTx(c),
    );
    expect(c.consultas).toHaveLength(2);
    const lista = c.consultas.find((x) => /LIMIT/.test(x.sql))!;
    for (const { sql } of c.consultas) {
      expect(sql).toContain('clinica_id = ?::uuid');
      expect(sql).toContain(
        "lower(f_sin_tildes(nombres || ' ' || coalesce(apellidos, '') || ' ' || numero_documento))",
      );
      expect(sql).toContain("LIKE lower(f_sin_tildes(?)) ESCAPE '!'");
    }
    expect(lista.valores).toEqual(['c-1', '%José%', 5, 5]);
    expect(pagina).toMatchObject({ pagina: 2, tamanoPagina: 5, total: 7 });
    expect(pagina.items[0]).toBeInstanceOf(Tutor);
    expect(pagina.items[0].version).toBe(3);
  });

  it('el texto buscado va como parámetro (no se concatena al SQL) y escapa los comodines', async () => {
    const c = clienteFalso();
    await repo(c).buscarPorTexto(
      'c-1',
      "x'; DROP TABLE tutor;-- 100%_a!",
      { pagina: 1, tamanoPagina: 20 },
      comoTx(c),
    );
    for (const { sql, valores } of c.consultas) {
      expect(sql).not.toContain('DROP');
      expect(valores).toContain("%x'; DROP TABLE tutor;-- 100!%!_a!!%");
    }
    expect(escaparParaLike('a%b_c!d')).toBe('a!%b!_c!!d');
  });

  it('el documento de la fila es el guardado (no se vuelve a validar)', async () => {
    const c = clienteFalso();
    const t = await repo(c).buscar('c-1', 't-1', comoTx(c));
    expect(t?.documento.igualA(DocumentoIdentidad.desdeGuardado('CC', '1082345678'))).toBe(true);
    c.tutor.findFirst.mockResolvedValueOnce(null);
    expect(await repo(c).buscar('c-1', 'x', comoTx(c))).toBeNull();
  });
});

describe('DTOs de tutores', () => {
  const pipe = crearPipeValidacion();
  const validar = <T>(tipo: new () => T, valor: unknown) =>
    pipe.transform(valor, { type: 'body', metatype: tipo as never });

  it('acepta un cuerpo completo y uno mínimo; el PUT exige la versión', async () => {
    await expect(
      validar(RegistrarTutorDto, { tipoDocumento: 'CC', numeroDocumento: '12345', nombres: 'Ana' }),
    ).resolves.toBeDefined();
    await expect(
      validar(EditarTutorDto, { tipoDocumento: 'CC', numeroDocumento: '12345', nombres: 'Ana' }),
    ).rejects.toThrow();
    await expect(
      validar(EditarTutorDto, {
        tipoDocumento: 'CC',
        numeroDocumento: '12345',
        nombres: 'Ana',
        version: 1,
      }),
    ).resolves.toBeDefined();
    await expect(
      validar(EditarTutorDto, {
        tipoDocumento: 'CC',
        numeroDocumento: '12345',
        nombres: 'Ana',
        version: 0,
      }),
    ).rejects.toThrow();
  });

  it('rechaza campos desconocidos y tipos equivocados', async () => {
    const ok = { tipoDocumento: 'CC', numeroDocumento: '12345', nombres: 'Ana' };
    await expect(validar(RegistrarTutorDto, { ...ok, clinicaId: 'x' })).rejects.toThrow();
    await expect(validar(RegistrarTutorDto, { ...ok, numeroDocumento: 12345 })).rejects.toThrow();
    await expect(
      validar(RegistrarTutorDto, { ...ok, aceptaRecordatorios: 'si' }),
    ).rejects.toThrow();
    await expect(
      validar(RegistrarTutorDto, { numeroDocumento: '12345', nombres: 'Ana' }),
    ).rejects.toThrow();
  });

  it('la consulta acepta q, pagina y tamanoPagina como texto', async () => {
    await expect(
      validar(ConsultaTutoresDto, { q: 'ana', pagina: '2', tamanoPagina: '10' }),
    ).resolves.toBeDefined();
    await expect(validar(ConsultaTutoresDto, { q: 'ana', otro: '1' })).rejects.toThrow();
  });
});
