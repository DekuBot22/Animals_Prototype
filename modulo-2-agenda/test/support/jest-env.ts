// Feature BASE
// Feature M2-017
// Setup de `npm test`: nunca se conecta a un broker aunque el .env tenga RABBITMQ_URL (un valor
// vacío desactiva la mensajería). Las suites de integración usan TEST_RABBITMQ_URL / TEST_DATABASE_URL.
process.env.RABBITMQ_URL = '';
process.env.VERIFICAR_FILTRO_CLINICA = 'false';
process.env.RECORDATORIOS_ACTIVOS = 'false';

// Silencia los logs de Nest durante las pruebas (TEST_LOGS=1 los activa).
import { Logger } from '@nestjs/common';
if (process.env.TEST_LOGS !== '1') Logger.overrideLogger(false);
