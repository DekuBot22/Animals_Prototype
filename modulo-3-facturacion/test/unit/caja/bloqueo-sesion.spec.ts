// Feature M3-011
import { Prisma } from '@prisma/client';
import { PrismaSesionCajaRepository } from '../../../src/infrastructure/adapters/out/persistence/caja/prisma-sesion-caja.repository';
import type { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { crearClienteSqlFalso } from '../../support/sql-falso';
import { CLINICA_A, SEDE_1, USUARIO_1 } from '../../support/tokens';

function preparar() {
  const { cliente, tx } = crearClienteSqlFalso({ queryRaw: [[], [{ total: 0 }]] });
  const acceso = new PrismaSesionCajaRepository(cliente as unknown as PrismaService);
  function consulta(i = 0) {
    const sql = Prisma.sql(...cliente.$queryRaw.mock.calls[i]);
    return { texto: sql.sql.replace(/\s+/g, ' ').trim(), valores: sql.values };
  }
  return { acceso, tx, consulta };
}

it('abre con el índice parcial por clínica y cajero y devuelve solo la fila insertada', async () => {
  const { acceso, consulta } = preparar();
  await acceso.abrir({
    clinicaId: CLINICA_A,
    cajeroId: USUARIO_1,
    sedeId: SEDE_1,
    cajeroNombre: 'Ana',
    baseInicial: '0.00',
  });
  expect(consulta().texto).toMatch(
    /ON CONFLICT \(clinica_id,\s*cajero_id\) WHERE estado = 'ABIERTA' DO NOTHING RETURNING /i,
  );
});
it('bloquear filtra por clínica e id y exige FOR UPDATE', async () => {
  const { acceso, tx, consulta } = preparar();
  await acceso.bloquear(CLINICA_A, SEDE_1, tx);
  expect(consulta()).toEqual({
    texto: expect.stringMatching(/WHERE clinica_id=\?::uuid AND id=\?::uuid FOR UPDATE$/i),
    valores: [CLINICA_A, SEDE_1],
  });
});
it('actual y ambas consultas de listar filtran por clínica', async () => {
  const a = preparar();
  await a.acceso.actual(CLINICA_A, USUARIO_1);
  const b = preparar();
  await b.acceso.listar(CLINICA_A, {}, { pagina: 1, tamanoPagina: 10 });
  for (const q of [a.consulta(), b.consulta(), b.consulta(1)]) {
    expect(q.texto).toMatch(/WHERE clinica_id=\?::uuid/i);
    expect(q.valores[0]).toBe(CLINICA_A);
  }
});
