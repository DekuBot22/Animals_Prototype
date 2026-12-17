// Feature M3-005
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { declararTopologia } from '../../src/infrastructure/adapters/out/messaging/topologia';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { avisoAlta, prepararAlta } from '../support/alta-registrada';
import { CanalFalso } from '../support/amqp-falso';
import { RAIZ } from '../support/fuentes';

const cola = 'facturacion.alta-registrada';

it('Estancia del contrato común y sobre de M2-015 con eventoId nuevo', async () => {
  const contrato = readFileSync(join(RAIZ, '../docs/contratos-integracion.md'), 'utf8');
  const json = contrato.split('### `ALTA_REGISTRADA`')[1].split('```json')[1].split('```')[0];
  const ejemplo = avisoAlta();
  expect(ejemplo).toEqual(JSON.parse(json));
  for (const aviso of [ejemplo, { ...ejemplo, eventoId: randomUUID() }]) {
    const t = prepararAlta();
    const canal = await t.enviar(aviso);
    expect(t.eventos.estadoDe(aviso.eventoId)).toBe('PROCESADO');
    expect(canal.acks).toHaveLength(1);
    expect(canal.publicaciones).toEqual([]);
    expect(t.estancia.mock.calls[0][0]).toMatchObject({
      noches: 2,
      hospitalizacionId: aviso.datos.hospitalizacionId,
    });
    expect(t.cargos.mock.calls[0][0]).toMatchObject([
      { codigo: 'G-03', cantidad: '2', precioUnitario: '80000.00' },
    ]);
  }
});

it('sin clinicaId queda RECHAZADO y va a la DLQ sin escribir ni reintentar', async () => {
  const aviso = avisoAlta();
  Reflect.deleteProperty(aviso, 'clinicaId');
  const t = prepararAlta();
  const canal = await t.enviar(aviso);
  expect(t.eventos.estadoDe(aviso.eventoId)).toBe('RECHAZADO');
  expect(t.estancia).not.toHaveBeenCalled();
  expect(t.cargos).not.toHaveBeenCalled();
  expect(canal.publicaciones).toMatchObject([
    {
      exchange: 'facturacion.direct',
      routingKey: cola + '.dlq',
      opciones: { headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'SOBRE_INVALIDO' } },
    },
  ]);
  expect(canal.publicaciones[0].opciones.headers).not.toHaveProperty('x-retry-count');
  expect(canal.acks).toHaveLength(1);
});

it('T004 enlaza las tres colas y agenda.alta.registrada', async () => {
  const canal = new CanalFalso();
  await declararTopologia(canal, MODULO);
  expect(canal.enlaces).toEqual(
    expect.arrayContaining([
      [cola, 'veterinaria.events', 'agenda.alta.registrada'],
      ...[cola, cola + '.retry.30s', cola + '.dlq'].map((c) => [c, 'facturacion.direct', c]),
    ]),
  );
  expect(canal.assertQueue).toHaveBeenCalledWith(cola + '.retry.30s', {
    durable: true,
    arguments: {
      'x-message-ttl': 30000,
      'x-dead-letter-exchange': 'facturacion.direct',
      'x-dead-letter-routing-key': cola,
    },
  });
});
