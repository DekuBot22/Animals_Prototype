// Feature BASE
import {
  OPCIONES_RELEVO_POR_DEFECTO,
  RelevoOutboxService,
} from '../../../src/application/services/relevo-outbox.service';
import { OutboxMemoria, PublicadorFalso, TransaccionMemoria } from '../../support/dobles';
import { sobreAtencionFinalizada } from '../../support/sobres';

function montar(opciones = OPCIONES_RELEVO_POR_DEFECTO) {
  const transaccion = new TransaccionMemoria();
  const outbox = new OutboxMemoria();
  transaccion.registrar(outbox);
  const publicador = new PublicadorFalso();
  const relevo = new RelevoOutboxService(transaccion, outbox, publicador, opciones);
  return { transaccion, outbox, publicador, relevo };
}

describe('RelevoOutboxService', () => {
  it('publica los pendientes con su routing key y los marca publicados', async () => {
    const { outbox, publicador, relevo } = montar();
    await outbox.agregar(sobreAtencionFinalizada());
    await outbox.agregar(sobreAtencionFinalizada());

    const resultado = await relevo.ejecutarCiclo();

    expect(resultado).toEqual({ publicados: 2, fallidos: 0 });
    expect(publicador.publicados.map((p) => p.routingKey)).toEqual([
      'test.atencion_finalizada',
      'test.atencion_finalizada',
    ]);
    expect(outbox.filas.every((f) => f.publicadoEn !== undefined && f.intentos === 1)).toBe(true);
  });

  it('no vuelve a publicar lo ya publicado', async () => {
    const { outbox, publicador, relevo } = montar();
    await outbox.agregar(sobreAtencionFinalizada());
    await relevo.ejecutarCiclo();
    const segundo = await relevo.ejecutarCiclo();
    expect(segundo).toEqual({ publicados: 0, fallidos: 0 });
    expect(publicador.publicados).toHaveLength(1);
  });

  it('si RabbitMQ no confirma, guarda intentos y ultimo_error y corta el ciclo para no desordenar', async () => {
    const { outbox, publicador, relevo } = montar();
    await outbox.agregar(sobreAtencionFinalizada());
    await outbox.agregar(sobreAtencionFinalizada());
    publicador.fallosPendientes = 1;

    const resultado = await relevo.ejecutarCiclo();

    expect(resultado).toEqual({ publicados: 0, fallidos: 1 });
    expect(outbox.filas[0]).toMatchObject({ intentos: 1, ultimoError: 'RabbitMQ no confirmó' });
    expect(outbox.filas[0].publicadoEn).toBeUndefined();
    expect(outbox.filas[1].intentos).toBe(0);
  });

  it('el siguiente ciclo reintenta y limpia ultimo_error (entrega al menos una vez)', async () => {
    const { outbox, publicador, relevo } = montar();
    await outbox.agregar(sobreAtencionFinalizada());
    publicador.fallosPendientes = 1;
    await relevo.ejecutarCiclo();

    const resultado = await relevo.ejecutarCiclo();

    expect(resultado).toEqual({ publicados: 1, fallidos: 0 });
    expect(outbox.filas[0]).toMatchObject({ intentos: 2, ultimoError: undefined });
  });

  it('respeta el tamaño del lote y pide una transacción con timeout largo', async () => {
    const { transaccion, outbox, publicador, relevo } = montar({
      tamanoLote: 2,
      timeoutTransaccionMs: 12_345,
    });
    for (let i = 0; i < 5; i += 1) await outbox.agregar(sobreAtencionFinalizada());
    await relevo.ejecutarCiclo();
    expect(publicador.publicados).toHaveLength(2);
    expect(transaccion.opcionesUsadas[0]).toEqual({ timeoutMs: 12_345 });
  });

  it('con el outbox vacío no hace nada', async () => {
    const { relevo } = montar();
    expect(await relevo.ejecutarCiclo()).toEqual({ publicados: 0, fallidos: 0 });
  });
});
