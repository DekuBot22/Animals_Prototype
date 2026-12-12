// Feature M2-011
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { RAIZ } from './fuentes';

export type SobreMascotaInactivada = SobreEvento<{
  mascotaId: string;
  nombre: string;
  motivo: 'FALLECIMIENTO';
  fecha: string;
  registradaEn: string;
}>;

const contrato = readFileSync(join(RAIZ, '..', 'docs', 'contratos-integracion.md'), 'utf8');
const ejemplo = /^### `MASCOTA_INACTIVADA`[^\r\n]*[\s\S]*?```json\r?\n([\s\S]*?)\r?\n```/m.exec(
  contrato,
);
if (!ejemplo) throw new Error('Falta el ejemplo de MASCOTA_INACTIVADA en el contrato común.');

export const ejemploMascotaInactivada = JSON.parse(ejemplo[1]) as SobreMascotaInactivada;
