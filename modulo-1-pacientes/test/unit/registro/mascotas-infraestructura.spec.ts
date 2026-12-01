// Feature M1-004
// Feature M1-005
// Adaptadores de M1-004: acceso a datos Prisma de mascotas y del historial de tutor (con un cliente
// falso) y validación de los cuerpos HTTP. La prueba contra PostgreSQL real está en
// test/integration/registro/gestionar-mascotas.repository.spec.ts.
import { Prisma } from '@prisma/client';
import { HistorialTutor } from '../../../src/domain/model/registro/historial-tutor';
import { MicrochipDuplicadoError } from '../../../src/domain/errors/microchip-duplicado.error';
import { Mascota } from '../../../src/domain/model/registro/mascota';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import {
  CambiarTutorDto,
  EditarMascotaDto,
  RegistrarMascotaDto,
} from '../../../src/infrastructure/adapters/in/http/registro/mascotas.dto';
import { crearPipeValidacion } from '../../../src/infrastructure/adapters/in/http/validacion/pipe-validacion';
import { PrismaMascotaTutorHistorialRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-mascota-tutor-historial.repository';
import { PrismaMascotaRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-mascota.repository';
import { unaMascota } from '../../support/mascota-ejemplo';

const FILA = {
  id: 'm-1',
  clinicaId: 'c-1',
  tutorId: 't-1',
  numeroHistoria: 'HC-000124',
  nombre: 'Luna',
  especieId: 'e-1',
  razaId: null as string | null,
  sexo: 'HEMBRA',
  fechaNacimiento: new Date('2023-05-14T00:00:00.000Z') as Date | null,
  fechaNacimientoEstimada: true,
  color: null as string | null,
  microchip: '985112003456789' as string | null,
  esterilizado: false,
  tamano: 'MEDIANO',
  pesoKg: new Prisma.Decimal('12') as Prisma.Decimal | null,
  alergias: 'Penicilina' as string | null,
  condicionesCronicas: null as string | null,
  alertaComportamiento: null as string | null,
  estado: 'ACTIVA',
  fechaFallecimiento: null,
  causaFallecimiento: null,
  fallecimientoRegistradoPor: null,
  fallecimientoRegistradoEn: null,
  version: 3,
  creadoPor: 'u-1',
  creadoEn: new Date('2026-12-01T15:00:00Z'),
  actualizadoPor: 'u-1',
  actualizadoEn: new Date('2026-12-03T15:00:00Z'),
};

function clienteFalso() {
  return {
    mascota: {
      findFirst: jest.fn(async (..._a: unknown[]) => FILA as typeof FILA | null),
      findMany: jest.fn(async (..._a: unknown[]) => [FILA]),
      create: jest.fn(async (..._a: unknown[]) => ({})),
      updateMany: jest.fn(async (..._a: unknown[]) => ({ count: 1 })),
      groupBy: jest.fn(async (..._a: unknown[]) => [{ tutorId: 't-1', _count: { _all: 2 } }]),
    },
    mascotaTutorHistorial: {
      create: jest.fn(async (..._a: unknown[]) => ({})),
      findMany: jest.fn(async (..._a: unknown[]) => [
        {
          id: 'h-1',
          clinicaId: 'c-1',
          mascotaId: 'm-1',
          tutorAnteriorId: 't-1',
          tutorNuevoId: 't-2',
          cambiadoPor: 'u-1',
          cambiadoEn: new Date('2026-12-03T15:00:00Z'),
        },
      ]),
    },
  };
}
type ClienteFalso = ReturnType<typeof clienteFalso>;
const comoTx = (c: ClienteFalso) => c as unknown as ContextoTransaccion;
const repo = (c: ClienteFalso) => new PrismaMascotaRepository(c as never);
const unicidad = (target: string[]) =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed 985112003456789', {
    code: 'P2002',
    clientVersion: 'test',
    meta: { target },
  });

describe('PrismaMascotaRepository', () => {
  it('buscar, listar y contar siempre filtran por clinicaId', async () => {
    const c = clienteFalso();
    const r = repo(c);
    await r.buscar('c-1', 'm-1', comoTx(c));
    expect(c.mascota.findFirst).toHaveBeenCalledWith({ where: { id: 'm-1', clinicaId: 'c-1' } });
    await r.listarPorTutor('c-1', 't-1', comoTx(c));
    expect(c.mascota.findMany).toHaveBeenCalledWith({
      where: { clinicaId: 'c-1', tutorId: 't-1' },
      orderBy: [{ nombre: 'asc' }, { numeroHistoria: 'asc' }],
    });
    await r.contarActivasPorTutor('c-1', ['t-1', 't-2'], comoTx(c));
    expect(c.mascota.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { clinicaId: 'c-1', tutorId: { in: ['t-1', 't-2'] }, estado: 'ACTIVA' },
      }),
    );
  });

  it('la fila se vuelve una Mascota: peso con 2 decimales, fecha YYYY-MM-DD y tipos del dominio', async () => {
    const c = clienteFalso();
    const m = await repo(c).buscar('c-1', 'm-1', comoTx(c));
    expect(m).toBeInstanceOf(Mascota);
    expect(m).toMatchObject({
      numeroHistoria: 'HC-000124',
      pesoKg: '12.00',
      fechaNacimiento: '2023-05-14',
      fechaNacimientoEstimada: true,
      version: 3,
      estado: 'ACTIVA',
    });
    c.mascota.findFirst.mockResolvedValueOnce(null);
    expect(await repo(c).buscar('c-1', 'x', comoTx(c))).toBeNull();
    c.mascota.findFirst.mockResolvedValueOnce({ ...FILA, pesoKg: null, fechaNacimiento: null });
    expect(await repo(c).buscar('c-1', 'm-1', comoTx(c))).toMatchObject({
      pesoKg: null,
      fechaNacimiento: null,
    });
  });

  it('contarActivasPorTutor devuelve 0 para los tutores sin mascotas activas y no consulta con la lista vacía', async () => {
    const c = clienteFalso();
    const cuentas = await repo(c).contarActivasPorTutor('c-1', ['t-1', 't-2'], comoTx(c));
    expect([...cuentas]).toEqual([
      ['t-1', 2],
      ['t-2', 0],
    ]);
    c.mascota.groupBy.mockClear();
    expect((await repo(c).contarActivasPorTutor('c-1', [], comoTx(c))).size).toBe(0);
    expect(c.mascota.groupBy).not.toHaveBeenCalled();
  });

  it('guardar compara clínica y versión, sube la versión en uno y no toca el número de historia', async () => {
    const c = clienteFalso();
    const r = repo(c);
    expect(await r.guardar(unaMascota({ tutorId: 't-2' }), 'u-2', comoTx(c))).toBe(true);
    const arg = c.mascota.updateMany.mock.calls[0][0] as {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    };
    expect(arg.where).toEqual({ id: 'm-1', clinicaId: 'c-1', version: 1 });
    expect(arg.data).toMatchObject({
      tutorId: 't-2',
      pesoKg: '12.00',
      fechaNacimiento: new Date('2023-05-14T00:00:00.000Z'),
      actualizadoPor: 'u-2',
      actualizadoEn: new Date('2026-12-03T15:00:00Z'),
      version: { increment: 1 },
    });
    expect(arg.data).not.toHaveProperty('numeroHistoria');
    expect(arg.data).not.toHaveProperty('creadoPor');
    c.mascota.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await r.guardar(unaMascota(), 'u-2', comoTx(c))).toBe(false);
  });

  it('crear escribe el número de historia, quién la creó y el estado; no hay ningún borrado', async () => {
    const c = clienteFalso();
    await repo(c).crear(unaMascota({ numeroHistoria: 'HC-000124' }), 'u-9', comoTx(c));
    expect(c.mascota.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: 'm-1',
        clinicaId: 'c-1',
        numeroHistoria: 'HC-000124',
        estado: 'ACTIVA',
        creadoPor: 'u-9',
        actualizadoPor: 'u-9',
      }),
    });
    expect(Object.keys(c.mascota)).not.toContain('delete');
  });

  it('la violación del índice único del microchip (P2002) al crear o guardar es MICROCHIP_DUPLICADO', async () => {
    const c = clienteFalso();
    c.mascota.create.mockRejectedValueOnce(unicidad(['clinica_id', 'microchip']));
    await expect(repo(c).crear(unaMascota(), 'u-1', comoTx(c))).rejects.toThrow(
      MicrochipDuplicadoError,
    );
    c.mascota.updateMany.mockRejectedValueOnce(unicidad(['clinica_id', 'microchip']));
    await expect(repo(c).guardar(unaMascota(), 'u-1', comoTx(c))).rejects.toThrow(
      MicrochipDuplicadoError,
    );
  });

  it('otra violación única (el número de historia) NO es un microchip duplicado: es un fallo genérico', async () => {
    const c = clienteFalso();
    c.mascota.create.mockRejectedValueOnce(unicidad(['clinica_id', 'numero_historia']));
    const error = await repo(c)
      .crear(unaMascota(), 'u-1', comoTx(c))
      .catch((e: Error) => e);
    expect(error).not.toBeInstanceOf(MicrochipDuplicadoError);
    expect((error as Error).message).toBe('Falló el acceso a datos de mascotas (P2002)');
  });

  it('privacidad: otro fallo de Prisma no deja pasar el mensaje original (trae datos de la consulta)', async () => {
    const c = clienteFalso();
    c.mascota.create.mockRejectedValueOnce(
      new Prisma.PrismaClientValidationError('Argument microchip: 985112003456789', {
        clientVersion: 'test',
      }),
    );
    const error = await repo(c)
      .crear(unaMascota(), 'u-1', comoTx(c))
      .catch((e: Error) => e);
    expect((error as Error).message).toBe(
      'Falló el acceso a datos de mascotas (PrismaClientValidationError)',
    );
    expect(String((error as Error).stack)).not.toContain('985112003456789');
  });
});

describe('PrismaMascotaTutorHistorialRepository', () => {
  const historial = () =>
    HistorialTutor.registrar({
      id: 'h-1',
      clinicaId: 'c-1',
      mascotaId: 'm-1',
      tutorAnteriorId: 't-1',
      tutorNuevoId: 't-2',
      cambiadoPor: 'u-1',
      cambiadoEn: new Date('2026-12-03T15:00:00Z'),
    });

  it('agrega una fila con todos sus datos y lista por clínica y mascota, del más reciente al más antiguo', async () => {
    const c = clienteFalso();
    const r = new PrismaMascotaTutorHistorialRepository(c as never);
    await r.agregar(historial(), comoTx(c));
    expect(c.mascotaTutorHistorial.create).toHaveBeenCalledWith({
      data: {
        id: 'h-1',
        clinicaId: 'c-1',
        mascotaId: 'm-1',
        tutorAnteriorId: 't-1',
        tutorNuevoId: 't-2',
        cambiadoPor: 'u-1',
        cambiadoEn: new Date('2026-12-03T15:00:00Z'),
      },
    });
    const lista = await r.listarPorMascota('c-1', 'm-1', comoTx(c));
    expect(c.mascotaTutorHistorial.findMany).toHaveBeenCalledWith({
      where: { clinicaId: 'c-1', mascotaId: 'm-1' },
      orderBy: [{ cambiadoEn: 'desc' }, { id: 'asc' }],
    });
    expect(lista[0]).toBeInstanceOf(HistorialTutor);
    expect(Object.keys(c.mascotaTutorHistorial).sort()).toEqual(['create', 'findMany']);
  });

  it('un fallo de Prisma sale sin su mensaje original', async () => {
    const c = clienteFalso();
    c.mascotaTutorHistorial.create.mockRejectedValueOnce(
      new Error('datos privados de la consulta'),
    );
    const error = await new PrismaMascotaTutorHistorialRepository(c as never)
      .agregar(historial(), comoTx(c))
      .catch((e: Error) => e);
    expect((error as Error).message).toBe('Falló el acceso a datos del historial de tutor (Error)');
  });
});

describe('DTOs de mascotas', () => {
  const pipe = crearPipeValidacion();
  const validar = <T>(tipo: new () => T, valor: unknown) =>
    pipe.transform(valor, { type: 'body', metatype: tipo as never });
  const UUID = '0b8f0d7e-5a8e-4c2b-9b1d-2f6a4e1c3b55';
  const minimo = {
    nombre: 'Luna',
    especieId: UUID,
    sexo: 'HEMBRA',
    esterilizado: false,
    tamano: 'MEDIANO',
  };

  it('acepta un cuerpo completo y uno mínimo; registrar exige el tutor y editar la versión', async () => {
    await expect(validar(RegistrarMascotaDto, { ...minimo, tutorId: UUID })).resolves.toBeDefined();
    await expect(validar(RegistrarMascotaDto, minimo)).rejects.toThrow();
    await expect(validar(EditarMascotaDto, minimo)).rejects.toThrow();
    await expect(validar(EditarMascotaDto, { ...minimo, version: 1 })).resolves.toBeDefined();
    await expect(validar(EditarMascotaDto, { ...minimo, version: 0 })).rejects.toThrow();
    await expect(
      validar(RegistrarMascotaDto, {
        ...minimo,
        tutorId: UUID,
        razaId: UUID,
        fechaNacimiento: '2023-05-14',
        fechaNacimientoEstimada: true,
        color: 'Café',
        microchip: '985112003456789',
        pesoKg: '12.00',
        alergias: 'Penicilina',
        condicionesCronicas: null,
        alertaComportamiento: 'Muerde',
      }),
    ).resolves.toBeDefined();
  });

  it('rechaza campos desconocidos (incluidos número de historia, estado y clínica) y ids que no son uuid', async () => {
    const ok = { ...minimo, tutorId: UUID };
    for (const extra of [
      { numeroHistoria: 'HC-1' },
      { estado: 'FALLECIDA' },
      { clinicaId: UUID },
    ]) {
      await expect(validar(RegistrarMascotaDto, { ...ok, ...extra })).rejects.toThrow();
    }
    await expect(validar(RegistrarMascotaDto, { ...ok, tutorId: 'abc' })).rejects.toThrow();
    await expect(validar(RegistrarMascotaDto, { ...ok, especieId: 'abc' })).rejects.toThrow();
    await expect(validar(RegistrarMascotaDto, { ...ok, razaId: 'abc' })).rejects.toThrow();
    await expect(
      validar(EditarMascotaDto, { ...minimo, version: 1, tutorId: UUID }),
    ).rejects.toThrow();
    await expect(validar(RegistrarMascotaDto, { ...ok, nombre: 5 })).rejects.toThrow();
    await expect(
      validar(RegistrarMascotaDto, { ...ok, fechaNacimientoEstimada: 'si' }),
    ).rejects.toThrow();
  });

  it('cambiar el tutor pide el tutor (uuid) y la versión', async () => {
    await expect(validar(CambiarTutorDto, { tutorId: UUID, version: 2 })).resolves.toBeDefined();
    await expect(validar(CambiarTutorDto, { tutorId: UUID })).rejects.toThrow();
    await expect(validar(CambiarTutorDto, { version: 2 })).rejects.toThrow();
    await expect(validar(CambiarTutorDto, { tutorId: 'x', version: 2 })).rejects.toThrow();
  });
});
