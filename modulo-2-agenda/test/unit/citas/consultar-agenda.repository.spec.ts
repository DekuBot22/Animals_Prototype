// Feature M2-006
import { PrismaCitaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita.repository';
import type { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { CLINICA_A, SEDE_1 } from '../../support/tokens';
import { VETERINARIO } from '../../support/horarios';

const rango = { inicio: new Date('2026-12-21T05:00:00Z'), fin: new Date('2026-12-22T05:00:00Z') };
const citaId = '62a207cd-df31-4d0e-81b1-d77423f4e6cf';

it('Prisma aplica clínica, sede, inicio semiabierto, veterinario y estado al listar', async () => {
  const findMany = jest.fn().mockResolvedValue([]);
  const citas = new PrismaCitaRepository({ cita: { findMany } } as unknown as PrismaService);
  await citas.listarAgenda(CLINICA_A, SEDE_1, rango, {
    veterinarioId: VETERINARIO,
    estado: 'NO_ASISTIO',
  });
  expect(findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        clinicaId: CLINICA_A,
        sedeId: SEDE_1,
        inicio: { gte: rango.inicio, lt: rango.fin },
        veterinarioId: VETERINARIO,
        estado: 'NO_ASISTIO',
      },
      orderBy: [{ inicio: 'asc' }, { id: 'asc' }],
    }),
  );
  await citas.listarAgenda(CLINICA_A, SEDE_1, rango, {});
  expect(findMany).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: { clinicaId: CLINICA_A, sedeId: SEDE_1, inicio: { gte: rango.inicio, lt: rango.fin } },
    }),
  );
});

it('Prisma busca el detalle por la clave compuesta de clínica y cita', async () => {
  const findUnique = jest.fn().mockResolvedValue(null);
  const citas = new PrismaCitaRepository({ cita: { findUnique } } as unknown as PrismaService);
  await expect(citas.obtenerDetalleAgenda(CLINICA_A, citaId)).resolves.toBeNull();
  expect(findUnique).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { clinicaId_id: { clinicaId: CLINICA_A, id: citaId } },
    }),
  );
});
