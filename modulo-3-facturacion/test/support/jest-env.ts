// Feature BASE
// Feature M3-013
// Feature M3-014
// Setup de `npm test`: nunca se conecta a un broker aunque el .env tenga RABBITMQ_URL (un valor
// vacío desactiva la mensajería). Las suites de integración usan TEST_RABBITMQ_URL / TEST_DATABASE_URL.
process.env.TRANSMISION_FE_ACTIVA = 'false';
process.env.FE_PIN_SOFTWARE = '12345';
process.env.RABBITMQ_URL = '';
process.env.VERIFICAR_FILTRO_CLINICA = 'false';

// Silencia los logs de Nest durante las pruebas (TEST_LOGS=1 los activa).
import { Logger } from '@nestjs/common';
if (process.env.TEST_LOGS !== '1') Logger.overrideLogger(false);
