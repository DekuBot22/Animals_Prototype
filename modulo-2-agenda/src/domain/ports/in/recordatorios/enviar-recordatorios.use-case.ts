// Feature M2-017
export const ENVIAR_RECORDATORIOS = Symbol('ENVIAR_RECORDATORIOS');

export interface ResultadoCorridaRecordatorios {
  mensajesFallidos: number;
  primerError?: string;
}

export interface EnviarRecordatoriosUseCase {
  ejecutar(): Promise<ResultadoCorridaRecordatorios>;
}
