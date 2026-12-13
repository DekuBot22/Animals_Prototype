// Feature M2-015
import type { NocheCobrable } from '../../../model/hospitalizacion/noche-cobrable';

export const REGISTRAR_ALTA_HOSPITALARIA = Symbol('REGISTRAR_ALTA_HOSPITALARIA');

export type NocheVisible = Pick<NocheCobrable, 'fecha' | 'jaulaCodigo' | 'area' | 'tarifaNoche'>;

export interface AltaRegistrada {
  altaEn: string;
  noches: NocheVisible[];
}

export interface LiquidacionPrevia {
  noches: NocheVisible[];
  totalBase: string;
}

export interface RegistrarAltaHospitalariaUseCase {
  registrar(id: string, solicitud: Record<string, unknown>): Promise<AltaRegistrada>;
  previa(id: string): Promise<LiquidacionPrevia>;
}
