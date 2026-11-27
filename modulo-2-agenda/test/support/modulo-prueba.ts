// Feature BASE
// Configuración de módulo FIJA para las pruebas unitarias (la de M2, tomada del JSON del modelo
// SDD): así las pruebas no dependen de qué módulo se instanció. Las pruebas que arrancan el
// AppModule completo usan el `MODULO` real de la instancia.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ConfiguracionModulo } from '../../src/infrastructure/config/modulo.config.tipos';

export const MODULO_PRUEBA = JSON.parse(
  readFileSync(join(__dirname, '..', 'fixtures', 'modulos', 'M2.json'), 'utf8'),
) as unknown as ConfiguracionModulo;
