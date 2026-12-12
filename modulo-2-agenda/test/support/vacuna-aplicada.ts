// Feature M2-016
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SobreEvento } from '../../src/domain/model/shared/sobre-evento';
import { RAIZ } from './fuentes';

interface DatosVacunaAplicada {
  aplicacionId: string;
  atencionId: string;
  sedeId: string;
  aplicadaEn: string;
  mascota: { mascotaId: string; nombre: string; especieCodigo: string };
  tutor: {
    tutorId: string;
    nombre: string;
    email?: string | null;
    telefono?: string | null;
    aceptaRecordatorios: boolean;
  };
  vacuna: {
    productoId: string;
    nombre: string;
    loteId: string;
    codigoLote: string;
    dosisCodigo: string;
    dosisNombre: string;
  };
  proximaDosisFecha?: string | null;
}

export type SobreVacunaAplicada = SobreEvento<DatosVacunaAplicada>;

const contrato = readFileSync(join(RAIZ, '..', 'docs', 'contratos-integracion.md'), 'utf8');
const ejemplo = /^### `VACUNA_APLICADA`[^\r\n]*[\s\S]*?```json\r?\n([\s\S]*?)\r?\n```/m.exec(
  contrato,
);
if (!ejemplo) throw new Error('Falta el ejemplo de VACUNA_APLICADA en el contrato común.');

export const ejemploVacunaAplicada = JSON.parse(ejemplo[1]) as SobreVacunaAplicada;
