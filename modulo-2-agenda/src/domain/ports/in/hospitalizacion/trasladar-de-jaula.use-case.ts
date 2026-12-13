// Feature M2-014
export const TRASLADAR_DE_JAULA = Symbol('TRASLADAR_DE_JAULA');

export interface TrasladarDeJaulaUseCase {
  trasladar(
    hospitalizacionId: string,
    solicitud: Record<string, unknown>,
  ): Promise<{ tramoId: string; desde: string; version: number }>;
}
