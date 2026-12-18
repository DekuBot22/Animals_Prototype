// Feature ARRANQUE
import { informar, solicitarParada } from './procesos.mjs';

await solicitarParada().catch(informar);
