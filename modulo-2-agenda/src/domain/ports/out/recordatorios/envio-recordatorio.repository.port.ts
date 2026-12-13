// Feature M2-017
import type {
  ClaveEnvioRecordatorio,
  IdentidadOrigenRecordatorio,
  OrigenRecordatorio,
  OrigenVacuna,
  TipoRecordatorio,
} from '../../../model/recordatorios/elegibilidad-recordatorio';
import type { ActualizacionEnvioRecordatorio } from '../../../model/recordatorios/envio-recordatorio';
import type { DatosCorreoRecordatorio } from '../../../model/recordatorios/mensaje-recordatorio';

export const ENVIO_RECORDATORIO_REPOSITORY = Symbol('ENVIO_RECORDATORIO_REPOSITORY');

export type CandidatoRecordatorio =
  | OrigenRecordatorio
  | (IdentidadOrigenRecordatorio & { programadoPara: null });

export interface EnvioRecordatorioRepositoryPort {
  listar(
    tipo: TipoRecordatorio,
    ahora: Date,
    limite: number,
    desde?: IdentidadOrigenRecordatorio,
  ): Promise<CandidatoRecordatorio[]>;
  vencerAviso(
    clave: IdentidadOrigenRecordatorio,
    decidir: (origen: OrigenVacuna) => Date | undefined,
  ): Promise<void>;
  conEnvio(
    clave: ClaveEnvioRecordatorio,
    procesar: (
      origen: OrigenRecordatorio,
      datos: DatosCorreoRecordatorio,
      intentos: number,
    ) => Promise<ActualizacionEnvioRecordatorio | undefined>,
  ): Promise<void>;
}
