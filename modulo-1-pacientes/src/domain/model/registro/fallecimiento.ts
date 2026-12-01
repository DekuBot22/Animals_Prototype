// Feature M1-005
// Fallecimiento: fecha, causa y responsable del registro (entidad clave de la spec, FR-001 y FR-004).
// Irreversible en la versión 1 (BR-001): no hay operación que lo deshaga. La fecha va entre el
// nacimiento (si se conoce) y hoy, ambos en la zona de la clínica y como `YYYY-MM-DD`. Sin NestJS
// ni Prisma.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { FechaFallecimientoInvalidaError } from '../../errors/fecha-fallecimiento-invalida.error';
import { esFechaYmd } from '../shared/fechas';

export const LARGO_MAXIMO_CAUSA = 500;

export interface DatosFallecimiento {
  /** `YYYY-MM-DD`. */
  fecha: string;
  causa: string | null;
  /** Quién lo registró. Nulo solo en datos sembrados sin ese dato. */
  registradoPor: string | null;
  /** Cuándo se registró (instante). */
  registradoEn: Date | null;
}

/** Lo que llega del cuerpo de la petición, sin validar. */
export interface EntradaDeFallecimiento {
  fecha: unknown;
  causa?: unknown;
}

export interface ContextoDeFallecimiento {
  /** `YYYY-MM-DD` o nulo si la mascota no tiene fecha de nacimiento. */
  fechaNacimiento: string | null;
  /** Hoy en la zona de la clínica, `YYYY-MM-DD`. */
  hoy: string;
  registradoPor: string;
  registradoEn: Date;
}

export class Fallecimiento {
  readonly fecha: string;
  readonly causa: string | null;
  readonly registradoPor: string | null;
  readonly registradoEn: Date | null;

  constructor(datos: DatosFallecimiento) {
    this.fecha = datos.fecha;
    this.causa = datos.causa;
    this.registradoPor = datos.registradoPor;
    this.registradoEn = datos.registradoEn;
  }

  /**
   * Valida el dato (`DATOS_INVALIDOS` con todos los problemas) y después el rango de la fecha
   * (`FECHA_FALLECIMIENTO_INVALIDA`, FR-001).
   */
  static registrar(
    entrada: EntradaDeFallecimiento,
    contexto: ContextoDeFallecimiento,
  ): Fallecimiento {
    const problemas: DetalleError[] = [];

    let fecha = '';
    if (entrada.fecha === undefined || entrada.fecha === null || entrada.fecha === '') {
      problemas.push({ campo: 'fecha', problema: 'Es obligatoria' });
    } else if (!esFechaYmd(entrada.fecha)) {
      problemas.push({ campo: 'fecha', problema: 'Use una fecha real con formato AAAA-MM-DD' });
    } else {
      fecha = entrada.fecha;
    }

    let causa: string | null = null;
    if (entrada.causa !== undefined && entrada.causa !== null) {
      if (typeof entrada.causa !== 'string') {
        problemas.push({ campo: 'causa', problema: 'Debe ser texto' });
      } else {
        const limpia = entrada.causa.trim();
        if (limpia.length > LARGO_MAXIMO_CAUSA) {
          problemas.push({ campo: 'causa', problema: `Máximo ${LARGO_MAXIMO_CAUSA} caracteres` });
        }
        causa = limpia === '' ? null : limpia;
      }
    }
    if (problemas.length > 0) throw new DatosInvalidosError(problemas);

    const antesDelNacimiento =
      contexto.fechaNacimiento !== null && fecha < contexto.fechaNacimiento;
    if (fecha > contexto.hoy || antesDelNacimiento) throw new FechaFallecimientoInvalidaError();

    return new Fallecimiento({
      fecha,
      causa,
      registradoPor: contexto.registradoPor,
      registradoEn: contexto.registradoEn,
    });
  }
}
