// Feature M2-002
import { GestionarJaulasYTarifasDeEstanciaService } from '../../../src/application/services/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.service';
import { Jaula } from '../../../src/domain/model/hospitalizacion/jaula';
import { TarifaNoche } from '../../../src/domain/model/hospitalizacion/tarifa-noche';
import { CAMPOS_JAULA, JaulasEnMemoria } from '../../support/jaulas';
import { CLINICA_A, SEDE_1, USUARIO_1 } from '../../support/tokens';

const contexto = {
  clinicaId: () => CLINICA_A,
  obtener: () => ({
    clinicaId: CLINICA_A,
    correlacionId: 'prueba',
    roles: ['ADMIN_CLINICA'],
    sedes: [SEDE_1],
    usuarioId: USUARIO_1,
    zonaHoraria: 'America/Bogota',
    sedeActiva: SEDE_1,
  }),
  obtenerOpcional: () => undefined,
};

it('Compatibilidad de tamaño: aplica el orden y admite NO_APLICA en todas las jaulas', () => {
  for (const [maximo, indiceMaximo] of [
    ['PEQUENO', 0],
    ['MEDIANO', 1],
    ['GRANDE', 2],
    ['GIGANTE', 3],
  ] as const) {
    const jaula = new Jaula({
      ...CAMPOS_JAULA,
      tamanoMaximo: maximo,
      estado: 'ACTIVA',
      version: 1,
      jaulaId: 'jaula',
      clinicaId: CLINICA_A,
      sedeId: SEDE_1,
    });
    expect(jaula.admiteTamano('NO_APLICA')).toBe(true);
    (['PEQUENO', 'MEDIANO', 'GRANDE', 'GIGANTE'] as const).forEach((tamano, indice) =>
      expect(jaula.admiteTamano(tamano)).toBe(indice <= indiceMaximo),
    );
  }
});

it('TarifaNoche representa el rango exacto de numeric(12,2) como texto', () => {
  expect(TarifaNoche.desde('9999999999.99').valor).toBe('9999999999.99');
  expect(TarifaNoche.desde('0.1').valor).toBe('0.10');
  expect(TarifaNoche.desde('0').valor).toBe('0.00');
  for (const valor of ['-1', '0.001', '1e2', '10000000000', 100]) {
    expect(() => TarifaNoche.desde(valor)).toThrow('La tarifa debe ser un decimal');
  }
});

it('Si falla el historial, revierte tarifa y categoría en la misma transacción', async () => {
  const memoria = new JaulasEnMemoria();
  const servicio = new GestionarJaulasYTarifasDeEstanciaService(
    contexto,
    memoria,
    memoria,
    { listarOcupadas: async () => new Set() },
    memoria,
  );
  const { jaulaId } = await servicio.crear(SEDE_1, CAMPOS_JAULA);
  const agregar = memoria.agregar.bind(memoria);
  jest.spyOn(memoria, 'agregar').mockImplementationOnce(async (cambio, tx) => {
    await agregar(cambio, tx);
    throw new Error('Fallo al escribir historial');
  });
  await expect(
    servicio.editar(jaulaId, 1, {
      ...CAMPOS_JAULA,
      tarifaNoche: '123.45',
      categoriaImpuesto: 'EXENTO',
    }),
  ).rejects.toThrow('Fallo al escribir historial');
  expect((await memoria.buscar(CLINICA_A, jaulaId))?.datos).toMatchObject({
    tarifaNoche: '80000.00',
    categoriaImpuesto: 'GENERAL',
    version: 1,
  });
  expect(await memoria.listarHistorial(CLINICA_A, jaulaId)).toEqual([]);
});

it('Una pérdida de la carrera en persistencia se convierte en VERSION_EN_CONFLICTO', async () => {
  const memoria = new JaulasEnMemoria();
  const servicio = new GestionarJaulasYTarifasDeEstanciaService(
    contexto,
    memoria,
    memoria,
    { listarOcupadas: async () => new Set() },
    memoria,
  );
  const { jaulaId } = await servicio.crear(SEDE_1, CAMPOS_JAULA);
  jest.spyOn(memoria, 'guardar').mockResolvedValueOnce(false);
  await expect(
    servicio.editar(jaulaId, 1, {
      ...CAMPOS_JAULA,
      tarifaNoche: '123.45',
    }),
  ).rejects.toMatchObject({ codigo: 'VERSION_EN_CONFLICTO' });
  expect(await memoria.listarHistorial(CLINICA_A, jaulaId)).toEqual([]);
});
