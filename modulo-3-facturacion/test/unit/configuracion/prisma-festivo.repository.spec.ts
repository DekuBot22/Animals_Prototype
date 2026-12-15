// Feature M3-003
import { CalculadoraFestivosColombia } from '../../../src/domain/model/configuracion/calculadora-festivos-colombia';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { PrismaFestivoRepository } from '../../../src/infrastructure/adapters/out/persistence/configuracion/prisma-festivo.repository';
import type { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { CLINICA_A, USUARIO_1 } from '../../support/tokens';

it('La carga usa ON CONFLICT por clínica y fecha sin sobrescribir y devuelve las inserciones reales', async () => {
  const ahora = new Date('2027-01-01T01:00:00Z');
  const ejecutar = jest.fn().mockResolvedValue(17);
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ ahora }]),
    $executeRaw: ejecutar,
  } as unknown as ContextoTransaccion;
  const acceso = new PrismaFestivoRepository({} as PrismaService);
  expect(
    await acceso.cargar(
      { clinicaId: CLINICA_A, usuarioId: USUARIO_1 },
      CalculadoraFestivosColombia.calcular(2027),
      tx,
    ),
  ).toBe(17);
  expect(ejecutar).toHaveBeenCalledTimes(1);
  const [sql] = ejecutar.mock.calls[0];
  expect(sql.text).toMatch(/ON CONFLICT\s*\(clinica_id,\s*fecha\)\s*DO NOTHING/i);
  expect(sql.values).toEqual(expect.arrayContaining([CLINICA_A, USUARIO_1, ahora, 'Navidad']));
});
it('esFestivo filtra por clínica y fecha en el cliente recibido', async () => {
  const findFirst = jest.fn().mockResolvedValueOnce({ id: 'id' }).mockResolvedValueOnce(null);
  const db = { festivo: { findFirst } };
  const acceso = new PrismaFestivoRepository(db as unknown as PrismaService);
  const tx = { festivo: { findFirst: jest.fn().mockResolvedValue(null) } };
  expect(await acceso.esFestivo(CLINICA_A, '2027-12-25')).toBe(true);
  expect(await acceso.esFestivo(CLINICA_A, '2027-12-25')).toBe(false);
  expect(
    await acceso.esFestivo(CLINICA_A, '2027-12-25', tx as unknown as ContextoTransaccion),
  ).toBe(false);
  const filtro = { clinicaId: CLINICA_A, fecha: new Date('2027-12-25T00:00:00Z') };
  expect(findFirst.mock.calls[0][0].where).toEqual(filtro);
  expect(tx.festivo.findFirst.mock.calls[0][0].where).toEqual(filtro);
});
