// Feature M3-011
import type { Arqueo, SesionCaja } from '../../../model/caja/sesion-caja';
import type { Pagina, ParametrosPaginacion } from '../../../model/shared/paginacion';
import type { ResumenDePagos } from '../../out/caja/pagos-de-sesion.port';

export const ABRIR_Y_CERRAR_CAJA = Symbol('ABRIR_Y_CERRAR_CAJA');
export interface SolicitudCierre {
  efectivoContado: string;
  version: number;
  observaciones?: string;
}
export interface ConsultaArqueos extends Partial<ParametrosPaginacion> {
  desde?: string;
  hasta?: string;
  sedeId?: string;
  cajeroId?: string;
}
export type SesionListado = Omit<SesionCaja, 'clinicaId' | 'abiertaEn' | 'cerradaEn'> & {
  abiertaEn: string;
  cerradaEn: string | null;
};
export type MiCaja = Pick<
  SesionListado,
  'sesionCajaId' | 'sedeId' | 'cajeroNombre' | 'estado' | 'abiertaEn' | 'baseInicial' | 'version'
> &
  ResumenDePagos & { efectivoEsperado: string; deDiasAnteriores: boolean };
export interface AbrirYCerrarCajaUseCase {
  abrir(baseInicial: string): Promise<{ sesionCajaId: string; abiertaEn: string }>;
  actual(): Promise<MiCaja>;
  cerrar(id: string, entrada: SolicitudCierre): Promise<Arqueo>;
  listar(consulta: ConsultaArqueos): Promise<Pagina<SesionListado>>;
}
