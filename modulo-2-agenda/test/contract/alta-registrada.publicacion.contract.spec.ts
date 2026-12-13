// Feature M2-015
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RegistrarAltaHospitalariaService } from '../../src/application/services/hospitalizacion/registrar-alta-hospitalaria.service';
import type { AltaRegistradaDatos } from '../../src/domain/model/hospitalizacion/alta-registrada';
import { esFechaHoraConOffset, esFechaYmd } from '../../src/domain/model/shared/fechas';
import {
  PATRON_UUID,
  validarSobre,
  type SobreEvento,
} from '../../src/domain/model/shared/sobre-evento';
import type { ContextoTransaccion } from '../../src/domain/ports/out/transaccion.port';
import { OutboxRepository } from '../../src/infrastructure/adapters/out/messaging/outbox.repository';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { contextoAlta, ESTANCIA_ALTA, TRAMO_ALTA } from '../support/alta-hospitalaria';
import { RAIZ } from '../support/fuentes';

const contrato = readFileSync(join(RAIZ, '..', 'docs', 'contratos-integracion.md'), 'utf8');
const bloque = /^### `ALTA_REGISTRADA`[^\r\n]*[\s\S]*?```json\r?\n([\s\S]*?)\r?\n```/m.exec(
  contrato,
);
if (!bloque) throw new Error('Falta el ejemplo de ALTA_REGISTRADA en el contrato común.');
const ejemplo = JSON.parse(bloque[1]) as SobreEvento<AltaRegistradaDatos>;

it('T003: el catálogo BASE publica ALTA_REGISTRADA por agenda.alta.registrada', () => {
  expect(MODULO.eventosPublicados).toContainEqual({
    tipoEvento: 'ALTA_REGISTRADA',
    routingKey: 'agenda.alta.registrada',
  });
});

it('T014, T022 y SC-001: el sobre escrito en el outbox coincide con el ejemplo y su esquema completo', async () => {
  const { datos } = ejemplo;
  const [noche] = datos.noches;
  const ingresoEn = new Date(datos.ingresoEn);
  const estancia = {
    ...ESTANCIA_ALTA,
    sedeId: datos.sedeId,
    ingresoEn,
    mascotaId: datos.mascota.mascotaId,
    mascotaNombre: datos.mascota.nombre,
    tutorId: datos.tutor.tutorId,
    tutorNombre: datos.tutor.nombre,
    tutorTipoDocumento: datos.tutor.tipoDocumento,
    tutorNumeroDocumento: datos.tutor.numeroDocumento,
    tramos: [
      {
        ...TRAMO_ALTA,
        ...noche,
        desde: ingresoEn,
      },
    ],
  };
  const ejecutarSql = jest.fn();
  const tx = { $executeRaw: ejecutarSql } as unknown as ContextoTransaccion;
  const caso = new RegistrarAltaHospitalariaService(
    contextoAlta(ejemplo.clinicaId, {
      sedeActiva: datos.sedeId,
      correlacionId: ejemplo.correlacionId,
      zonaHoraria: ejemplo.zonaHoraria,
    }),
    { leerLiquidacion: async () => estancia, cerrar: async () => undefined },
    {
      buscarEstancia: async () => estancia,
      bloquear: async () => estancia,
      cerrarTramo: async () => undefined,
    },
    { detalle: async () => null },
    new OutboxRepository(MODULO),
    { ejecutar: (trabajo) => trabajo(tx) },
    () => new Date(datos.altaEn),
  );
  await caso.registrar(datos.hospitalizacionId, {
    motivoAlta: datos.motivoAlta,
    indicaciones: 'Control',
    version: 1,
  });
  expect(ejecutarSql).toHaveBeenCalledTimes(1);
  const [sql, , eventoId, tipoEvento, routing, json] = ejecutarSql.mock.calls[0];
  expect(sql.join('')).toContain('INSERT INTO outbox_evento');
  expect(tipoEvento).toBe('ALTA_REGISTRADA');
  expect(routing).toBe('agenda.alta.registrada');

  const sobre = JSON.parse(json as string) as SobreEvento<AltaRegistradaDatos>;
  expect(sobre).toStrictEqual({ ...ejemplo, eventoId });
  expect(sobre.eventoId).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  expect(validarSobre(sobre).valido).toBe(true);
  expect(sobre.ocurridoEn).toBe(sobre.datos.altaEn);
  for (const valor of [sobre.ocurridoEn, sobre.datos.ingresoEn, sobre.datos.altaEn]) {
    expect(esFechaHoraConOffset(valor)).toBe(true);
    expect(valor).toMatch(/[+-]\d{2}:\d{2}$/);
  }
  for (const id of [
    datos.hospitalizacionId,
    datos.sedeId,
    datos.mascota.mascotaId,
    datos.tutor.tutorId,
  ]) {
    expect(id).toMatch(PATRON_UUID);
  }
  expect(['MEJORIA', 'REMISION', 'VOLUNTARIA', 'FALLECIMIENTO']).toContain(sobre.datos.motivoAlta);
  expect(['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT']).toContain(sobre.datos.tutor.tipoDocumento);
  expect(sobre.datos.noches.length).toBeGreaterThan(0);
  for (const noche of sobre.datos.noches) {
    expect(esFechaYmd(noche.fecha)).toBe(true);
    expect(noche.tramoId).toMatch(PATRON_UUID);
    expect(noche.jaulaId).toMatch(PATRON_UUID);
    expect(noche.tarifaNoche).toMatch(/^\d+\.\d{2}$/);
    expect(['GENERAL', 'AISLAMIENTO', 'UCI']).toContain(noche.area);
    expect(['GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO']).toContain(noche.categoriaImpuesto);
  }
});
