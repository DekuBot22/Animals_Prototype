// Feature BASE
// Las pruebas de integración usan PostgreSQL y RabbitMQ reales (docker compose) y se SALTAN si no
// están definidas TEST_DATABASE_URL / TEST_RABBITMQ_URL.
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? '';
export const TEST_RABBITMQ_URL = process.env.TEST_RABBITMQ_URL ?? '';

export const describeConBaseDeDatos = TEST_DATABASE_URL ? describe : describe.skip;
export const describeConRabbit = TEST_RABBITMQ_URL ? describe : describe.skip;

export const avisoDeIntegracion =
  'Integración omitida: define TEST_DATABASE_URL (PostgreSQL con las migraciones aplicadas) y/o TEST_RABBITMQ_URL.';
if (!TEST_DATABASE_URL && !TEST_RABBITMQ_URL && process.env.JEST_WORKER_ID === '1') {
  // Un solo aviso por ejecución.
  // eslint-disable-next-line no-console
  console.info(avisoDeIntegracion);
}
