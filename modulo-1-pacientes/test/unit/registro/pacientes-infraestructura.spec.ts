// Feature M1-006
// Acceso a datos de la búsqueda de pacientes con un cliente Prisma falso (sin base de datos): el
// SQL crudo filtra por `clinica_id` en cada tabla, enlaza el texto como parámetro y escapa los
// comodines, la fila se traduce al contrato y un fallo no repite lo buscado. Y los DTO.
import { Prisma } from '@prisma/client';
import {
  PrismaPacienteBusquedaRepository,
  resumenDeFila,
} from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-paciente-busqueda.repository';
import { crearClienteSqlFalso } from '../../support/sql-falso';

const FILA = {
  mascotaId: 'm-1',
  numeroHistoria: 'HC-000001',
  nombre: 'Luna',
  especieCodigo: 'CANINO',
  especieNombre: 'Canino',
  raza: null,
  tamano: 'MEDIANO',
  estado: 'ACTIVA',
  tutorId: 't-1',
  nombres: 'Ana',
  apellidos: 'Pérez',
  tipoDocumento: 'CC',
  numeroDocumento: '1082345678',
  telefono: null,
};

describe('PrismaPacienteBusquedaRepository', () => {
  it('filtra por clinica_id (mascota y tablas unidas), enlaza el texto y pagina con LIMIT y OFFSET', async () => {
    const { cliente, llamadas } = crearClienteSqlFalso({
      queryRaw: [[FILA], [{ total: BigInt(7) }]],
    });
    const r = await new PrismaPacienteBusquedaRepository(cliente as never).buscar('c-1', '50%_!', {
      pagina: 3,
      tamanoPagina: 2,
    });
    expect(r).toMatchObject({ total: 7, pagina: 3, tamanoPagina: 2 });
    expect(r.items).toHaveLength(1);
    expect(llamadas).toHaveLength(2);
    for (const l of llamadas) {
      expect(l.sql).toContain('m.clinica_id = ?::uuid');
      expect(l.sql).toContain('t.clinica_id = m.clinica_id');
      expect(l.sql).toMatch(/ESCAPE '!'/);
      expect(l.valores).toContain('c-1');
      expect(l.valores).toContain('%50!%!_!!%');
    }
    expect(llamadas[0].sql).toContain('e.clinica_id = m.clinica_id');
    expect(llamadas[0].valores.slice(-2)).toEqual([2, 4]);
    expect(llamadas[0].sql).not.toContain('50%');
  });

  it('la fila se traduce al contrato: especie anidada, nombre del tutor y NIT sin apellidos', () => {
    expect(resumenDeFila(FILA)).toEqual({
      mascotaId: 'm-1',
      numeroHistoria: 'HC-000001',
      nombre: 'Luna',
      especie: { codigo: 'CANINO', nombre: 'Canino' },
      raza: null,
      tamano: 'MEDIANO',
      estado: 'ACTIVA',
      tutor: {
        tutorId: 't-1',
        nombre: 'Ana Pérez',
        tipoDocumento: 'CC',
        numeroDocumento: '1082345678',
        telefono: null,
      },
    });
    expect(
      resumenDeFila({ ...FILA, tipoDocumento: 'NIT', nombres: 'Patitas SAS', apellidos: null })
        .tutor.nombre,
    ).toBe('Patitas SAS');
  });

  it('un fallo de la base no repite el texto buscado ni los datos de la consulta', async () => {
    const { cliente } = crearClienteSqlFalso();
    cliente.$queryRaw.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('falló con 1082345678 Ana Pérez', {
        code: 'P2010',
        clientVersion: 'x',
      }),
    );
    const promesa = new PrismaPacienteBusquedaRepository(cliente as never).buscar(
      'c-1',
      '1082345678',
      { pagina: 1, tamanoPagina: 20 },
    );
    await expect(promesa).rejects.toThrow('Falló la búsqueda de pacientes (P2010)');
    await expect(promesa).rejects.not.toThrow(/1082345678|Ana/);
  });
});
