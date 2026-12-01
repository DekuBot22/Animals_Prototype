// Feature M1-001
// Calcula la próxima dosis como lo hará M1-010 al aplicar una vacuna: con la dosis del esquema que
// devuelve la API y la lógica de dominio (`DosisEsquema.proximaDosisDesde`).
import { DosisEsquema } from '../../src/domain/model/catalogos/esquema-vacunacion';

interface EsquemaApi {
  dosis: Array<{
    dosisCodigo: string;
    nombre: string;
    orden: number;
    edadMinimaSemanas: number;
    intervaloDias: number | null;
    activa: boolean;
  }>;
}

export function proximaDosisConEsquema(
  esquema: EsquemaApi,
  dosisCodigo: string,
  fechaAplicacion: string,
): string | null {
  const dosis = esquema.dosis.find((d) => d.dosisCodigo === dosisCodigo && d.activa);
  if (!dosis) throw new Error(`La dosis ${dosisCodigo} no está activa en el esquema`);
  return new DosisEsquema({ id: 'x', ...dosis }).proximaDosisDesde(fechaAplicacion);
}
