// Feature M2-015
import { RegistrarAltaHospitalariaService } from '../../../src/application/services/hospitalizacion/registrar-alta-hospitalaria.service';
import { VersionEnConflictoError } from '../../../src/domain/errors/error-dominio';
import { validarAlta } from '../../../src/domain/model/hospitalizacion/alta';
import { CalculadoraNoches } from '../../../src/domain/model/hospitalizacion/noche-cobrable';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import {
  AHORA_ALTA,
  contextoAlta,
  ESTANCIA_ALTA,
  INGRESO_ALTA,
} from '../../support/alta-hospitalaria';
import { ESTANCIA_ID } from '../../support/tablero-hospitalizacion';
import { CLINICA_A, SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

const tx = {} as ContextoTransaccion;
const solicitud = { motivoAlta: 'MEJORIA', indicaciones: '  Control en siete días.  ', version: 1 };
const clave = { clinicaId: CLINICA_A, sedeId: SEDE_1, hospitalizacionId: ESTANCIA_ID };

function preparar(ahora = AHORA_ALTA, contexto = contextoAlta()) {
  const altas = {
    leerLiquidacion: jest.fn().mockResolvedValue(ESTANCIA_ALTA),
    cerrar: jest.fn().mockResolvedValue(undefined),
  };
  const traslados = {
    buscarEstancia: jest.fn().mockResolvedValue(ESTANCIA_ALTA),
    bloquear: jest.fn().mockResolvedValue(ESTANCIA_ALTA),
    cerrarTramo: jest.fn().mockResolvedValue(undefined),
  };
  const consultas = { detalle: jest.fn().mockResolvedValue(ESTANCIA_ALTA) };
  const outbox = { agregar: jest.fn().mockResolvedValue(undefined) };
  const transaccion = {
    ejecutar: jest.fn((trabajo: (cliente: ContextoTransaccion) => Promise<unknown>) => trabajo(tx)),
  };
  const caso = new RegistrarAltaHospitalariaService(
    contexto,
    altas,
    traslados,
    consultas,
    outbox,
    { ejecutar: (trabajo) => transaccion.ejecutar(trabajo) as ReturnType<typeof trabajo> },
    () => ahora,
  );
  return { caso, altas, traslados, consultas, outbox, transaccion };
}

afterEach(() => jest.restoreAllMocks());

it('Alta: lee, bloquea, vuelve a comprobar, cierra tramo y estancia, calcula y añade al mismo outbox', async () => {
  const { caso, traslados, altas, outbox, transaccion } = preparar();
  const calcular = jest.spyOn(CalculadoraNoches.prototype, 'calcular');
  await expect(caso.registrar(ESTANCIA_ID, solicitud)).resolves.toMatchObject({
    altaEn: '2026-12-04T11:00:00-05:00',
  });
  const llamadas = [
    traslados.buscarEstancia,
    transaccion.ejecutar,
    traslados.bloquear,
    altas.leerLiquidacion,
    traslados.cerrarTramo,
    altas.cerrar,
    calcular,
    outbox.agregar,
  ].map((mock) => mock.mock.invocationCallOrder[0]);
  expect(llamadas).toEqual([...llamadas].sort((a, b) => a - b));
  expect(traslados.bloquear).toHaveBeenCalledWith(clave, tx);
  expect(traslados.cerrarTramo).toHaveBeenCalledWith(
    CLINICA_A,
    ESTANCIA_ALTA.tramos[0].tramoId,
    AHORA_ALTA,
    tx,
  );
  expect(altas.cerrar).toHaveBeenCalledWith(
    clave,
    {
      motivoAlta: 'MEJORIA',
      indicacionesAlta: 'Control en siete días.',
      usuarioId: USUARIO_1,
      altaEn: AHORA_ALTA,
    },
    tx,
  );
  expect(outbox.agregar).toHaveBeenCalledWith(
    expect.objectContaining({ tipoEvento: 'ALTA_REGISTRADA' }),
    tx,
  );
});

it.each([null, { estado: 'CERRADA', version: 2 }, { estado: 'ACTIVA', version: 2 }])(
  'Repite la comprobación tras el bloqueo con %j y sale antes de leer los tramos',
  async (bloqueada) => {
    const { caso, altas, traslados, outbox } = preparar();
    traslados.bloquear.mockResolvedValueOnce(bloqueada);
    const codigo = !bloqueada
      ? 'HOSPITALIZACION_NO_ENCONTRADA'
      : bloqueada.estado === 'CERRADA'
        ? 'HOSPITALIZACION_CERRADA'
        : 'VERSION_EN_CONFLICTO';
    await expect(caso.registrar(ESTANCIA_ID, solicitud)).rejects.toMatchObject({ codigo });
    expect(altas.leerLiquidacion).not.toHaveBeenCalled();
    expect(outbox.agregar).not.toHaveBeenCalled();
  },
);

it.each([INGRESO_ALTA, new Date('2026-12-02T00:19:59-05:00')])(
  'Rechaza el alta en el mismo instante del tramo o antes (%s)',
  async (ahora) => {
    const { caso, traslados, altas, outbox } = preparar(ahora);
    await expect(caso.registrar(ESTANCIA_ID, solicitud)).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
    expect(traslados.cerrarTramo).not.toHaveBeenCalled();
    expect(altas.cerrar).not.toHaveBeenCalled();
    expect(outbox.agregar).not.toHaveBeenCalled();
  },
);

it('SC-001: si la calculadora falla por falta de una noche, aborta la transacción antes del outbox', async () => {
  const { caso, outbox } = preparar();
  jest.spyOn(CalculadoraNoches.prototype, 'calcular').mockImplementationOnce(() => {
    throw new VersionEnConflictoError();
  });
  await expect(caso.registrar(ESTANCIA_ID, solicitud)).rejects.toMatchObject({
    codigo: 'VERSION_EN_CONFLICTO',
  });
  expect(outbox.agregar).not.toHaveBeenCalled();
});

it('Si falta el tramo de una noche por datos corruptos, el alta y la vista previa responden VERSION_EN_CONFLICTO', async () => {
  const alta = preparar();
  alta.altas.leerLiquidacion.mockResolvedValue({
    ...ESTANCIA_ALTA,
    tramos: [{ ...ESTANCIA_ALTA.tramos[0], desde: new Date('2026-12-04T10:00:00-05:00') }],
  });
  await expect(alta.caso.registrar(ESTANCIA_ID, solicitud)).rejects.toMatchObject({
    codigo: 'VERSION_EN_CONFLICTO',
  });
  expect(alta.outbox.agregar).not.toHaveBeenCalled();
  const previa = preparar();
  previa.consultas.detalle.mockResolvedValue({ ...ESTANCIA_ALTA, tramos: [] });
  await expect(previa.caso.previa(ESTANCIA_ID)).rejects.toMatchObject({
    codigo: 'VERSION_EN_CONFLICTO',
  });
});

it('Normaliza indicaciones opcionales y cuenta 2000 puntos de código después de recortar', () => {
  expect(validarAlta({ ...solicitud, indicaciones: '   ' }).indicacionesAlta).toBeNull();
  expect(validarAlta({ motivoAlta: 'VOLUNTARIA', version: 1 }).indicacionesAlta).toBeNull();
  const texto = '🐾'.repeat(2000);
  expect(validarAlta({ ...solicitud, indicaciones: ' ' + texto + ' ' }).indicacionesAlta).toBe(
    texto,
  );
  expect(() => validarAlta({ ...solicitud, indicaciones: texto + 'x' })).toThrow();
});

it('Vista previa: usa la misma zona y noches del alta, suma importes exactos y no abre transacción', async () => {
  const { caso, transaccion, outbox } = preparar(
    AHORA_ALTA,
    contextoAlta(CLINICA_A, { sedeActiva: undefined }),
  );
  const previa = await caso.previa(ESTANCIA_ID);
  expect(previa.totalBase).toBe('160000.00');
  expect(transaccion.ejecutar).not.toHaveBeenCalled();
  expect(outbox.agregar).not.toHaveBeenCalled();
  const { caso: alta } = preparar();
  expect((await alta.registrar(ESTANCIA_ID, solicitud)).noches).toEqual(previa.noches);
});

it('Vista previa: suma fracciones decimales y conserva los centavos', async () => {
  const { caso, consultas } = preparar();
  consultas.detalle.mockResolvedValueOnce({
    ...ESTANCIA_ALTA,
    tramos: [{ ...ESTANCIA_ALTA.tramos[0], tarifaNoche: '0.10' }],
  });
  await expect(caso.previa(ESTANCIA_ID)).resolves.toMatchObject({ totalBase: '0.20' });
});

it('Vista previa: filtra por las sedes del token y rechaza una estancia cerrada', async () => {
  const { caso, consultas } = preparar(AHORA_ALTA, contextoAlta(CLINICA_A, { sedes: [SEDE_2] }));
  await expect(caso.previa(ESTANCIA_ID)).rejects.toMatchObject({
    codigo: 'HOSPITALIZACION_NO_ENCONTRADA',
  });
  expect(consultas.detalle).toHaveBeenCalledWith(CLINICA_A, ESTANCIA_ID);
  const cerrada = preparar();
  cerrada.consultas.detalle.mockResolvedValueOnce({ ...ESTANCIA_ALTA, estado: 'CERRADA' });
  await expect(cerrada.caso.previa(ESTANCIA_ID)).rejects.toMatchObject({
    codigo: 'HOSPITALIZACION_CERRADA',
  });
});
