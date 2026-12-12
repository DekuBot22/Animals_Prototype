// Feature M2-010
import { MarcarCitaComoAtendidaService } from '../../../src/application/services/citas/marcar-cita-como-atendida.service';
import { registrarAtencion } from '../../../src/domain/model/citas/cita-atendida';
import type { EstadoAgenda } from '../../../src/domain/model/citas/agenda';
import type { CitaBloqueada } from '../../../src/domain/ports/out/citas/cita-cambio.repository.port';
import type { ContextoTransaccion } from '../../../src/domain/ports/out/transaccion.port';
import { PrismaCitaCambioRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita-cambio.repository';
import type { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { CLINICA_A, SEDE_1, USUARIO_1 } from '../../support/tokens';
import { Prisma } from '@prisma/client';

const citaId = 'c158ef82-fc2c-48bc-9ff0-09b302a82349';
const estadosAplicables: EstadoAgenda[] = [
  'PROGRAMADA',
  'EN_SALA',
  'EN_ATENCION',
  'CANCELADA',
  'NO_ASISTIO',
];
const datos = {
  citaId,
  atencionId: 'a1f9c7d2-3b4e-4f5a-8c6d-7e8f9a0b1c2d',
  finalizadaEn: new Date('2026-12-01T23:40:00-05:00'),
  veterinarioUsuarioId: USUARIO_1,
};
const ahora = new Date('2026-12-02T09:00:00-05:00');
const tx: ContextoTransaccion = { __tipo: 'ContextoTransaccion' };

function preparar(estado: EstadoAgenda, atencionId: string | null = null) {
  const fila: CitaBloqueada = {
    estado,
    atencionId,
    version: 3,
    sedeId: SEDE_1,
    inicio: new Date('2026-12-01T22:00:00-05:00'),
    zonaHoraria: 'America/Bogota',
    veterinarioId: USUARIO_1,
    atiendeVeterinarioId: USUARIO_1,
    mascotaId: '9a8b7c6d-5e4f-4a3b-2c1d-0e9f8a7b6c5d',
    duracionMin: 30,
  };
  const bloquear = jest.fn().mockResolvedValue(fila);
  const actualizar = jest.fn().mockResolvedValue(undefined);
  const servicio = new MarcarCitaComoAtendidaService({ bloquear, actualizar }, () => ahora);
  return { servicio, bloquear, actualizar };
}

describe('registrarAtencion', () => {
  it.each(estadosAplicables)('aplica el hecho desde %s', (estado) => {
    expect(registrarAtencion(estado, null, datos.atencionId)).toBe('APLICAR');
  });

  it('ignora la misma atención, incluso con el UUID en mayúsculas', () => {
    expect(registrarAtencion('ATENDIDA', datos.atencionId, datos.atencionId.toUpperCase())).toBe(
      'IGNORAR',
    );
  });

  it.each([citaId, null])('rechaza asignar otra atención cuando ATENDIDA tiene %s', (guardada) => {
    expect(() => registrarAtencion('ATENDIDA', guardada, datos.atencionId)).toThrow(
      expect.objectContaining({ codigo: 'TRANSICION_NO_PERMITIDA' }),
    );
  });
});

describe('MarcarCitaComoAtendidaService', () => {
  it.each(estadosAplicables)('Cierre desde %s con la hora y el autor del aviso', async (estado) => {
    const { servicio, bloquear, actualizar } = preparar(estado);
    await servicio.marcar(CLINICA_A, datos, tx);
    expect(bloquear).toHaveBeenCalledWith(CLINICA_A, citaId, tx);
    expect(actualizar).toHaveBeenCalledTimes(1);
    expect(actualizar).toHaveBeenCalledWith(
      CLINICA_A,
      citaId,
      3,
      {
        estado: 'ATENDIDA',
        atencionId: datos.atencionId,
        atendidaEn: datos.finalizadaEn,
        usuarioId: datos.veterinarioUsuarioId,
        ahora,
      },
      tx,
    );
  });

  it.each([undefined, null])('Sin cita (%s) no consulta ni actualiza', async (id) => {
    const { servicio, bloquear, actualizar } = preparar('EN_ATENCION');
    await servicio.marcar(CLINICA_A, { ...datos, citaId: id }, tx);
    expect(bloquear).not.toHaveBeenCalled();
    expect(actualizar).not.toHaveBeenCalled();
  });

  it('Cita inexistente en la clínica del aviso', async () => {
    const { servicio, bloquear, actualizar } = preparar('EN_ATENCION');
    bloquear.mockResolvedValue(null);
    await expect(servicio.marcar(CLINICA_A, datos, tx)).rejects.toMatchObject({
      codigo: 'CITA_NO_ENCONTRADA',
    });
    expect(actualizar).not.toHaveBeenCalled();
  });

  it('Reenvío de la misma atención deja intacta la cita', async () => {
    const { servicio, actualizar } = preparar('ATENDIDA', datos.atencionId);
    await servicio.marcar(CLINICA_A, datos, tx);
    expect(actualizar).not.toHaveBeenCalled();
  });

  it('otra atención conserva la ya guardada', async () => {
    const { servicio, actualizar } = preparar('ATENDIDA', citaId);
    await expect(servicio.marcar(CLINICA_A, datos, tx)).rejects.toMatchObject({
      codigo: 'TRANSICION_NO_PERMITIDA',
    });
    expect(actualizar).not.toHaveBeenCalled();
  });
});

it('ATENDIDA bloquea por clínica y UUID y actualiza solo atención, estado, versión y auditoría', async () => {
  const $queryRaw = jest.fn().mockResolvedValue([{ atencionId: datos.atencionId }]);
  const $executeRaw = jest.fn().mockResolvedValue(1);
  const txSql = { $queryRaw, $executeRaw } as unknown as ContextoTransaccion;
  const cambios = new PrismaCitaCambioRepository({} as PrismaService);
  await expect(cambios.bloquear(CLINICA_A, citaId, txSql)).resolves.toHaveProperty(
    'atencionId',
    datos.atencionId,
  );
  const [select, ...filtro] = $queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
  expect(select.join('?')).toContain('atencion_id AS "atencionId"');
  expect(select.join('?')).toMatch(/WHERE clinica_id = \?::uuid AND id = \?::uuid\s+FOR UPDATE/);
  expect(filtro).toEqual([CLINICA_A, citaId]);
  await cambios.actualizar(
    CLINICA_A,
    citaId,
    3,
    {
      estado: 'ATENDIDA',
      atencionId: datos.atencionId,
      atendidaEn: datos.finalizadaEn,
      usuarioId: USUARIO_1,
      ahora,
    },
    txSql,
  );
  expect($queryRaw).toHaveBeenCalledTimes(1);
  expect($executeRaw).toHaveBeenCalledTimes(1);
  const [update, campos, ...valores] = $executeRaw.mock.calls[0] as [
    TemplateStringsArray,
    Prisma.Sql,
    ...unknown[],
  ];
  expect(update.join('?').replace(/\s+/g, ' ').trim()).toBe(
    'UPDATE cita SET ?, version = version + 1, actualizado_por = ?::uuid, actualizado_en = ? WHERE clinica_id = ?::uuid AND id = ?::uuid AND version = ?::integer',
  );
  expect(campos.sql.replace(/\s+/g, ' ')).toBe(
    'estado = ?, atencion_id = ?::uuid, atendida_en = ?',
  );
  expect(campos.values).toEqual(['ATENDIDA', datos.atencionId, datos.finalizadaEn]);
  expect(valores).toEqual([USUARIO_1, ahora, CLINICA_A, citaId, 3]);
});
