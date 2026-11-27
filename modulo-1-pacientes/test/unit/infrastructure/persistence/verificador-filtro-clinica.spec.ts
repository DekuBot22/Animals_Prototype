// Feature BASE
import {
  crearVerificadorFiltroClinica,
  FiltroClinicaOmitidoError,
} from '../../../../src/infrastructure/adapters/out/persistence/verificador-filtro-clinica';

const verificador = crearVerificadorFiltroClinica(['Cita', 'Jaula']);
const siguiente = jest.fn(async () => 'ok');

describe('verificador del filtro por clinicaId (middleware de prueba)', () => {
  beforeEach(() => siguiente.mockClear());

  it('deja pasar consultas que filtran por clinicaId', async () => {
    await expect(
      verificador(
        { model: 'Cita', action: 'findMany', args: { where: { clinicaId: 'c1', estado: 'X' } } },
        siguiente,
      ),
    ).resolves.toBe('ok');
    await expect(
      verificador(
        {
          model: 'Cita',
          action: 'update',
          args: { where: { clinicaId_codigo: { clinicaId: 'c1', codigo: 'a' } } },
        },
        siguiente,
      ),
    ).resolves.toBe('ok');
    await expect(
      verificador(
        {
          model: 'Cita',
          action: 'findFirst',
          args: { where: { AND: [{ estado: 'X' }, { clinicaId: 'c1' }] } },
        },
        siguiente,
      ),
    ).resolves.toBe('ok');
    await expect(
      verificador(
        {
          model: 'Cita',
          action: 'count',
          args: {
            where: {
              OR: [
                { clinicaId: 'c1', a: 1 },
                { clinicaId: 'c1', b: 2 },
              ],
            },
          },
        },
        siguiente,
      ),
    ).resolves.toBe('ok');
  });

  it.each([
    ['sin where', { model: 'Cita', action: 'findMany', args: {} }],
    ['sin args', { model: 'Jaula', action: 'deleteMany' }],
    [
      'where sin clinicaId',
      { model: 'Cita', action: 'findMany', args: { where: { estado: 'X' } } },
    ],
    [
      'clinicaId indefinido',
      { model: 'Cita', action: 'findMany', args: { where: { clinicaId: undefined } } },
    ],
    [
      'OR con una rama sin filtro',
      {
        model: 'Cita',
        action: 'findMany',
        args: { where: { OR: [{ clinicaId: 'c1' }, { estado: 'X' }] } },
      },
    ],
  ])('lanza si la consulta no filtra por clínica: %s', async (_nombre, parametros) => {
    await expect(verificador(parametros, siguiente)).rejects.toBeInstanceOf(
      FiltroClinicaOmitidoError,
    );
    expect(siguiente).not.toHaveBeenCalled();
  });

  it('no toca modelos sin clinica_id ni las escrituras que no llevan where (create)', async () => {
    await verificador({ model: 'OutboxEvento', action: 'findMany', args: {} }, siguiente);
    await verificador({ model: 'Cita', action: 'create', args: { data: {} } }, siguiente);
    await verificador({ action: 'queryRaw' }, siguiente);
    expect(siguiente).toHaveBeenCalledTimes(3);
  });
});
