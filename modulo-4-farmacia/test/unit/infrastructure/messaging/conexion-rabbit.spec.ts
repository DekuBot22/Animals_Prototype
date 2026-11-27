// Feature BASE
import type { Entorno } from '../../../../src/infrastructure/config/entorno';
import { MODULO_PRUEBA as MODULO } from '../../../support/modulo-prueba';
import {
  BrokerNoDisponibleError,
  ConexionRabbit,
} from '../../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { ConexionFalsa } from '../../../support/amqp-falso';

const entorno = (rabbitmqUrl: string): Entorno => ({
  puerto: 3002,
  databaseUrl: 'postgresql://x',
  rabbitmqUrl,
  corsOrigenes: [],
  clientes: [],
});

const OPCIONES = { esperaInicialMs: 5, esperaMaximaMs: 20 };
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function hasta(condicion: () => boolean, ms = 1000): Promise<void> {
  const limite = Date.now() + ms;
  while (!condicion()) {
    if (Date.now() > limite) throw new Error('la condición no se cumplió a tiempo');
    await esperar(2);
  }
}

describe('ConexionRabbit', () => {
  it('con RABBITMQ_URL vacía queda desactivada y no se conecta', async () => {
    const fabrica = jest.fn();
    const conexion = new ConexionRabbit(entorno(''), fabrica, OPCIONES, MODULO);
    conexion.onModuleInit();
    expect(conexion.estaDesactivada()).toBe(true);
    expect(conexion.estaConectada()).toBe(false);
    expect(fabrica).not.toHaveBeenCalled();
    expect(() => conexion.obtenerCanalPublicacion()).toThrow(BrokerNoDisponibleError);
    await expect(conexion.crearCanal()).rejects.toBeInstanceOf(BrokerNoDisponibleError);
  });

  it('al conectar declara la topología completa de modulo.config.ts', async () => {
    const amqp = new ConexionFalsa();
    const conexion = new ConexionRabbit(
      entorno('amqp://x'),
      async () => amqp as never,
      OPCIONES,
      MODULO,
    );
    conexion.onModuleInit();
    await hasta(() => conexion.estaConectada());

    const canal = amqp.canales[0];
    const colas = canal.asserts.filter(([tipo]) => tipo === 'queue').map(([, nombre]) => nombre);
    expect(colas).toHaveLength(MODULO.colasConsumidas.length * 3);
    expect(canal.asserts.filter(([tipo]) => tipo === 'exchange').map(([, n]) => n)).toEqual([
      'veterinaria.events',
      'agenda.direct',
    ]);
    await conexion.onModuleDestroy();
    expect(amqp.close).toHaveBeenCalled();
  });

  it('avisa a los suscriptores en cada conexión, también si ya estaba conectada', async () => {
    const amqp = new ConexionFalsa();
    const conexion = new ConexionRabbit(
      entorno('amqp://x'),
      async () => amqp as never,
      OPCIONES,
      MODULO,
    );
    const antes = jest.fn();
    await conexion.alConectar(antes);
    conexion.onModuleInit();
    await hasta(() => conexion.estaConectada());
    await hasta(() => antes.mock.calls.length === 1);

    const despues = jest.fn();
    await conexion.alConectar(despues);
    expect(despues).toHaveBeenCalledTimes(1);
    await conexion.onModuleDestroy();
  });

  it('reconecta con espera cuando falla la conexión inicial', async () => {
    const amqp = new ConexionFalsa();
    const fabrica = jest
      .fn()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValue(amqp);
    const conexion = new ConexionRabbit(entorno('amqp://x'), fabrica, OPCIONES, MODULO);
    conexion.onModuleInit();
    await hasta(() => conexion.estaConectada());
    expect(fabrica).toHaveBeenCalledTimes(3);
    await conexion.onModuleDestroy();
  });

  it('si el broker corta la conexión, reconecta, vuelve a declarar y reactiva a los suscriptores', async () => {
    const primera = new ConexionFalsa();
    const segunda = new ConexionFalsa();
    const fabrica = jest.fn().mockResolvedValueOnce(primera).mockResolvedValue(segunda);
    const conexion = new ConexionRabbit(entorno('amqp://x'), fabrica, OPCIONES, MODULO);
    const suscriptor = jest.fn();
    await conexion.alConectar(suscriptor);
    conexion.onModuleInit();
    await hasta(() => suscriptor.mock.calls.length === 1);

    primera.caer();
    expect(conexion.estaConectada()).toBe(false);
    expect(() => conexion.obtenerCanalPublicacion()).toThrow(BrokerNoDisponibleError);

    await hasta(() => suscriptor.mock.calls.length === 2);
    expect(conexion.estaConectada()).toBe(true);
    expect(segunda.canales[0].asserts.length).toBeGreaterThan(0);
    await conexion.onModuleDestroy();
  });

  it('no reconecta después de cerrar el módulo', async () => {
    const amqp = new ConexionFalsa();
    const fabrica = jest.fn().mockResolvedValue(amqp);
    const conexion = new ConexionRabbit(entorno('amqp://x'), fabrica, OPCIONES, MODULO);
    conexion.onModuleInit();
    await hasta(() => conexion.estaConectada());
    await conexion.onModuleDestroy();
    amqp.emit('close');
    await esperar(40);
    expect(fabrica).toHaveBeenCalledTimes(1);
  });
});
