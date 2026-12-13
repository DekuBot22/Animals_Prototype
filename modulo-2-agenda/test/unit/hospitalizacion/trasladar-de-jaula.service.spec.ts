// Feature M2-014
import { Prisma } from '@prisma/client';
import { TrasladarDeJaulaService } from '../../../src/application/services/hospitalizacion/trasladar-de-jaula.service';
import { DependenciaNoDisponibleError } from '../../../src/domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../../src/domain/errors/mascota-no-encontrada.error';
import { Jaula } from '../../../src/domain/model/hospitalizacion/jaula';
import {
  exigirAvanceDelTramo,
  infecciosoDelTraslado,
  validarTraslado,
} from '../../../src/domain/model/hospitalizacion/traslado';
import type { EstadoParaTraslado } from '../../../src/domain/ports/out/hospitalizacion/traslado.repository.port';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { PrismaTramoHospitalizacionRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-tramo-hospitalizacion.repository';
import { CAMPOS_JAULA } from '../../support/jaulas';
import { FICHA_PACIENTE } from '../../support/pacientes';
import {
  AHORA_TABLERO,
  ESTANCIA_ID,
  INGRESO_EN,
  JAULA_ID,
  TRAMO_TABLERO,
} from '../../support/tablero-hospitalizacion';
import { CLINICA_A, SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

const destino = '433384c9-ae1c-4cb2-942d-72516a713219';
const datos = { jaulaId: destino, motivo: '  UCI  ', version: 3 };
const estancia = { clinicaId: CLINICA_A, sedeId: SEDE_1, hospitalizacionId: ESTANCIA_ID };

function preparar(estado: Partial<EstadoParaTraslado> = {}) {
  const pasos: string[] = [];
  const tx: ContextoTransaccion = { __tipo: 'ContextoTransaccion' };
  const jaula = new Jaula({
    ...CAMPOS_JAULA,
    clinicaId: CLINICA_A,
    sedeId: SEDE_1,
    jaulaId: destino,
    estado: 'ACTIVA',
    area: 'AISLAMIENTO',
    version: 1,
    tarifaNoche: '150000.00',
    categoriaImpuesto: 'EXENTO',
  });
  const traslados = {
    buscarEstancia: jest.fn(async () => {
      pasos.push('lectura previa');
      return {
        mascotaId: FICHA_PACIENTE.mascota.mascotaId,
        estado: 'ACTIVA' as EstadoParaTraslado['estado'],
        version: 3,
      };
    }),
    bloquear: jest.fn(async (): Promise<EstadoParaTraslado | null> => {
      pasos.push('estancia');
      return { estado: 'ACTIVA', version: 3, infeccioso: false, ...estado };
    }),
    leerTramoAbierto: jest.fn(
      async (): Promise<{ id: string; jaulaId: string; desde: Date } | null> => {
        pasos.push('tramo');
        return { id: TRAMO_TABLERO.tramoId, jaulaId: JAULA_ID, desde: INGRESO_EN };
      },
    ),
    cerrarTramo: jest.fn(async () => {
      pasos.push('cierre');
    }),
    actualizarEstancia: jest.fn(async () => {
      pasos.push('versión');
      return 4;
    }),
  };
  const ejecutar = jest.fn(async (trabajo: (contexto: ContextoTransaccion) => Promise<unknown>) => {
    pasos.push('transacción');
    return trabajo(tx);
  });
  const ficha = jest.fn(async () => {
    pasos.push('ficha');
    return {
      ...FICHA_PACIENTE,
      mascota: { ...FICHA_PACIENTE.mascota, estado: 'FALLECIDA' as const },
    };
  });
  const bloquearJaula = jest.fn(async () => {
    pasos.push('jaula');
    return jaula;
  });
  const ocupacion = jest.fn(async () => {
    pasos.push('ocupación');
    return new Set<string>();
  });
  const ejecutarSql = jest.fn(async () => {
    pasos.push('apertura');
  });
  const adaptador = new PrismaTramoHospitalizacionRepository();
  const insertar = jest.fn(
    (tramo: Parameters<typeof adaptador.insertar>[0], _tx: ContextoTransaccion) =>
      adaptador.insertar(tramo, { $executeRaw: ejecutarSql } as unknown as ContextoTransaccion),
  );
  const servicio = new TrasladarDeJaulaService(
    {
      clinicaId: () => CLINICA_A,
      obtener: () => ({
        clinicaId: CLINICA_A,
        sedeActiva: SEDE_1,
        usuarioId: USUARIO_1,
        sedes: [SEDE_1, SEDE_2],
        roles: ['VETERINARIO'],
        zonaHoraria: 'America/Bogota',
        correlacionId: 'prueba',
      }),
      obtenerOpcional: () => undefined,
    },
    { obtenerFicha: ficha },
    { bloquear: bloquearJaula },
    traslados,
    { insertar },
    { listarOcupadas: ocupacion },
    {
      ejecutar: <T>(trabajo: (contexto: ContextoTransaccion) => Promise<T>) =>
        ejecutar(trabajo) as Promise<T>,
    },
    () => AHORA_TABLERO,
  );
  return {
    servicio,
    traslados,
    bloquearJaula,
    ficha,
    ejecutar,
    pasos,
    tx,
    insertar,
    ejecutarSql,
    ocupacion,
    jaula,
  };
}

it('Valida UUID, motivo recortado, máximo de 500 caracteres y versión entera', () => {
  expect(
    validarTraslado({ ...datos, jaulaId: destino.toUpperCase(), motivo: '🩺'.repeat(500) }),
  ).toMatchObject({
    jaulaId: destino,
    motivo: '🩺'.repeat(500),
    version: 3,
  });
  expect(() => validarTraslado({ ...datos, version: Infinity, motivo: 'x\u0000y' })).toThrow(
    expect.objectContaining({ codigo: 'DATOS_INVALIDOS' }),
  );
  expect(() => validarTraslado({ ...datos, motivo: 'x'.repeat(501) })).toThrow(
    expect.objectContaining({ codigo: 'DATOS_INVALIDOS' }),
  );
});

it.each([
  [false, undefined, false],
  [false, false, false],
  [false, true, true],
  [true, undefined, true],
  [true, true, true],
])(
  'Conserva la infección actual %s con petición %s y resultado %s',
  (actual, solicitado, esperado) => {
    expect(infecciosoDelTraslado(actual, solicitado)).toBe(esperado);
  },
);

it('La transición de infeccioso a false conserva el detalle exacto', () => {
  expect(() => infecciosoDelTraslado(true, false)).toThrow(
    expect.objectContaining({
      codigo: 'DATOS_INVALIDOS',
      detalles: [
        { campo: 'infeccioso', problema: 'Un caso infeccioso no vuelve a no infeccioso.' },
      ],
    }),
  );
});

it('Exige avance real del reloj para evitar un periodo inválido', () => {
  expect(() => exigirAvanceDelTramo(AHORA_TABLERO, AHORA_TABLERO)).toThrow(
    expect.objectContaining({ codigo: 'VERSION_EN_CONFLICTO' }),
  );
  expect(() => exigirAvanceDelTramo(AHORA_TABLERO, INGRESO_EN)).toThrow(
    expect.objectContaining({ codigo: 'VERSION_EN_CONFLICTO' }),
  );
  expect(() => exigirAvanceDelTramo(INGRESO_EN, AHORA_TABLERO)).not.toThrow();
});

it.each([false, true])(
  'Consulta M1 antes de la transacción y cumple el orden del traslado (infeccioso %s)',
  async (infeccioso) => {
    const f = preparar();
    const respuesta = await f.servicio.trasladar(ESTANCIA_ID, { ...datos, infeccioso });
    expect(f.pasos).toEqual([
      'lectura previa',
      'ficha',
      'transacción',
      'estancia',
      'tramo',
      'jaula',
      'ocupación',
      'cierre',
      'apertura',
      'versión',
    ]);
    expect(f.traslados.buscarEstancia).toHaveBeenCalledWith(estancia);
    expect(f.ficha).toHaveBeenCalledWith(FICHA_PACIENTE.mascota.mascotaId);
    expect(f.traslados.bloquear).toHaveBeenCalledWith(estancia, f.tx);
    expect(f.bloquearJaula).toHaveBeenCalledWith(CLINICA_A, destino, f.tx);
    expect(f.ocupacion).toHaveBeenCalledWith(CLINICA_A, SEDE_1, [destino], f.tx);
    expect(f.traslados.cerrarTramo).toHaveBeenCalledWith(
      CLINICA_A,
      TRAMO_TABLERO.tramoId,
      AHORA_TABLERO,
      f.tx,
    );
    expect(f.insertar).toHaveBeenCalledWith(
      {
        clinicaId: CLINICA_A,
        hospitalizacionId: ESTANCIA_ID,
        jaulaId: destino,
        jaulaCodigo: CAMPOS_JAULA.codigo,
        area: 'AISLAMIENTO',
        tarifaNoche: '150000.00',
        categoriaImpuesto: 'EXENTO',
        desde: AHORA_TABLERO,
        hasta: null,
        motivoTraslado: 'UCI',
      },
      f.tx,
    );
    expect(f.traslados.actualizarEstancia).toHaveBeenCalledWith(
      estancia,
      {
        infeccioso,
        ahora: AHORA_TABLERO,
        usuarioId: USUARIO_1,
      },
      f.tx,
    );
    expect(respuesta).toEqual({
      tramoId: expect.any(String),
      desde: '2026-11-30T00:10:00-05:00',
      version: 4,
    });
  },
);

it.each([
  [{ estado: 'CERRADA', version: 1 }, datos, 'HOSPITALIZACION_CERRADA', 'estancia'],
  [{ version: 1 }, { ...datos, jaulaId: JAULA_ID }, 'VERSION_EN_CONFLICTO', 'estancia'],
  [{}, { ...datos, jaulaId: JAULA_ID }, 'MISMA_JAULA', 'tramo'],
] as const)(
  'La validación corta antes de la jaula por %o y %o con %s',
  async (estado, solicitud, codigo, ultimo) => {
    const f = preparar(estado);
    await expect(f.servicio.trasladar(ESTANCIA_ID, solicitud)).rejects.toMatchObject({ codigo });
    expect(f.pasos.at(-1)).toBe(ultimo);
    expect(f.bloquearJaula).not.toHaveBeenCalled();
  },
);

it.each([
  ['CERRADA', 1, 'HOSPITALIZACION_CERRADA'],
  ['ACTIVA', 1, 'VERSION_EN_CONFLICTO'],
] as const)(
  'La estancia %s con versión %i devuelve %s sin llamar a M1',
  async (estado, version, codigo) => {
    const f = preparar();
    f.traslados.buscarEstancia.mockResolvedValueOnce({
      mascotaId: FICHA_PACIENTE.mascota.mascotaId,
      estado,
      version,
    });
    f.ficha.mockRejectedValueOnce(new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE'));

    await expect(f.servicio.trasladar(ESTANCIA_ID, datos)).rejects.toMatchObject({
      http: 409,
      codigo,
    });
    expect(f.ficha).not.toHaveBeenCalled();
    expect(f.traslados.buscarEstancia).toHaveBeenCalledWith(estancia);
    expect(f.ejecutar).not.toHaveBeenCalled();
  },
);

it.each([
  ['MASCOTA_NO_ENCONTRADA', new MascotaNoEncontradaError()],
  ['PACIENTES_NO_DISPONIBLE', new DependenciaNoDisponibleError('PACIENTES_NO_DISPONIBLE')],
] as const)('Conserva el error de M1 %s y nunca abre una transacción', async (_codigo, error) => {
  const f = preparar();
  f.ficha.mockRejectedValueOnce(error);
  await expect(f.servicio.trasladar(ESTANCIA_ID, datos)).rejects.toBe(error);
  expect(f.ficha).toHaveBeenCalledWith(FICHA_PACIENTE.mascota.mascotaId);
  expect(f.ejecutar).not.toHaveBeenCalled();
});

it('Vuelve a leer la estancia bajo bloqueo después de consultar la mascota', async () => {
  const f = preparar();
  f.traslados.bloquear.mockResolvedValueOnce(null);
  await expect(f.servicio.trasladar(ESTANCIA_ID, datos)).rejects.toMatchObject({
    codigo: 'HOSPITALIZACION_NO_ENCONTRADA',
  });
  expect(f.traslados.leerTramoAbierto).not.toHaveBeenCalled();
});

it('Una estancia activa sin tramo abierto devuelve conflicto sin buscar destino ni escribir', async () => {
  const f = preparar();
  f.traslados.leerTramoAbierto.mockResolvedValueOnce(null);
  await expect(f.servicio.trasladar(ESTANCIA_ID, datos)).rejects.toMatchObject({
    codigo: 'VERSION_EN_CONFLICTO',
  });
  expect(f.bloquearJaula).not.toHaveBeenCalled();
  expect(f.traslados.cerrarTramo).not.toHaveBeenCalled();
});

it.each([
  [{ sedeId: SEDE_2, estado: 'FUERA_DE_SERVICIO' }, 'JAULA_NO_ENCONTRADA'],
  [{ estado: 'ARCHIVADA' }, 'JAULA_NO_ENCONTRADA'],
  [{ estado: 'FUERA_DE_SERVICIO' }, 'JAULA_FUERA_DE_SERVICIO'],
] as const)('Rechaza la jaula %o antes de consultar ocupación con %s', async (cambios, codigo) => {
  const f = preparar();
  f.bloquearJaula.mockResolvedValueOnce(new Jaula({ ...f.jaula.datos, ...cambios }));
  await expect(f.servicio.trasladar(ESTANCIA_ID, datos)).rejects.toMatchObject({ codigo });
  expect(f.ocupacion).not.toHaveBeenCalled();
  expect(f.traslados.cerrarTramo).not.toHaveBeenCalled();
});

it.each([
  [true, 'PEQUENO', 'JAULA_OCUPADA'],
  [false, 'PEQUENO', 'TAMANO_NO_COMPATIBLE'],
  [false, 'GRANDE', 'REQUIERE_AISLAMIENTO'],
] as const)(
  'Valida ocupación (%s), tamaño (%s) y aislamiento en orden con %s',
  async (ocupada, tamanoMaximo, codigo) => {
    const f = preparar();
    f.bloquearJaula.mockResolvedValueOnce(
      new Jaula({ ...f.jaula.datos, area: 'GENERAL', tamanoMaximo }),
    );
    if (ocupada) f.ocupacion.mockResolvedValueOnce(new Set([destino]));
    await expect(
      f.servicio.trasladar(ESTANCIA_ID, { ...datos, infeccioso: true }),
    ).rejects.toMatchObject({
      codigo,
    });
    expect(f.traslados.cerrarTramo).not.toHaveBeenCalled();
  },
);

it('Propaga JAULA_OCUPADA al insertar el tramo con un 23505 real de PostgreSQL 16', async () => {
  const f = preparar();
  // Mensaje de la corrida de M2-012, registrado en registrar-ingreso-a-hospitalizacion.service.spec.ts.
  f.ejecutarSql.mockRejectedValueOnce(
    new Prisma.PrismaClientKnownRequestError('Error SQL', {
      code: 'P2010',
      clientVersion: 'prueba',
      meta: {
        code: '23505',
        message:
          'Key (clinica_id, jaula_id)=(ab5e594d-2aaf-4975-93d4-7062e534a0f3, 17eac8d7-840a-4a24-af5a-37c17b77b1c4) already exists.',
      },
    }),
  );
  await expect(f.servicio.trasladar(ESTANCIA_ID, datos)).rejects.toMatchObject({
    codigo: 'JAULA_OCUPADA',
  });
  expect(f.traslados.cerrarTramo).toHaveBeenCalled();
  expect(f.traslados.actualizarEstancia).not.toHaveBeenCalled();
});
