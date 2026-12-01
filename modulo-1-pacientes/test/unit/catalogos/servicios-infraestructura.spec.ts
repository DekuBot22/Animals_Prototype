// Feature M1-002
// Adaptadores de M1-002: acceso a datos Prisma (con un cliente falso) y validación de los cuerpos
// HTTP. La prueba contra PostgreSQL real está en test/integration/catalogos/.
import { Prisma } from '@prisma/client';
import { CodigoServicioDuplicadoError } from '../../../src/domain/errors/codigo-servicio-duplicado.error';
import { HistorialPrecio } from '../../../src/domain/model/catalogos/historial-precio';
import { PrecioBase } from '../../../src/domain/model/catalogos/precio-base';
import { PreciosPorTamano } from '../../../src/domain/model/catalogos/precios-por-tamano';
import { ServicioClinico } from '../../../src/domain/model/catalogos/servicio-clinico';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import {
  ArchivarServicioDto,
  ConsultaServiciosDto,
  CrearServicioDto,
  EditarServicioDto,
} from '../../../src/infrastructure/adapters/in/http/catalogos/servicios.dto';
import { crearPipeValidacion } from '../../../src/infrastructure/adapters/in/http/validacion/pipe-validacion';
import { PrismaServicioPrecioHistorialRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-servicio-precio-historial.repository';
import { PrismaServicioRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-servicio.repository';

const FILA = {
  id: 's-1',
  clinicaId: 'c-1',
  codigo: 'CONS-GEN',
  nombre: 'Consulta general',
  categoria: 'CONSULTA',
  duracionMin: 30,
  agendable: true,
  requiereConsentimiento: false,
  precioBase: new Prisma.Decimal('60000'),
  preciosPorTamano: { GRANDE: '70000.00' } as unknown,
  categoriaImpuesto: 'GENERAL',
  activo: true,
  archivadoEn: null as Date | null,
  version: 3,
  creadoPor: 'u-1',
  creadoEn: new Date('2026-12-01T15:00:00Z'),
  actualizadoPor: 'u-1',
  actualizadoEn: new Date('2026-12-01T20:30:00Z'),
};
const FILA_HISTORIAL = {
  id: 'h-1',
  clinicaId: 'c-1',
  servicioId: 's-1',
  precioAnterior: new Prisma.Decimal('60000'),
  precioNuevo: new Prisma.Decimal('65000.5'),
  preciosTamanoAnterior: {},
  preciosTamanoNuevo: { GRANDE: '70000.00' },
  cambiadoPor: 'u-1',
  cambiadoPorNombre: 'Ana',
  cambiadoEn: new Date('2026-12-01T20:30:00Z'),
};

function clienteFalso() {
  return {
    servicio: {
      findMany: jest.fn(async (..._a: unknown[]) => [FILA]),
      findFirst: jest.fn(async (..._a: unknown[]) => FILA as typeof FILA | null),
      count: jest.fn(async (..._a: unknown[]) => 1),
      create: jest.fn(async (..._a: unknown[]) => ({})),
      updateMany: jest.fn(async (..._a: unknown[]) => ({ count: 1 })),
    },
    servicioPrecioHistorial: {
      findMany: jest.fn(async (..._a: unknown[]) => [FILA_HISTORIAL]),
      create: jest.fn(async (..._a: unknown[]) => ({})),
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
const servicio = (cambios: Record<string, unknown> = {}) =>
  ServicioClinico.crear({
    id: 's-1',
    clinicaId: 'c-1',
    codigo: 'CONS-GEN',
    nombre: 'Consulta general',
    categoria: 'CONSULTA',
    duracionMin: 30,
    agendable: true,
    precioBase: '60000',
    preciosPorTamano: { GRANDE: '70000' },
    categoriaImpuesto: 'GENERAL',
    ...cambios,
  });

describe('PrismaServicioRepository', () => {
  it('buscar y buscarNoArchivado filtran por clinicaId y devuelven el dominio con el precio exacto', async () => {
    const c = clienteFalso();
    const repo = new PrismaServicioRepository(c as never);
    const s = await repo.buscar('c-1', 's-1');
    expect(c.servicio.findFirst).toHaveBeenLastCalledWith({
      where: { id: 's-1', clinicaId: 'c-1' },
    });
    expect(s).toBeInstanceOf(ServicioClinico);
    expect(s?.precioBase.valor).toBe('60000.00');
    expect(s?.preciosPorTamano.aObjeto()).toEqual({ GRANDE: '70000.00' });
    expect(s).toMatchObject({ version: 3, actualizadoEn: FILA.actualizadoEn });
    await repo.buscarNoArchivado('c-1', 's-1');
    expect(c.servicio.findFirst).toHaveBeenLastCalledWith({
      where: { id: 's-1', clinicaId: 'c-1', archivadoEn: null },
    });
    c.servicio.findFirst.mockResolvedValueOnce(null);
    expect(await repo.buscarNoArchivado('c-1', 'otro')).toBeNull();
  });

  it('listar siempre filtra por clinicaId; sin incluirArchivados pide archivadoEn nulo; q busca en nombre y código', async () => {
    const c = clienteFalso();
    const repo = new PrismaServicioRepository(c as never);
    const pagina = await repo.listar(
      'c-1',
      { incluirArchivados: false },
      { pagina: 2, tamanoPagina: 10 },
    );
    expect(pagina).toMatchObject({ pagina: 2, tamanoPagina: 10, total: 1 });
    expect(pagina.items[0]).toBeInstanceOf(ServicioClinico);
    expect(c.servicio.findMany).toHaveBeenLastCalledWith({
      where: { clinicaId: 'c-1', archivadoEn: null },
      orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
      skip: 10,
      take: 10,
    });
    await repo.listar(
      'c-1',
      { incluirArchivados: true, categoria: 'CIRUGIA', q: 'es' },
      { pagina: 1, tamanoPagina: 20 },
    );
    expect(c.servicio.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          clinicaId: 'c-1',
          categoria: 'CIRUGIA',
          OR: [
            { nombre: { contains: 'es', mode: 'insensitive' } },
            { codigo: { contains: 'es', mode: 'insensitive' } },
          ],
        },
      }),
    );
    expect(c.servicio.count).toHaveBeenLastCalledWith({
      where: expect.objectContaining({ clinicaId: 'c-1' }),
    });
  });

  it('usa el cliente de la transacción cuando hay una', async () => {
    const sinTx = clienteFalso();
    const conTx = clienteFalso();
    await new PrismaServicioRepository(sinTx as never).buscar('c-1', 's-1', comoTx(conTx));
    expect(conTx.servicio.findFirst).toHaveBeenCalledTimes(1);
    expect(sinTx.servicio.findFirst).not.toHaveBeenCalled();
  });

  it('crear guarda el importe como texto exacto y el autor; un código repetido (índice parcial) es CODIGO_SERVICIO_DUPLICADO', async () => {
    const c = clienteFalso();
    const repo = new PrismaServicioRepository(c as never);
    await repo.crear(servicio(), 'u-9');
    const { data } = c.servicio.create.mock.calls[0][0] as { data: Record<string, unknown> };
    expect(data).toMatchObject({
      id: 's-1',
      clinicaId: 'c-1',
      precioBase: '60000.00',
      preciosPorTamano: { GRANDE: '70000.00' },
      activo: true,
      archivadoEn: null,
      creadoPor: 'u-9',
      actualizadoPor: 'u-9',
    });
    expect(typeof data.precioBase).toBe('string');
    c.servicio.create.mockRejectedValueOnce(unicidad());
    await expect(repo.crear(servicio(), 'u-9')).rejects.toThrow(CodigoServicioDuplicadoError);
    c.servicio.create.mockRejectedValueOnce(new Error('caída'));
    await expect(repo.crear(servicio(), 'u-9')).rejects.toThrow('caída');
  });

  it('guardar compara la versión y que siga sin archivar en el where, deja el autor y devuelve false si otra persona se adelantó', async () => {
    const c = clienteFalso();
    const repo = new PrismaServicioRepository(c as never);
    const s = new ServicioClinico({ ...servicio(), version: 3 }).archivar(
      new Date('2026-12-02T00:00:00Z'),
    );
    expect(await repo.guardar(s, 'u-2')).toBe(true);
    const llamada = c.servicio.updateMany.mock.calls[0][0] as {
      where: unknown;
      data: Record<string, unknown>;
    };
    expect(llamada.where).toEqual({ id: 's-1', clinicaId: 'c-1', version: 3, archivadoEn: null });
    expect(llamada.data).toMatchObject({
      activo: false,
      archivadoEn: new Date('2026-12-02T00:00:00Z'),
      actualizadoPor: 'u-2',
      version: { increment: 1 },
    });
    expect(llamada.data).not.toHaveProperty('codigo');
    c.servicio.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await repo.guardar(s, 'u-2')).toBe(false);
  });
});

describe('PrismaServicioPrecioHistorialRepository', () => {
  const entrada = () =>
    new HistorialPrecio({
      id: 'h-1',
      clinicaId: 'c-1',
      servicioId: 's-1',
      precioAnterior: PrecioBase.de('60000'),
      precioNuevo: PrecioBase.de('65000.5'),
      preciosPorTamanoAnterior: PreciosPorTamano.vacio(),
      preciosPorTamanoNuevo: PreciosPorTamano.de({ GRANDE: '70000' }),
      cambiadoPor: 'u-1',
      cambiadoPorNombre: 'Ana',
      cambiadoEn: null,
    });

  it('agregar solo inserta (importes como texto) y deja la fecha a la base', async () => {
    const c = clienteFalso();
    await new PrismaServicioPrecioHistorialRepository(c as never).agregar(entrada(), comoTx(c));
    expect(c.servicioPrecioHistorial.create).toHaveBeenCalledWith({
      data: {
        id: 'h-1',
        clinicaId: 'c-1',
        servicioId: 's-1',
        precioAnterior: '60000.00',
        precioNuevo: '65000.50',
        preciosTamanoAnterior: {},
        preciosTamanoNuevo: { GRANDE: '70000.00' },
        cambiadoPor: 'u-1',
        cambiadoPorNombre: 'Ana',
      },
    });
  });

  it('listar filtra por clinicaId y servicio, del más reciente al más antiguo, y devuelve el dominio', async () => {
    const c = clienteFalso();
    const lista = await new PrismaServicioPrecioHistorialRepository(c as never).listar(
      'c-1',
      's-1',
    );
    expect(c.servicioPrecioHistorial.findMany).toHaveBeenCalledWith({
      where: { clinicaId: 'c-1', servicioId: 's-1' },
      orderBy: [{ cambiadoEn: 'desc' }, { id: 'desc' }],
    });
    expect(lista[0]).toBeInstanceOf(HistorialPrecio);
    expect(lista[0].precioNuevo.valor).toBe('65000.50');
    expect(lista[0].cambiadoEn).toEqual(FILA_HISTORIAL.cambiadoEn);
  });
});

describe('validación de los cuerpos HTTP de servicios', () => {
  const pipe = crearPipeValidacion();
  const validar = async <T>(
    tipo: new () => T,
    valor: object,
    tipoDeParam: 'body' | 'query' = 'body',
  ) => pipe.transform(valor, { type: tipoDeParam, metatype: tipo });
  const campos = async (tipo: new () => object, valor: object): Promise<string[]> => {
    try {
      await validar(tipo, valor);
    } catch (error) {
      const detalles = (error as { detalles?: Array<{ campo: string }> }).detalles ?? [];
      return [...new Set(detalles.map((d) => d.campo))];
    }
    return [];
  };
  const valido = {
    codigo: 'CONS-GEN',
    nombre: 'Consulta general',
    categoria: 'CONSULTA',
    duracionMin: 30,
    agendable: true,
    precioBase: '60000.00',
    categoriaImpuesto: 'GENERAL',
  };
  const { codigo: _codigo, ...sinCodigo } = valido;

  it('CrearServicioDto recorta, acepta el mínimo y deja pasar los importes al dominio (como texto o no)', async () => {
    expect(
      await validar(CrearServicioDto, { ...valido, codigo: ' CONS-GEN ', nombre: ' X ' }),
    ).toMatchObject({
      codigo: 'CONS-GEN',
      nombre: 'X',
    });
    expect(await campos(CrearServicioDto, { ...valido, precioBase: 60000 })).toEqual([]);
    expect(
      await campos(CrearServicioDto, { ...valido, preciosPorTamano: { GRANDE: '1' } }),
    ).toEqual([]);
  });

  it('CrearServicioDto señala los campos malos o ausentes', async () => {
    expect(
      (
        await campos(CrearServicioDto, {
          codigo: 'x',
          nombre: '',
          categoria: 'Z',
          duracionMin: '30',
          agendable: 'si',
          categoriaImpuesto: 'Q',
        })
      ).sort(),
    ).toEqual([
      'agendable',
      'categoria',
      'categoriaImpuesto',
      'codigo',
      'duracionMin',
      'nombre',
      'precioBase',
    ]);
    expect(await campos(CrearServicioDto, { ...valido, preciosPorTamano: [] })).toEqual([
      'preciosPorTamano',
    ]);
    expect(await campos(CrearServicioDto, { ...valido, requiereConsentimiento: 'no' })).toEqual([
      'requiereConsentimiento',
    ]);
    expect(await campos(CrearServicioDto, { ...valido, extra: 1 })).toEqual(['extra']);
  });

  it('EditarServicioDto exige la versión desde 1 y no acepta el código', async () => {
    expect(await campos(EditarServicioDto, { ...sinCodigo, version: 1 })).toEqual([]);
    expect(await campos(EditarServicioDto, { ...sinCodigo, version: 0 })).toEqual(['version']);
    expect(await campos(EditarServicioDto, sinCodigo)).toEqual(['version']);
    expect(await campos(EditarServicioDto, { ...sinCodigo, version: 1, codigo: 'OTRO' })).toEqual([
      'codigo',
    ]);
  });

  it('ArchivarServicioDto exige la versión', async () => {
    expect(await campos(ArchivarServicioDto, { version: 2 })).toEqual([]);
    expect(await campos(ArchivarServicioDto, {})).toEqual(['version']);
    expect(await campos(ArchivarServicioDto, { version: 'a' })).toEqual(['version']);
  });

  it('ConsultaServiciosDto convierte "true" y "false", valida la categoría y rechaza otros valores', async () => {
    expect(
      await validar(
        ConsultaServiciosDto,
        { incluirArchivados: 'true', categoria: 'CIRUGIA' },
        'query',
      ),
    ).toMatchObject({
      incluirArchivados: true,
      categoria: 'CIRUGIA',
    });
    expect(await campos(ConsultaServiciosDto, { incluirArchivados: 'quizá' })).toEqual([
      'incluirArchivados',
    ]);
    expect(await campos(ConsultaServiciosDto, { categoria: 'NADA' })).toEqual(['categoria']);
  });
});
