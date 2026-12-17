// Feature BASE
// Feature M2-012
// Setup de `npm run test:e2e`: igual que jest-env.ts.
process.env.RABBITMQ_URL = '';
process.env.VERIFICAR_FILTRO_CLINICA = 'false';
process.env.AGENDA_FRONT_URL = 'https://agenda.test/m2/';

// Silencia los logs de Nest durante las pruebas (TEST_LOGS=1 los activa).
import { Logger } from '@nestjs/common';
if (process.env.TEST_LOGS !== '1') Logger.overrideLogger(false);
