// Feature M1-001
// Adaptadores de M1-001: acceso a datos Prisma (con un cliente falso) y validación de los cuerpos
// HTTP. La prueba contra PostgreSQL real está en test/integration/catalogos/.
import { Prisma } from '@prisma/client';
import { EspecieDuplicadaError } from '../../../src/domain/errors/especie-duplicada.error';
import { VersionEnConflictoError } from '../../../src/domain/errors/error-dominio';
import { RazaDuplicadaError } from '../../../src/domain/errors/raza-duplicada.error';
import { Especie } from '../../../src/domain/model/catalogos/especie';
import { DosisEsquema } from '../../../src/domain/model/catalogos/esquema-vacunacion';
import { Raza } from '../../../src/domain/model/catalogos/raza';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import {
  ActualizarEspecieDto,
  ActualizarRazaDto,
  ConsultaEspeciesDto,
  CrearEspecieDto,
  CrearRazaDto,
  ReemplazarEsquemaDto,
} from '../../../src/infrastructure/adapters/in/http/catalogos/catalogos.dto';
import { crearPipeValidacion } from '../../../src/infrastructure/adapters/in/http/validacion/pipe-validacion';
import { PrismaEspecieRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-especie.repository';
import { PrismaEsquemaDosisRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-esquema-dosis.repository';
import { PrismaEsquemaVacunacionRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-esquema-vacunacion.repository';
import { PrismaRazaRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-raza.repository';
import { GeneradorIdCrypto } from '../../../src/infrastructure/adapters/out/sistema/generador-id-crypto';

const FILA_ESPECIE = {
  id: 'e-1',
  clinicaId: 'c-1',
  codigo: 'CANINO',
  nombre: 'Canino',
  activa: true,
  version: 3,
};
const FILA_RAZA = {
  id: 'r-1',
  clinicaId: 'c-1',
  especieId: 'e-1',
  nombre: 'Criollo',
  activa: false,
  version: 2,
};
const FILA_ESQUEMA = {
  id: 'q-1',
  clinicaId: 'c-1',
  especieId: 'e-1',
  nombre: 'Esquema',
  version: 4,
  actualizadoEn: new Date('2026-12-01T20:30:00Z'),
  actualizadoPor: 'u-1',
};
const FILA_DOSIS = {
  id: 'd-1',
  clinicaId: 'c-1',
  esquemaId: 'q-1',
  codigo: 'RABIA',
  nombre: 'Rabia',
  orden: 1,
  edadMinimaSemanas: 12,
  intervaloDias: null as number | null,
  activa: true,
};

function clienteFalso() {
  return {
    especie: {
      findMany: jest.fn(async () => [FILA_ESPECIE]),
      findFirst: jest.fn(async () => FILA_ESPECIE as typeof FILA_ESPECIE | null),
      create: jest.fn(async (..._a: unknown[]) => ({})),
      updateMany: jest.fn(async (..._a: unknown[]) => ({ count: 1 })),
      createMany: jest.fn(async (..._a: unknown[]) => ({ count: 6 })),
    },
    raza: {
      findMany: jest.fn(async () => [FILA_RAZA]),
      findFirst: jest.fn(async (..._a: unknown[]) => FILA_RAZA as typeof FILA_RAZA | null),
      create: jest.fn(async (..._a: unknown[]) => ({})),
      updateMany: jest.fn(async (..._a: unknown[]) => ({ count: 1 })),
    },
    esquemaVacunacion: {
      findFirst: jest.fn(async () => FILA_ESQUEMA as typeof FILA_ESQUEMA | null),
      create: jest.fn(async (..._a: unknown[]) => ({})),
      updateMany: jest.fn(async (..._a: unknown[]) => ({ count: 1 })),
    },
    esquemaDosis: {
      findMany: jest.fn(
        async (..._a: unknown[]) => [FILA_DOSIS] as Array<Partial<typeof FILA_DOSIS>>,
      ),
      create: jest.fn(async (..._a: unknown[]) => ({})),
      updateMany: jest.fn(async (..._a: unknown[]) => ({ count: 1 })),
    },
  };
}
type ClienteFalso = ReturnType<typeof clienteFalso>;
const comoTx = (c: ClienteFalso) => c as unknown as ContextoTransaccion;
const unicidad = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });

describe('PrismaEspecieRepository', () => {
  it('lista y busca siempre con clinicaId en el where, y devuelve el dominio', async () => {
    const c = clienteFalso();
    const repo = new PrismaEspecieRepository(c as never);
    const lista = await repo.listar('c-1');
    expect(lista[0]).toBeInstanceOf(Especie);
    expect(lista[0]).toMatchObject({ codigo: 'CANINO', version: 3 });
    expect(c.especie.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { clinicaId: 'c-1' } }),
    );
    await repo.buscar('c-1', 'e-1');
    expect(c.especie.findFirst).toHaveBeenCalledWith({ where: { id: 'e-1', clinicaId: 'c-1' } });
    c.especie.findFirst.mockResolvedValueOnce(null);
    expect(await repo.buscar('c-1', 'otra')).toBeNull();
  });

  it('usa el cliente de la transacción cuando hay una', async () => {
    const sinTx = clienteFalso();
    const conTx = clienteFalso();
    await new PrismaEspecieRepository(sinTx as never).listar('c-1', comoTx(conTx));
    expect(conTx.especie.findMany).toHaveBeenCalledTimes(1);
    expect(sinTx.especie.findMany).not.toHaveBeenCalled();
  });

  it('guardar cambia nombre y estado solo si la versión coincide y la sube en uno', async () => {
    const c = clienteFalso();
    const repo = new PrismaEspecieRepository(c as never);
    const especie = new Especie({ ...FILA_ESPECIE, nombre: 'Perro', activa: false });
    expect(await repo.guardar(especie)).toBe(true);
    expect(c.especie.updateMany).toHaveBeenCalledWith({
      where: { id: 'e-1', clinicaId: 'c-1', version: 3 },
      data: { nombre: 'Perro', activa: false, version: { increment: 1 } },
    });
    c.especie.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await repo.guardar(especie)).toBe(false);
  });

  it('un código repetido de la base se traduce a ESPECIE_DUPLICADA; otros errores pasan', async () => {
    const c = clienteFalso();
    const repo = new PrismaEspecieRepository(c as never);
    const especie = new Especie(FILA_ESPECIE);
    c.especie.create.mockRejectedValueOnce(unicidad());
    await expect(repo.crear(especie)).rejects.toThrow(EspecieDuplicadaError);
    c.especie.create.mockRejectedValueOnce(new Error('caída'));
    await expect(repo.crear(especie)).rejects.toThrow('caída');
    await repo.crear(especie);
    expect(c.especie.create).toHaveBeenLastCalledWith({
      data: { id: 'e-1', clinicaId: 'c-1', codigo: 'CANINO', nombre: 'Canino', activa: true },
    });
  });

  it('sembrar inserta con skipDuplicates (INSERT … ON CONFLICT DO NOTHING)', async () => {
    const c = clienteFalso();
    await new PrismaEspecieRepository(c as never).sembrar([new Especie(FILA_ESPECIE)]);
    expect(c.especie.createMany).toHaveBeenCalledWith({
      data: [{ id: 'e-1', clinicaId: 'c-1', codigo: 'CANINO', nombre: 'Canino', activa: true }],
      skipDuplicates: true,
    });
  });
});

describe('PrismaRazaRepository', () => {
  it('lista y busca con clinicaId; existeNombre compara sin distinguir mayúsculas y excluye la propia raza', async () => {
    const c = clienteFalso();
    const repo = new PrismaRazaRepository(c as never);
    expect((await repo.listar('c-1'))[0]).toBeInstanceOf(Raza);
    expect(c.raza.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { clinicaId: 'c-1' } }),
    );
    await repo.buscar('c-1', 'r-1');
    expect(c.raza.findFirst).toHaveBeenCalledWith({ where: { id: 'r-1', clinicaId: 'c-1' } });

    expect(await repo.existeNombre('c-1', 'e-1', '  Criollo ', 'r-9')).toBe(true);
    expect(c.raza.findFirst).toHaveBeenLastCalledWith({
      where: {
        clinicaId: 'c-1',
        especieId: 'e-1',
        nombre: { equals: 'Criollo', mode: 'insensitive' },
        id: { not: 'r-9' },
      },
      select: { id: true },
    });
    c.raza.findFirst.mockResolvedValueOnce(null);
    expect(await repo.existeNombre('c-1', 'e-1', 'Otro', null)).toBe(false);
    expect(c.raza.findFirst).toHaveBeenLastCalledWith({
      where: {
        clinicaId: 'c-1',
        especieId: 'e-1',
        nombre: { equals: 'Otro', mode: 'insensitive' },
      },
      select: { id: true },
    });
  });

  it('guardar usa la versión; nombres repetidos de la base (carrera) se traducen a RAZA_DUPLICADA', async () => {
    const c = clienteFalso();
    const repo = new PrismaRazaRepository(c as never);
    const raza = new Raza(FILA_RAZA);
    expect(await repo.guardar(raza)).toBe(true);
    expect(c.raza.updateMany).toHaveBeenCalledWith({
      where: { id: 'r-1', clinicaId: 'c-1', version: 2 },
      data: { nombre: 'Criollo', activa: false, version: { increment: 1 } },
    });
    c.raza.updateMany.mockRejectedValueOnce(unicidad());
    await expect(repo.guardar(raza)).rejects.toThrow(RazaDuplicadaError);
    c.raza.create.mockRejectedValueOnce(unicidad());
    await expect(repo.crear(raza)).rejects.toThrow(RazaDuplicadaError);
    c.raza.create.mockRejectedValueOnce(new Error('caída'));
    await expect(repo.crear(raza)).rejects.toThrow('caída');
    await repo.crear(raza);
  });
});

describe('PrismaEsquemaVacunacionRepository', () => {
  const cabecera = {
    id: 'q-1',
    clinicaId: 'c-1',
    especieId: 'e-1',
    nombre: 'Esquema',
    version: 4,
  };

  it('busca por clínica y especie y devuelve la hora de la base', async () => {
    const c = clienteFalso();
    const repo = new PrismaEsquemaVacunacionRepository(c as never);
    expect(await repo.buscarPorEspecie('c-1', 'e-1')).toEqual({
      ...cabecera,
      actualizadoEn: FILA_ESQUEMA.actualizadoEn,
    });
    expect(c.esquemaVacunacion.findFirst).toHaveBeenCalledWith({
      where: { clinicaId: 'c-1', especieId: 'e-1' },
    });
    c.esquemaVacunacion.findFirst.mockResolvedValueOnce(null);
    expect(await repo.buscarPorEspecie('c-1', 'e-1')).toBeNull();
  });

  it('crear guarda el autor; dos altas en carrera → VERSION_EN_CONFLICTO', async () => {
    const c = clienteFalso();
    const repo = new PrismaEsquemaVacunacionRepository(c as never);
    await repo.crear(cabecera, 'u-1', comoTx(c));
    expect(c.esquemaVacunacion.create).toHaveBeenCalledWith({
      data: {
        id: 'q-1',
        clinicaId: 'c-1',
        especieId: 'e-1',
        nombre: 'Esquema',
        actualizadoPor: 'u-1',
      },
    });
    c.esquemaVacunacion.create.mockRejectedValueOnce(unicidad());
    await expect(repo.crear(cabecera, 'u-1', comoTx(c))).rejects.toThrow(VersionEnConflictoError);
    c.esquemaVacunacion.create.mockRejectedValueOnce(new Error('caída'));
    await expect(repo.crear(cabecera, 'u-1', comoTx(c))).rejects.toThrow('caída');
  });

  it('guardar compara la versión, deja el autor y devuelve false si otra persona se adelantó', async () => {
    const c = clienteFalso();
    const repo = new PrismaEsquemaVacunacionRepository(c as never);
    expect(await repo.guardar(cabecera, 'u-2', comoTx(c))).toBe(true);
    expect(c.esquemaVacunacion.updateMany).toHaveBeenCalledWith({
      where: { id: 'q-1', clinicaId: 'c-1', version: 4 },
      data: { nombre: 'Esquema', actualizadoPor: 'u-2', version: { increment: 1 } },
    });
    c.esquemaVacunacion.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await repo.guardar(cabecera, 'u-2', comoTx(c))).toBe(false);
  });
});

describe('PrismaEsquemaDosisRepository', () => {
  const dosis = (id: string, codigo: string, activa = true, intervaloDias: number | null = null) =>
    new DosisEsquema({
      id,
      dosisCodigo: codigo,
      nombre: codigo,
      orden: 1,
      edadMinimaSemanas: 6,
      intervaloDias,
      activa,
    });

  it('lista con clinicaId y esquemaId, por orden y código, y devuelve el dominio', async () => {
    const c = clienteFalso();
    const lista = await new PrismaEsquemaDosisRepository(c as never).listar('c-1', 'q-1');
    expect(lista[0]).toBeInstanceOf(DosisEsquema);
    expect(lista[0]).toMatchObject({
      dosisCodigo: 'RABIA',
      intervaloDias: null,
      edadMinimaSemanas: 12,
    });
    expect(c.esquemaDosis.findMany).toHaveBeenCalledWith({
      where: { clinicaId: 'c-1', esquemaId: 'q-1' },
      orderBy: [{ orden: 'asc' }, { codigo: 'asc' }],
    });
  });

  it('guardar actualiza (sin borrar) las dosis que existen y crea las nuevas, siempre con clinicaId', async () => {
    const c = clienteFalso();
    c.esquemaDosis.findMany.mockResolvedValueOnce([{ id: 'd-1' }]);
    await new PrismaEsquemaDosisRepository(c as never).guardar(
      'c-1',
      'q-1',
      [dosis('d-1', 'RABIA', false, 365), dosis('d-2', 'TRIPLE', true, null)],
      comoTx(c),
    );
    expect(c.esquemaDosis.updateMany).toHaveBeenCalledTimes(1);
    expect(c.esquemaDosis.updateMany).toHaveBeenCalledWith({
      where: { id: 'd-1', clinicaId: 'c-1', esquemaId: 'q-1' },
      data: { nombre: 'RABIA', orden: 1, edadMinimaSemanas: 6, intervaloDias: 365, activa: false },
    });
    expect(c.esquemaDosis.create).toHaveBeenCalledTimes(1);
    expect(c.esquemaDosis.create).toHaveBeenCalledWith({
      data: {
        id: 'd-2',
        clinicaId: 'c-1',
        esquemaId: 'q-1',
        codigo: 'TRIPLE',
        nombre: 'TRIPLE',
        orden: 1,
        edadMinimaSemanas: 6,
        intervaloDias: null,
        activa: true,
      },
    });
  });
});

describe('GeneradorIdCrypto', () => {
  it('genera uuid v4 distintos', () => {
    const g = new GeneradorIdCrypto();
    const a = g.nuevoId();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(g.nuevoId()).not.toBe(a);
  });
});

describe('validación de los cuerpos HTTP', () => {
  const pipe = crearPipeValidacion();
  const validar = async <T>(tipo: new () => T, valor: object) =>
    pipe.transform(valor, { type: 'body', metatype: tipo });
  const campos = async (tipo: new () => object, valor: object): Promise<string[]> => {
    try {
      await validar(tipo, valor);
    } catch (error) {
      const detalles = (error as { detalles?: Array<{ campo: string }> }).detalles ?? [];
      return [...new Set(detalles.map((d) => d.campo))];
    }
    return [];
  };

  it('CrearEspecieDto recorta el nombre y valida el código', async () => {
    expect(
      await validar(CrearEspecieDto, { codigo: ' EQUINO ', nombre: ' Equino ' }),
    ).toMatchObject({
      codigo: 'EQUINO',
      nombre: 'Equino',
    });
    expect(await campos(CrearEspecieDto, { codigo: 'eq', nombre: '' })).toEqual([
      'codigo',
      'nombre',
    ]);
  });

  it('ActualizarEspecieDto y ActualizarRazaDto exigen nombre, activa y versión desde 1', async () => {
    expect(await campos(ActualizarEspecieDto, {})).toEqual(['nombre', 'activa', 'version']);
    expect(await campos(ActualizarEspecieDto, { nombre: 'X', activa: true, version: 0 })).toEqual([
      'version',
    ]);
    expect(await campos(ActualizarRazaDto, { nombre: 'X', activa: 'si', version: 1 })).toEqual([
      'activa',
    ]);
    expect(await campos(CrearRazaDto, { nombre: 'X', activa: true })).toEqual(['activa']);
  });

  it('ReemplazarEsquemaDto valida las dosis anidadas con su posición y acepta intervalo nulo u omitido', async () => {
    const buena = {
      nombre: 'Esquema',
      dosis: [
        {
          dosisCodigo: 'RABIA',
          nombre: 'Rabia',
          orden: 1,
          edadMinimaSemanas: 12,
          intervaloDias: null,
        },
        { dosisCodigo: 'TRIPLE', nombre: 'Triple', orden: 2, edadMinimaSemanas: 6 },
      ],
    };
    await expect(validar(ReemplazarEsquemaDto, buena)).resolves.toBeDefined();
    expect(
      await campos(ReemplazarEsquemaDto, {
        nombre: 'Esquema',
        dosis: [
          { dosisCodigo: 'x', nombre: '', orden: 0, edadMinimaSemanas: -1, intervaloDias: 0 },
        ],
      }),
    ).toEqual([
      'dosis.0.dosisCodigo',
      'dosis.0.nombre',
      'dosis.0.orden',
      'dosis.0.edadMinimaSemanas',
      'dosis.0.intervaloDias',
    ]);
    expect(await campos(ReemplazarEsquemaDto, { nombre: 'X' })).toEqual(['dosis']);
    expect(await campos(ReemplazarEsquemaDto, { ...buena, version: -1 })).toEqual(['version']);
  });

  it('ConsultaEspeciesDto convierte "true" y "false" y rechaza otros valores', async () => {
    const consulta = (valor: object) =>
      pipe.transform(valor, { type: 'query', metatype: ConsultaEspeciesDto });
    expect(await consulta({ incluirInactivas: 'true' })).toMatchObject({ incluirInactivas: true });
    expect(await consulta({ incluirInactivas: 'false' })).toMatchObject({
      incluirInactivas: false,
    });
    expect(await consulta({})).toBeDefined();
    await expect(consulta({ incluirInactivas: 'x' })).rejects.toThrow();
  });
});
