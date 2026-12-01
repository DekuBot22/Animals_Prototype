// Feature M0-003
// Adaptadores de M0-003: acceso a datos Prisma (con un cliente falso) y validación de los cuerpos
// HTTP. La prueba contra PostgreSQL real está en test/integration/clinicas/sedes.repository.spec.ts.
import { Prisma } from '@prisma/client';
import { Sede } from '../../../src/domain/model/clinicas/sede';
import { Clinica } from '../../../src/domain/model/clinicas/clinica';
import { ZonaHoraria } from '../../../src/domain/model/clinicas/zona-horaria';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import {
  ActualizarClinicaDto,
  CambiarEstadoSedeDto,
  CrearSedeDto,
  EditarSedeDto,
} from '../../../src/infrastructure/adapters/in/http/clinicas/sedes-y-datos-clinica.dto';
import { crearPipeValidacion } from '../../../src/infrastructure/adapters/in/http/validacion/pipe-validacion';
import {
  clinicaDeFila,
  PrismaClinicaRepository,
} from '../../../src/infrastructure/adapters/out/persistence/clinicas/prisma-clinica.repository';
import {
  PrismaSedeRepository,
  sedeLeidaDeFila,
  traducirUnicidadDeSede,
} from '../../../src/infrastructure/adapters/out/persistence/clinicas/prisma-sede.repository';

const FILA_SEDE = {
  id: 's-1',
  clinicaId: 'c-1',
  nombre: 'Sede Norte',
  direccion: null,
  ciudad: 'Santa Marta',
  telefono: null,
  activa: true,
  version: 3,
  creadoEn: new Date('2026-12-01T20:30:00Z'),
  creadoPor: 'u-1',
  actualizadoEn: new Date('2026-12-02T20:30:00Z'),
  actualizadoPor: 'u-1',
};

const FILA_CLINICA = {
  id: 'c-1',
  nombreComercial: 'Patitas',
  razonSocial: 'Patitas SAS',
  nit: '9001234567',
  zonaHoraria: 'America/Bogota',
  plan: 'BASICO',
  estado: 'ACTIVA',
  motivoSuspension: null,
  telefono: '605 4210000',
  direccion: null,
  ciudad: 'Santa Marta',
  version: 2,
  creadoEn: new Date('2026-12-01T20:30:00Z'),
  creadoPor: null,
  actualizadoEn: new Date('2026-12-02T20:30:00Z'),
  actualizadoPor: null,
};

function clienteFalso() {
  return {
    clinica: {
      findUnique: jest.fn(async () => FILA_CLINICA as typeof FILA_CLINICA | null),
    },
    sede: {
      create: jest.fn(async () => ({})),
      findMany: jest.fn(async () => [FILA_SEDE]),
      findFirst: jest.fn(async () => FILA_SEDE as typeof FILA_SEDE | null),
      count: jest.fn(async () => 1),
    },
    usuario: {
      count: jest.fn(async () => 4),
      findMany: jest.fn(
        async () => [] as Array<{ sedes: Array<{ sedeId: string; sede: { activa: boolean } }> }>,
      ),
    },
    $executeRaw: jest.fn(async (..._args: unknown[]) => 1),
    $queryRaw: jest.fn(async (..._args: unknown[]) => [{ id: 'c-1' }] as Array<{ id: string }>),
  };
}
type ClienteFalso = ReturnType<typeof clienteFalso>;
const comoTx = (c: ClienteFalso) => c as unknown as ContextoTransaccion;
const sedes = (c: ClienteFalso) => new PrismaSedeRepository(c as never);
const clinicas = (c: ClienteFalso) => new PrismaClinicaRepository(c as never);

/** Texto de una consulta cruda de Prisma: las partes de la plantilla unidas con `?`. */
const sql = (llamada: unknown[]): string => (llamada[0] as string[]).join('?').replace(/\s+/g, ' ');

function unicidad(objetivo: unknown): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '5.22.0',
    meta: { target: objetivo },
  });
}

describe('PrismaSedeRepository', () => {
  const sede = new Sede({
    id: 's-1',
    clinicaId: 'c-1',
    nombre: 'Sede Norte',
    direccion: null,
    ciudad: null,
    telefono: '311',
    activa: true,
    version: 3,
  });

  it('la fila se vuelve una Sede del dominio con sus fechas de la base', () => {
    const leida = sedeLeidaDeFila(FILA_SEDE);
    expect(leida.sede).toMatchObject({
      id: 's-1',
      clinicaId: 'c-1',
      nombre: 'Sede Norte',
      ciudad: 'Santa Marta',
      activa: true,
      version: 3,
    });
    expect(leida.actualizadoEn).toEqual(FILA_SEDE.actualizadoEn);
  });

  it('listar y buscar filtran SIEMPRE por clinicaId (NFR-001)', async () => {
    const c = clienteFalso();
    await sedes(c).listar('c-1');
    expect(c.sede.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { clinicaId: 'c-1' } }),
    );
    await sedes(c).buscar('c-1', 's-1', comoTx(c));
    expect(c.sede.findFirst).toHaveBeenCalledWith({ where: { id: 's-1', clinicaId: 'c-1' } });

    c.sede.findFirst.mockResolvedValueOnce(null);
    expect(await sedes(c).buscar('c-1', 'otra-sede')).toBeNull();
  });

  it('crear guarda la sede activa con el autor en creadoPor y actualizadoPor (FR-005)', async () => {
    const c = clienteFalso();
    await sedes(c).crear(sede, 'admin-1', comoTx(c));
    expect(c.sede.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: 's-1',
        clinicaId: 'c-1',
        nombre: 'Sede Norte',
        telefono: '311',
        activa: true,
        creadoPor: 'admin-1',
        actualizadoPor: 'admin-1',
      }),
    });
  });

  it('una violación del índice único del nombre se traduce a SEDE_DUPLICADA; otras violaciones no', async () => {
    for (const objetivo of ['sede_clinica_id_nombre_lower_key', ['clinica_id', 'nombre']]) {
      const c = clienteFalso();
      c.sede.create.mockRejectedValueOnce(unicidad(objetivo));
      await expect(sedes(c).crear(sede, 'a', comoTx(c))).rejects.toMatchObject({
        codigo: 'SEDE_DUPLICADA',
        http: 409,
      });
    }
    const otra = unicidad(['id']);
    expect(traducirUnicidadDeSede(otra)).toBe(otra);
    const comun = new Error('x');
    expect(traducirUnicidadDeSede(comun)).toBe(comun);
  });

  it('guardarDatos hace un UPDATE con la versión, la clínica y la hora de la base (now())', async () => {
    const c = clienteFalso();
    expect(await sedes(c).guardarDatos(sede, 'admin-1', comoTx(c))).toBe(true);
    const texto = sql(c.$executeRaw.mock.calls[0]);
    expect(texto).toContain('UPDATE sede');
    expect(texto).toContain('version = version + 1');
    expect(texto).toContain('actualizado_en = now()');
    expect(texto).toContain('clinica_id = ?::uuid');
    expect(texto).toContain('AND version = ?');
    expect(c.$executeRaw.mock.calls[0].slice(1)).toEqual(
      expect.arrayContaining(['Sede Norte', '311', 'admin-1', 's-1', 'c-1', 3]),
    );
    // Una escritura que no toca ninguna fila (otra persona se adelantó) devuelve false.
    c.$executeRaw.mockResolvedValueOnce(0);
    expect(await sedes(c).guardarDatos(sede, 'admin-1', comoTx(c))).toBe(false);
  });

  it('guardarDatos también traduce el nombre repetido de una carrera', async () => {
    const c = clienteFalso();
    c.$executeRaw.mockRejectedValueOnce(unicidad('sede_clinica_id_nombre_lower_key'));
    await expect(sedes(c).guardarDatos(sede, 'a', comoTx(c))).rejects.toMatchObject({
      codigo: 'SEDE_DUPLICADA',
    });
  });

  it('guardarEstado solo cambia activa (con versión, clínica y hora de la base)', async () => {
    const c = clienteFalso();
    expect(await sedes(c).guardarEstado(sede.desactivar(), 'admin-1', comoTx(c))).toBe(true);
    const texto = sql(c.$executeRaw.mock.calls[0]);
    expect(texto).toContain('SET activa = ?');
    expect(texto).not.toContain('nombre');
    expect(texto).toContain('actualizado_en = now()');
    expect(texto).toContain('AND clinica_id = ?::uuid');
    expect(c.$executeRaw.mock.calls[0][1]).toBe(false);
  });

  it('el acceso a datos de sedes nunca borra (BR-002) ni toca creado_en', () => {
    const fuente = PrismaSedeRepository.toString();
    expect(fuente).not.toMatch(/delete/i);
    expect(fuente).not.toContain('creado_en');
  });

  it('contarUsuariosQueQuedanSinSedes cuenta a los activos de la clínica cuya única sede activa es esa', async () => {
    const c = clienteFalso();
    c.usuario.findMany.mockResolvedValueOnce([
      { sedes: [{ sedeId: 's-1', sede: { activa: true } }] }, // solo esta: cuenta
      {
        sedes: [
          { sedeId: 's-1', sede: { activa: true } },
          { sedeId: 's-2', sede: { activa: true } },
        ],
      }, // tiene otra activa: no cuenta
      {
        sedes: [
          { sedeId: 's-1', sede: { activa: true } },
          { sedeId: 's-3', sede: { activa: false } },
        ],
      }, // su otra sede está inactiva: cuenta
    ]);
    expect(await sedes(c).contarUsuariosQueQuedanSinSedes('c-1', 's-1', comoTx(c))).toBe(2);
    expect(c.usuario.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { clinicaId: 'c-1', activo: true, sedes: { some: { sedeId: 's-1' } } },
      }),
    );
  });
});

describe('PrismaClinicaRepository (M0-003)', () => {
  it('la fila trae el contacto de la clínica', () => {
    expect(clinicaDeFila(FILA_CLINICA)).toMatchObject({
      telefono: '605 4210000',
      direccion: null,
      ciudad: 'Santa Marta',
    });
  });

  it('bloquearFicha bloquea la fila con FOR UPDATE y devuelve la ficha; sin clínica, null', async () => {
    const c = clienteFalso();
    const ficha = await clinicas(c).bloquearFicha('c-1', comoTx(c));
    expect(sql(c.$queryRaw.mock.calls[0])).toContain('FROM clinica WHERE id = ?::uuid FOR UPDATE');
    expect(ficha).toMatchObject({ sedesActivas: 1, usuariosActivos: 4 });

    c.$queryRaw.mockResolvedValueOnce([]);
    expect(await clinicas(c).bloquearFicha('c-9', comoTx(c))).toBeNull();
  });

  it('guardarDatos actualiza solo nombre, contacto y zona, con versión y hora de la base; no toca NIT ni razón social', async () => {
    const c = clienteFalso();
    const nueva = clinicaDeFila(FILA_CLINICA).conDatos({
      nombreComercial: 'Nuevo',
      zonaHoraria: ZonaHoraria.desde('America/Lima'),
    });
    expect(nueva).toBeInstanceOf(Clinica);
    expect(await clinicas(c).guardarDatos(nueva, 'admin-1', comoTx(c))).toBe(true);
    const texto = sql(c.$executeRaw.mock.calls[0]);
    expect(texto).toContain('nombre_comercial = ?');
    expect(texto).toContain('zona_horaria = ?');
    expect(texto).toContain('version = version + 1');
    expect(texto).toContain('actualizado_en = now()');
    expect(texto).toContain('AND version = ?');
    for (const intocable of ['nit', 'razon_social', 'plan', 'estado', 'creado_en']) {
      expect(texto).not.toContain(intocable);
    }
    c.$executeRaw.mockResolvedValueOnce(0);
    expect(await clinicas(c).guardarDatos(nueva, 'admin-1', comoTx(c))).toBe(false);
  });
});

describe('Cuerpos HTTP de M0-003', () => {
  const pipe = crearPipeValidacion();
  const validar = <T>(metatype: new () => T, valor: unknown) =>
    pipe.transform(valor, { type: 'body', metatype });
  const campos = async (promesa: Promise<unknown>): Promise<string[]> => {
    try {
      await promesa;
      return [];
    } catch (error) {
      const detalles = (error as { detalles?: Array<{ campo: string }> }).detalles ?? [];
      return [...new Set(detalles.map((d) => d.campo))].sort();
    }
  };

  it('ActualizarClinicaDto: nombre y zona obligatorios, versión entera; sin NIT, razón social ni clinicaId', async () => {
    const ok = { nombreComercial: 'Patitas', zonaHoraria: 'America/Bogota', version: 1 };
    expect(await campos(Promise.resolve(validar(ActualizarClinicaDto, ok)))).toEqual([]);
    expect(await campos(Promise.resolve(validar(ActualizarClinicaDto, {})))).toEqual([
      'nombreComercial',
      'version',
      'zonaHoraria',
    ]);
    for (const extra of [{ nit: '1' }, { razonSocial: 'X' }, { clinicaId: 'c' }, { plan: 'PRO' }]) {
      expect(
        await campos(Promise.resolve(validar(ActualizarClinicaDto, { ...ok, ...extra }))),
      ).toEqual([Object.keys(extra)[0]]);
    }
    expect(
      await campos(Promise.resolve(validar(ActualizarClinicaDto, { ...ok, version: 0 }))),
    ).toEqual(['version']);
  });

  it('ActualizarClinicaDto recorta los espacios y no rechaza una zona vacía (lo hace el dominio con ZONA_HORARIA_INVALIDA)', async () => {
    const dto = (await validar(ActualizarClinicaDto, {
      nombreComercial: '  Patitas ',
      telefono: ' 605 ',
      zonaHoraria: '',
      version: 1,
    })) as ActualizarClinicaDto;
    expect(dto).toMatchObject({ nombreComercial: 'Patitas', telefono: '605', zonaHoraria: '' });
  });

  it('CrearSedeDto y EditarSedeDto: nombre obligatorio, máximos de largo y versión al editar', async () => {
    expect(await campos(Promise.resolve(validar(CrearSedeDto, { nombre: 'Sede' })))).toEqual([]);
    expect(await campos(Promise.resolve(validar(CrearSedeDto, { nombre: '   ' })))).toEqual([
      'nombre',
    ]);
    expect(
      await campos(Promise.resolve(validar(CrearSedeDto, { nombre: 'x'.repeat(101) }))),
    ).toEqual(['nombre']);
    expect(
      await campos(
        Promise.resolve(validar(CrearSedeDto, { nombre: 'S', telefono: 'x'.repeat(31) })),
      ),
    ).toEqual(['telefono']);
    expect(
      await campos(Promise.resolve(validar(CrearSedeDto, { nombre: 'S', activa: false }))),
    ).toEqual(['activa']);
    expect(await campos(Promise.resolve(validar(EditarSedeDto, { nombre: 'S' })))).toEqual([
      'version',
    ]);
  });

  it('CambiarEstadoSedeDto: activa es un booleano y la versión un entero positivo', async () => {
    expect(
      await campos(Promise.resolve(validar(CambiarEstadoSedeDto, { activa: false, version: 1 }))),
    ).toEqual([]);
    expect(
      await campos(Promise.resolve(validar(CambiarEstadoSedeDto, { activa: 'no', version: 1 }))),
    ).toEqual(['activa']);
    expect(await campos(Promise.resolve(validar(CambiarEstadoSedeDto, {})))).toEqual([
      'activa',
      'version',
    ]);
  });
});
