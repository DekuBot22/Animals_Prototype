// Feature M2-009
import type { ItemSalaEspera } from '../../../model/citas/sala-espera';

export const CONSULTAR_SALA_DE_ESPERA = Symbol('CONSULTAR_SALA_DE_ESPERA');

export interface SolicitudSalaEspera {
  version: number;
}

export interface ConsultarSalaDeEsperaUseCase {
  listar(): Promise<{ items: ItemSalaEspera[] }>;
  atender(
    citaId: string,
    solicitud: SolicitudSalaEspera,
  ): Promise<{
    estado: 'EN_ATENCION';
    urlAtencion: string;
    version: number;
  }>;
  devolver(
    citaId: string,
    solicitud: SolicitudSalaEspera,
  ): Promise<{
    estado: 'EN_SALA';
    version: number;
  }>;
}
