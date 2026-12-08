// Feature M1-010
// Vacuna aplicada (entidad «Vacuna aplicada»): la aplicación de una dosis del esquema con su lote,
// creada al FINALIZAR la atención por cada línea de insumo de categoría vacuna (FR-005). Inmutable.
// `id` es el `aplicacionId` del aviso `VACUNA_APLICADA` (clave de idempotencia para M2-016). Toda
// vacuna aplicada tiene lote y dosis (NFR-001, SC-001): el constructor lo exige. La próxima dosis
// viene de la línea, calculada al agregarla: un cambio posterior del esquema no la mueve (BR-002).
// El contrato manda sobre los campos del aviso (`docs/contratos-integracion.md`).
import { DosisRequeridaError } from '../../errors/dosis-requerida.error';
import { LoteNoValidoError } from '../../errors/lote-no-valido.error';
import { fechaConOffset } from '../shared/fechas';
import type { Mascota } from '../registro/mascota';
import type { Tutor } from '../registro/tutor';
import type { ContextoFinalizacionAtencion } from './contexto-finalizacion-atencion';
import { CATEGORIA_VACUNA } from './insumo-aplicado';
import type { LineaInsumo } from './linea-servicio-insumo';

export const TIPO_EVENTO_VACUNA_APLICADA = 'VACUNA_APLICADA';

export interface DatosVacunaAplicada {
  /** `aplicacionId`. */
  id: string;
  clinicaId: string;
  sedeId: string;
  mascotaId: string;
  atencionId: string;
  /** La línea de insumo de la que sale (única: una línea, una vacuna aplicada). */
  insumoLineaId: string;
  productoId: string;
  nombreVacuna: string;
  loteId: string;
  codigoLote: string;
  dosisCodigo: string;
  dosisNombre: string;
  aplicadaEn: Date;
  /** `YYYY-MM-DD`; nulo si el esquema no prevé otra dosis. */
  proximaDosisFecha: string | null;
  veterinarioId: string;
  veterinarioNombre: string;
}

export class VacunaAplicada {
  readonly id: string;
  readonly clinicaId: string;
  readonly sedeId: string;
  readonly mascotaId: string;
  readonly atencionId: string;
  readonly insumoLineaId: string;
  readonly productoId: string;
  readonly nombreVacuna: string;
  readonly loteId: string;
  readonly codigoLote: string;
  readonly dosisCodigo: string;
  readonly dosisNombre: string;
  readonly aplicadaEn: Date;
  readonly proximaDosisFecha: string | null;
  readonly veterinarioId: string;
  readonly veterinarioNombre: string;

  constructor(datos: DatosVacunaAplicada) {
    // NFR-001 y SC-001: sin lote o sin dosis no hay vacuna aplicada.
    if (datos.loteId.trim() === '' || datos.codigoLote.trim() === '') throw new LoteNoValidoError();
    if (datos.dosisCodigo.trim() === '' || datos.dosisNombre.trim() === '') {
      throw new DosisRequeridaError();
    }
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.sedeId = datos.sedeId;
    this.mascotaId = datos.mascotaId;
    this.atencionId = datos.atencionId;
    this.insumoLineaId = datos.insumoLineaId;
    this.productoId = datos.productoId;
    this.nombreVacuna = datos.nombreVacuna;
    this.loteId = datos.loteId;
    this.codigoLote = datos.codigoLote;
    this.dosisCodigo = datos.dosisCodigo;
    this.dosisNombre = datos.dosisNombre;
    this.aplicadaEn = datos.aplicadaEn;
    this.proximaDosisFecha = datos.proximaDosisFecha;
    this.veterinarioId = datos.veterinarioId;
    this.veterinarioNombre = datos.veterinarioNombre;
  }

  /**
   * Crea la vacuna aplicada de una línea de vacuna de una atención ya finalizada. `dosisNombre` es
   * el de la dosis del esquema de la especie.
   */
  static desdeLinea(
    id: string,
    linea: LineaInsumo,
    dosisNombre: string,
    contexto: ContextoFinalizacionAtencion,
  ): VacunaAplicada {
    if (linea.dosisCodigo === null) throw new DosisRequeridaError();
    // Las vacunas siempre llevan lote (M1-010 lo exige al agregarlas); esto es solo defensivo.
    if (linea.loteId === null || linea.codigoLote === null) throw new LoteNoValidoError();
    return new VacunaAplicada({
      id,
      clinicaId: linea.clinicaId,
      sedeId: contexto.atencion.sedeId,
      mascotaId: contexto.atencion.mascotaId,
      atencionId: contexto.atencion.id,
      insumoLineaId: linea.id,
      productoId: linea.productoId,
      nombreVacuna: linea.nombre,
      loteId: linea.loteId,
      codigoLote: linea.codigoLote,
      dosisCodigo: linea.dosisCodigo,
      dosisNombre,
      aplicadaEn: contexto.ahora,
      proximaDosisFecha: linea.proximaDosisFecha,
      veterinarioId: contexto.atencion.veterinarioId,
      veterinarioNombre: contexto.atencion.veterinarioNombre,
    });
  }
}

/** Las líneas de la atención que son vacunas, en el orden en que se agregaron. */
export function lineasDeVacuna(insumos: readonly LineaInsumo[]): LineaInsumo[] {
  return insumos.filter((l) => l.categoriaProducto === CATEGORIA_VACUNA);
}

export interface VacunaAplicadaDatos {
  aplicacionId: string;
  atencionId: string;
  sedeId: string;
  aplicadaEn: string;
  mascota: { mascotaId: string; nombre: string; especieCodigo: string };
  tutor: {
    tutorId: string;
    nombre: string;
    email: string | null;
    telefono: string | null;
    aceptaRecordatorios: boolean;
  };
  vacuna: {
    productoId: string;
    nombre: string;
    loteId: string;
    codigoLote: string;
    dosisCodigo: string;
    dosisNombre: string;
  };
  proximaDosisFecha: string | null;
}

/**
 * Los datos del aviso `VACUNA_APLICADA` (contrato de la raíz). `email`, `telefono` y
 * `proximaDosisFecha` son opcionales: viajan como `null` cuando no hay valor (como `citaId` en
 * `ATENCION_FINALIZADA`). `aceptaRecordatorios` es la
 * autorización del tutor al finalizar (si es `false`, M2 no programa aviso).
 */
export function datosDeVacunaAplicada(
  vacuna: VacunaAplicada,
  mascota: Pick<Mascota, 'id' | 'nombre'>,
  especieCodigo: string,
  tutor: Pick<Tutor, 'id' | 'nombre' | 'email' | 'telefono' | 'aceptaRecordatorios'>,
  zonaHoraria: string,
): VacunaAplicadaDatos {
  return {
    aplicacionId: vacuna.id,
    atencionId: vacuna.atencionId,
    sedeId: vacuna.sedeId,
    aplicadaEn: fechaConOffset(vacuna.aplicadaEn, zonaHoraria),
    mascota: { mascotaId: mascota.id, nombre: mascota.nombre, especieCodigo },
    tutor: {
      tutorId: tutor.id,
      nombre: tutor.nombre,
      email: tutor.email,
      telefono: tutor.telefono,
      aceptaRecordatorios: tutor.aceptaRecordatorios,
    },
    vacuna: {
      productoId: vacuna.productoId,
      nombre: vacuna.nombreVacuna,
      loteId: vacuna.loteId,
      codigoLote: vacuna.codigoLote,
      dosisCodigo: vacuna.dosisCodigo,
      dosisNombre: vacuna.dosisNombre,
    },
    proximaDosisFecha: vacuna.proximaDosisFecha,
  };
}
