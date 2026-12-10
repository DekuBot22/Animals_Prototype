// Feature M2-002
import type { CambioTarifa } from '../../../model/hospitalizacion/historial-tarifa';
import type {
  AreaJaula,
  CamposJaula,
  EstadoJaula,
  JaulaRegistrada,
} from '../../../model/hospitalizacion/jaula';

export type JaulaOperativa = Omit<JaulaRegistrada, 'clinicaId' | 'sedeId' | 'version'> & {
  ocupada: boolean;
};
export type JaulaAdministrativa = JaulaOperativa & { version: number };

export type HistorialTarifaVista = Omit<CambioTarifa, 'clinicaId' | 'jaulaId'> & {
  historialId: string;
  cambiadoEn: string;
};

export interface GestionarJaulasYTarifasDeEstanciaUseCase {
  listarAdministrativas(
    sedeId: string,
    incluirArchivadas?: boolean,
  ): Promise<{ items: JaulaAdministrativa[] }>;
  crear(sedeId: string, campos: CamposJaula): Promise<{ jaulaId: string; version: number }>;
  editar(jaulaId: string, version: number, campos: CamposJaula): Promise<{ version: number }>;
  cambiarEstado(
    jaulaId: string,
    version: number,
    estado: EstadoJaula,
  ): Promise<{ version: number }>;
  listarHistorial(jaulaId: string): Promise<{ items: HistorialTarifaVista[] }>;
  listarOperativas(filtro: {
    area?: AreaJaula;
    soloDisponibles?: boolean;
  }): Promise<{ items: JaulaOperativa[] }>;
}

export const GESTIONAR_JAULAS_USE_CASE = Symbol('GESTIONAR_JAULAS_USE_CASE');
