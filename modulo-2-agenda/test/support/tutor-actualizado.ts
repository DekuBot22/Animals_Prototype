// Feature M2-018
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { RAIZ } from './fuentes';

export type SobreTutorActualizado = SobreEvento<{
  motivo: 'DATOS_DE_CONTACTO' | 'CAMBIO_DE_TUTOR';
  mascotaId?: string | null;
  tutor: {
    tutorId: string;
    nombre: string;
    tipoDocumento: string;
    numeroDocumento: string;
    email?: string | null;
    telefono?: string | null;
    aceptaRecordatorios: boolean;
  };
  actualizadoEn: string;
}>;

const contrato = readFileSync(join(RAIZ, '..', 'docs', 'contratos-integracion.md'), 'utf8');
const ejemplo = /^### `TUTOR_ACTUALIZADO`[^\r\n]*[\s\S]*?```json\r?\n([\s\S]*?)\r?\n```/m.exec(
  contrato,
);
if (!ejemplo) throw new Error('Falta el ejemplo de TUTOR_ACTUALIZADO en el contrato común.');
export const ejemploTutorActualizado = JSON.parse(ejemplo[1]) as SobreTutorActualizado;
