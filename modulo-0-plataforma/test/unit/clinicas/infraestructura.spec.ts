// Feature M0-002
// Adaptadores de clínicas: acceso a datos Prisma (con un cliente falso), generador de contraseña
// temporal y validación de los cuerpos HTTP.
import { Prisma } from '@prisma/client';
import { Clinica } from '../../../src/domain/model/clinicas/clinica';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import {
  AdministradorInicialDto,
  CambiarEstadoDto,
  CambiarPlanDto,
  ConsultaClinicasDto,
  RegistrarClinicaDto,
} from '../../../src/infrastructure/adapters/in/http/clinicas/clinicas.dto';
import { crearPipeValidacion } from '../../../src/infrastructure/adapters/in/http/validacion/pipe-validacion';
import {
  clinicaDeFila,
  PrismaClinicaRepository,
  traducirUnicidad,
} from '../../../src/infrastructure/adapters/out/persistence/clinicas/prisma-clinica.repository';
import { GeneradorContrasenaTemporalCrypto } from '../../../src/infrastructure/adapters/out/security/generador-contrasena-temporal-crypto';
import { ContrasenaPolicy } from '../../../src/domain/model/identidad/contrasena-policy';

const FILA = {
  id: 'c-1',
  nombreComercial: 'Patitas',
  razonSocial: 'Patitas SAS',
  nit: '9001234567',
  zonaHoraria: 'America/Bogota',
  plan: 'PRO',
  estado: 'SUSPENDIDA',
  motivoSuspension: 'Falta de pago',
  telefono: null,
  direccion: null,
  ciudad: null,
  version: 4,
  creadoEn: new Date('2026-12-01T20:30:00Z'),
  creadoPor: null,
  actualizadoEn: new Date('2026-12-02T20:30:00Z'),
  actualizadoPor: null,
};

function clienteFalso() {
  return {
    clinica: {
      create: jest.fn(async () => FILA),
      findUnique: jest.fn(async () => FILA as typeof FILA | null),
      findMany: jest.fn(async () => [FILA]),
      count: jest.fn(async () => 1),
    },
    sede: {
      create: jest.fn(async () => ({})),
      count: jest.fn(async () => 3),
      groupBy: jest.fn(async () => [{ clinicaId: 'c-1', _count: { _all: 3 } }]),
    },
    usuario: {
      create: jest.fn(async () => ({})),
      findUnique: jest.fn(async () => null as { id: string } | null),
      count: jest.fn(async () => 12),
      groupBy: jest.fn(async () => [{ clinicaId: 'c-1', _count: { _all: 12 } }]),
    },
    $executeRaw: jest.fn(async (..._args: unknown[]) => 1),
  };
}

type ClienteFalso = ReturnType<typeof clienteFalso>;
const comoTx = (c: ClienteFalso) => c as unknown as ContextoTransaccion;
const repositorio = (c: ClienteFalso) => new PrismaClinicaRepository(c as never);

function unicidad(campo: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '5.22.0',
    meta: { target: [campo] },
  });
}

describe('PrismaClinicaRepository', () => {
  const clinica = clinicaDeFila(FILA);
  const registro = {
    clinica: new Clinica({
      id: 'c-1',
      razonSocial: 'Patitas SAS',
      nombreComercial: 'Patitas',
      nit: '9001234567',
      zonaHoraria: 'America/Bogota',
      plan: 'BASICO',
      estado: 'ACTIVA',
      motivoSuspension: null,
      version: 1,
    }),
    sede: {
      id: 's-1',
      nombre: 'Sede Centro',
      direccion: null,
      ciudad: 'Santa Marta',
      telefono: null,
    },
    administrador: { id: 'u-1', email: 'ana@patitas.co', nombre: 'Ana', contrasenaHash: 'hash' },
  };

  it('la fila se vuelve una Clinica del dominio', () => {
    expect(clinica).toMatchObject({
      id: 'c-1',
      plan: 'PRO',
      estado: 'SUSPENDIDA',
      motivoSuspension: 'Falta de pago',
      version: 4,
    });
  });

  it('registrar guarda clínica, sede y administrador (ADMIN_CLINICA, con contraseña por cambiar) y el autor', async () => {
    const c = clienteFalso();
    await repositorio(c).registrar(registro, 'super-1', comoTx(c));

    expect(c.clinica.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: 'c-1',
        nit: '9001234567',
        estado: 'ACTIVA',
        plan: 'BASICO',
        creadoPor: 'super-1',
      }),
    });
    expect(c.sede.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: 's-1',
        clinicaId: 'c-1',
        nombre: 'Sede Centro',
        ciudad: 'Santa Marta',
        creadoPor: 'super-1',
      }),
    });
    expect(c.usuario.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: 'u-1',
        clinicaId: 'c-1',
        email: 'ana@patitas.co',
        contrasenaHash: 'hash',
        roles: ['ADMIN_CLINICA'],
        debeCambiarContrasena: true,
        sedes: { create: [{ sedeId: 's-1' }] },
      }),
    });
    // Ningún dato de la contraseña en claro viaja a la base.
    expect(JSON.stringify(c.usuario.create.mock.calls)).not.toContain('Temporal');
  });

  it('una violación de unicidad del NIT o del correo se traduce al error de dominio', async () => {
    const c1 = clienteFalso();
    c1.clinica.create.mockRejectedValueOnce(unicidad('nit'));
    await expect(repositorio(c1).registrar(registro, 's', comoTx(c1))).rejects.toMatchObject({
      codigo: 'NIT_DUPLICADO',
    });

    const c2 = clienteFalso();
    c2.usuario.create.mockRejectedValueOnce(unicidad('email'));
    await expect(repositorio(c2).registrar(registro, 's', comoTx(c2))).rejects.toMatchObject({
      codigo: 'EMAIL_DUPLICADO',
    });
  });

  it('cualquier otro error se deja pasar tal cual', () => {
    const otro = new Error('conexión perdida');
    expect(traducirUnicidad(otro)).toBe(otro);
    expect(traducirUnicidad(unicidad('otro_campo'))).toBeInstanceOf(
      Prisma.PrismaClientKnownRequestError,
    );
  });

  it('existeNit y existeEmail buscan por el dato único', async () => {
    const c = clienteFalso();
    expect(await repositorio(c).existeNit('9001234567', comoTx(c))).toBe(true);
    expect(c.clinica.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { nit: '9001234567' } }),
    );
    expect(await repositorio(c).existeEmail('ana@patitas.co', comoTx(c))).toBe(false);
    expect(c.usuario.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: 'ana@patitas.co' } }),
    );
  });

  it('buscarFicha cuenta las sedes y los usuarios ACTIVOS filtrando por clinicaId', async () => {
    const c = clienteFalso();
    const ficha = await repositorio(c).buscarFicha('c-1', comoTx(c));
    expect(ficha).toMatchObject({ sedesActivas: 3, usuariosActivos: 12, creadoEn: FILA.creadoEn });
    expect(c.sede.count).toHaveBeenCalledWith({ where: { clinicaId: 'c-1', activa: true } });
    expect(c.usuario.count).toHaveBeenCalledWith({ where: { clinicaId: 'c-1', activo: true } });
  });

  it('buscarFicha de una clínica que no existe devuelve null sin contar nada', async () => {
    const c = clienteFalso();
    c.clinica.findUnique.mockResolvedValueOnce(null);
    expect(await repositorio(c).buscarFicha('x')).toBeNull();
    expect(c.sede.count).not.toHaveBeenCalled();
  });

  it('listar filtra por estado y texto, pagina, y cuenta por clínica con un solo viaje por tabla', async () => {
    const c = clienteFalso();
    const pagina = await repositorio(c).listar(
      { q: '900.123', estado: 'ACTIVA' },
      { pagina: 3, tamanoPagina: 10 },
    );

    expect(c.clinica.findMany).toHaveBeenCalledWith({
      where: {
        AND: [
          { estado: 'ACTIVA' },
          {
            OR: [
              { nombreComercial: { contains: '900.123', mode: 'insensitive' } },
              { razonSocial: { contains: '900.123', mode: 'insensitive' } },
              { nit: { contains: '900123' } },
            ],
          },
        ],
      },
      orderBy: [{ nombreComercial: 'asc' }, { id: 'asc' }],
      skip: 20,
      take: 10,
    });
    expect(c.sede.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { clinicaId: { in: ['c-1'] }, activa: true } }),
    );
    expect(c.usuario.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { clinicaId: { in: ['c-1'] }, activo: true } }),
    );
    expect(pagina).toMatchObject({ pagina: 3, tamanoPagina: 10, total: 1 });
    expect(pagina.items[0]).toMatchObject({ sedesActivas: 3, usuariosActivos: 12 });
  });

  it('listar sin filtros no pone condiciones y el texto sin dígitos no busca por NIT', async () => {
    const c = clienteFalso();
    await repositorio(c).listar({}, { pagina: 1, tamanoPagina: 20 });
    expect(c.clinica.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));

    const c2 = clienteFalso();
    await repositorio(c2).listar({ q: 'pati' }, { pagina: 1, tamanoPagina: 20 });
    const donde = JSON.stringify(c2.clinica.findMany.mock.calls[0]);
    expect(donde).not.toContain('"nit"');
  });

  it('listar sin clínicas no hace consultas de conteo con ids', async () => {
    const c = clienteFalso();
    c.clinica.findMany.mockResolvedValueOnce([]);
    c.clinica.count.mockResolvedValueOnce(0);
    c.sede.groupBy.mockResolvedValueOnce([]);
    c.usuario.groupBy.mockResolvedValueOnce([]);
    const pagina = await repositorio(c).listar({}, { pagina: 1, tamanoPagina: 20 });
    expect(pagina.items).toEqual([]);
  });

  it('guardarEstado y guardarPlan actualizan con la hora de la base (now()), el autor y el filtro por versión', async () => {
    const c = clienteFalso();
    const suspendida = clinica;
    expect(await repositorio(c).guardarEstado(suspendida, 'super-1', comoTx(c))).toBe(true);
    const [textos, ...valores] = c.$executeRaw.mock.calls[0] as unknown as [
      TemplateStringsArray,
      ...unknown[],
    ];
    const sql = textos.join('?');
    expect(sql).toContain('actualizado_en = now()');
    expect(sql).toContain('version = version + 1');
    expect(sql).toContain('AND version =');
    expect(valores).toEqual(['SUSPENDIDA', 'Falta de pago', 'super-1', 'c-1', 4]);

    await repositorio(c).guardarPlan(suspendida, 'super-1', comoTx(c));
    const [textosPlan, ...valoresPlan] = c.$executeRaw.mock.calls[1] as unknown as [
      TemplateStringsArray,
      ...unknown[],
    ];
    expect(textosPlan.join('?')).toContain('SET plan =');
    expect(valoresPlan).toEqual(['PRO', 'super-1', 'c-1', 4]);
  });

  it('si ninguna fila cambió (otra persona subió la versión) devuelve false', async () => {
    const c = clienteFalso();
    c.$executeRaw.mockResolvedValue(0);
    expect(await repositorio(c).guardarEstado(clinica, 's', comoTx(c))).toBe(false);
    expect(await repositorio(c).guardarPlan(clinica, 's', comoTx(c))).toBe(false);
  });
});

describe('GeneradorContrasenaTemporalCrypto (T016)', () => {
  const generador = new GeneradorContrasenaTemporalCrypto();

  it('genera 16 caracteres, con letra y número, y cumple la política de contraseñas', () => {
    for (let i = 0; i < 200; i += 1) {
      const contrasena = generador.nueva();
      expect(contrasena).toHaveLength(16);
      expect(contrasena).toMatch(/^[A-HJ-NP-Za-km-z2-9]{16}$/);
      expect(ContrasenaPolicy.cumple(contrasena)).toBe(true);
    }
  });

  it('no repite: 500 contraseñas, 500 distintas', () => {
    expect(new Set(Array.from({ length: 500 }, () => generador.nueva())).size).toBe(500);
  });
});

describe('Cuerpos HTTP de clínicas', () => {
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

  const valido = {
    razonSocial: ' Patitas SAS ',
    nombreComercial: 'Patitas',
    nit: '900.123.456-7',
    plan: 'BASICO',
    primeraSede: { nombre: 'Sede Centro' },
    administrador: { nombre: 'Ana', email: ' ana@patitas.co ' },
  };

  it('acepta un registro completo, recorta espacios y deja la zona opcional', async () => {
    const dto = (await validar(RegistrarClinicaDto, valido)) as RegistrarClinicaDto;
    expect(dto.razonSocial).toBe('Patitas SAS');
    expect(dto.administrador.email).toBe('ana@patitas.co');
    expect(dto.zonaHoraria).toBeUndefined();
  });

  it('marca cada campo que falta con su ruta (los que muestra el frontend)', async () => {
    expect(await campos(Promise.resolve(validar(RegistrarClinicaDto, {})))).toEqual(
      expect.arrayContaining([
        'razonSocial',
        'nombreComercial',
        'nit',
        'plan',
        'primeraSede',
        'administrador',
      ]),
    );
    expect(
      await campos(
        Promise.resolve(
          validar(RegistrarClinicaDto, {
            ...valido,
            primeraSede: { nombre: '' },
            administrador: { nombre: '', email: 'no-es-correo' },
          }),
        ),
      ),
    ).toEqual(['administrador.email', 'administrador.nombre', 'primeraSede.nombre']);
  });

  it('rechaza un plan que no es BASICO o PRO y campos de más', async () => {
    expect(
      await campos(Promise.resolve(validar(RegistrarClinicaDto, { ...valido, plan: 'GRATIS' }))),
    ).toEqual(['plan']);
    expect(
      await campos(Promise.resolve(validar(RegistrarClinicaDto, { ...valido, estado: 'ACTIVA' }))),
    ).toEqual(['estado']);
  });

  it('el correo del administrador debe ser un correo', async () => {
    expect(
      await campos(Promise.resolve(validar(AdministradorInicialDto, { nombre: 'A', email: 'x' }))),
    ).toEqual(['email']);
  });

  it('cambiar estado y plan exigen la versión como entero positivo', async () => {
    expect(
      await campos(
        Promise.resolve(validar(CambiarEstadoDto, { estado: 'SUSPENDIDA', motivo: 'x' })),
      ),
    ).toEqual(['version']);
    expect(
      await campos(Promise.resolve(validar(CambiarEstadoDto, { estado: 'BORRADA', version: 1 }))),
    ).toEqual(['estado']);
    expect(
      await campos(Promise.resolve(validar(CambiarPlanDto, { plan: 'PRO', version: 0 }))),
    ).toEqual(['version']);
    expect(
      await campos(Promise.resolve(validar(CambiarPlanDto, { plan: 'PRO', version: 1.5 }))),
    ).toEqual(['version']);
    expect(
      await campos(Promise.resolve(validar(CambiarPlanDto, { plan: 'PRO', version: 2 }))),
    ).toEqual([]);
  });

  it('la consulta acepta q, estado y la paginación estándar', async () => {
    const dto = (await pipe.transform(
      { q: ' pati ', estado: 'ACTIVA', pagina: '2', tamanoPagina: '5' },
      { type: 'query', metatype: ConsultaClinicasDto },
    )) as ConsultaClinicasDto;
    expect(dto).toMatchObject({ q: 'pati', estado: 'ACTIVA', pagina: 2, tamanoPagina: 5 });
    expect(
      await campos(
        Promise.resolve(
          pipe.transform({ estado: 'BORRADA' }, { type: 'query', metatype: ConsultaClinicasDto }),
        ),
      ),
    ).toEqual(['estado']);
  });
});
