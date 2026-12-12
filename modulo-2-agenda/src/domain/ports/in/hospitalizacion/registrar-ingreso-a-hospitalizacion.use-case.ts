// Feature M2-012
export const REGISTRAR_INGRESO_A_HOSPITALIZACION = Symbol('REGISTRAR_INGRESO_A_HOSPITALIZACION');

export interface IngresoRegistrado {
  hospitalizacionId: string;
  tramoId: string;
  ingresoEn: string;
  version: number;
}

export interface RegistrarIngresoAHospitalizacionUseCase {
  registrar(solicitud: Record<string, unknown>): Promise<IngresoRegistrado>;
}
