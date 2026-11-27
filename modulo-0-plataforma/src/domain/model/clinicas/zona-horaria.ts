// Feature M0-002
// Zona horaria IANA de la clínica (FR-001, FR-006): opcional, por defecto la hora de Colombia.
import { ZonaHorariaInvalidaError } from '../../errors/zona-horaria-invalida.error';
import { esZonaHorariaValida, ZONA_HORARIA_POR_DEFECTO } from '../shared/fechas';

let conocidas: ReadonlySet<string> | null = null;

/** Zonas de `Intl.supportedValuesOf('timeZone')` más `UTC` (que esa lista no incluye). */
function zonasConocidas(): ReadonlySet<string> {
  if (!conocidas) {
    const intl = Intl as unknown as { supportedValuesOf?: (clave: string) => string[] };
    conocidas = new Set([...(intl.supportedValuesOf?.('timeZone') ?? []), 'UTC']);
  }
  return conocidas;
}

export class ZonaHoraria {
  private constructor(readonly valor: string) {}

  /** Sin valor (`undefined` o `null`) queda `America/Bogota`; un valor que no es zona IANA lanza `ZONA_HORARIA_INVALIDA`. */
  static desde(texto?: string | null): ZonaHoraria {
    if (texto === undefined || texto === null) return new ZonaHoraria(ZONA_HORARIA_POR_DEFECTO);
    if (!esZonaHorariaValida(texto) || !zonasConocidas().has(texto))
      throw new ZonaHorariaInvalidaError();
    return new ZonaHoraria(texto);
  }
}
