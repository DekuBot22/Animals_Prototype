// Feature M1-013
// Historia clínica (entidad «Historia clínica»): proyección de solo lectura de los registros clínicos
// de una mascota. Reúne en una sola línea de tiempo las atenciones FINALIZADAS, las vacunas
// aplicadas, las recetas EMITIDAS y los consentimientos firmados de atenciones finalizadas, de más
// reciente a más antigua (FR-001). Un borrador nunca entra (FR-004, SC-002): `registroDeAtencion`,
// `registroDeReceta` y `registroDeConsentimiento` lo rechazan, además de que el acceso a datos ya
// filtra. La historia sigue al animal (BR-001): todo se busca por la mascota, no por el tutor.
// El orden es total y estable: fecha descendente, luego el tipo (atención, receta, vacuna,
// consentimiento) y luego el identificador descendente; cada fuente debe ordenar igual para que
// `componerPagina` pueda tomar de cada una solo los primeros registros que la página necesita.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { esFechaYmd, inicioDelDiaLocal } from '../shared/fechas';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../shared/paginacion';
import type { Atencion, TipoDeAtencion } from './atencion';
import type { ExamenFisico } from './examen-fisico';
import type { ResumenDeConsentimiento } from './consentimiento-informado';
import type { Receta } from './receta';
import type { VacunaAplicada } from './vacuna-aplicada';

export const TIPOS_DE_REGISTRO = ['ATENCION', 'VACUNA', 'RECETA', 'CONSENTIMIENTO'] as const;
export type TipoDeRegistro = (typeof TIPOS_DE_REGISTRO)[number];

/** Orden de desempate entre registros del mismo instante (menor = primero). */
const PRIORIDAD_DE_TIPO: Record<TipoDeRegistro, number> = {
  ATENCION: 0,
  RECETA: 1,
  VACUNA: 2,
  CONSENTIMIENTO: 3,
};

/** Tope de registros que se pueden recorrer paginando (pagina por tamaño de página). */
export const MAXIMO_DE_REGISTROS_RECORRIBLES = 100_000;

/** Datos propios de cada tipo de registro, para mostrarlos sin otra consulta. */
export type DetalleDeRegistro = Record<string, string | number | null>;

export interface RegistroDeHistoria {
  tipo: TipoDeRegistro;
  /** El instante en que ocurrió: finalización, aplicación, emisión o firma. */
  fecha: Date;
  resumen: string;
  /** El `id` del registro (atención, vacuna aplicada, receta o consentimiento). */
  referenciaId: string;
  /** La atención de la que sale (la misma `referenciaId` si el registro es la atención). */
  atencionId: string;
  veterinarioNombre: string | null;
  detalle: DetalleDeRegistro;
}

/** Un punto de la curva de peso: el peso del examen de una atención finalizada. */
export interface PuntoDePeso {
  atencionId: string;
  fecha: Date;
  /** Texto decimal con 2 decimales (`"12.40"`). */
  pesoKg: string;
}

export interface FiltroDeHistoria {
  /** Los tipos pedidos; todos si no se filtró. */
  tipos: readonly TipoDeRegistro[];
  /** Inicio del día `desde` en la zona de la clínica (incluido); nulo = sin límite. */
  desde: Date | null;
  /** Inicio del día siguiente a `hasta` (excluido), de modo que todo el día `hasta` entra. */
  hasta: Date | null;
}

export interface EntradaDeFiltroDeHistoria {
  tipo?: unknown;
  desde?: unknown;
  hasta?: unknown;
}

const vacio = (valor: unknown): boolean => valor === undefined || valor === null || valor === '';

function diaSiguiente(ymd: string): string {
  const [anio, mes, dia] = ymd.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia + 1)).toISOString().slice(0, 10);
}

/**
 * FR-002: filtro por tipo de registro y rango de fechas. Las fechas son días `YYYY-MM-DD` de la
 * clínica (`desde` desde su primer instante, `hasta` hasta el último del día). Todos los problemas
 * juntos en un `DATOS_INVALIDOS`.
 */
export function validarFiltroDeHistoria(
  entrada: EntradaDeFiltroDeHistoria,
  zonaHoraria: string,
): FiltroDeHistoria {
  const detalles: DetalleError[] = [];
  let tipos: readonly TipoDeRegistro[] = TIPOS_DE_REGISTRO;
  if (!vacio(entrada.tipo)) {
    if (
      typeof entrada.tipo !== 'string' ||
      !(TIPOS_DE_REGISTRO as readonly string[]).includes(entrada.tipo)
    ) {
      detalles.push({
        campo: 'tipo',
        problema: `Debe ser uno de: ${TIPOS_DE_REGISTRO.join(', ')}`,
      });
    } else {
      tipos = [entrada.tipo as TipoDeRegistro];
    }
  }

  const dia = (valor: unknown, campo: string): string | null => {
    if (vacio(valor)) return null;
    if (!esFechaYmd(valor)) {
      detalles.push({ campo, problema: 'Debe ser una fecha con formato AAAA-MM-DD' });
      return null;
    }
    return valor;
  };
  const desdeYmd = dia(entrada.desde, 'desde');
  const hastaYmd = dia(entrada.hasta, 'hasta');
  if (desdeYmd !== null && hastaYmd !== null && desdeYmd > hastaYmd) {
    detalles.push({ campo: 'hasta', problema: 'No puede ser anterior a la fecha desde' });
  }
  if (detalles.length > 0) throw new DatosInvalidosError(detalles);

  return {
    tipos,
    desde: desdeYmd === null ? null : inicioDelDiaLocal(desdeYmd, zonaHoraria),
    hasta: hastaYmd === null ? null : inicioDelDiaLocal(diaSiguiente(hastaYmd), zonaHoraria),
  };
}

/** La página pedida no puede exigir recorrer más registros de los que se aceptan. */
export function exigirPaginaRecorrible(paginacion: ParametrosPaginacion): number {
  const limite = paginacion.pagina * paginacion.tamanoPagina;
  if (limite > MAXIMO_DE_REGISTROS_RECORRIBLES) {
    throw new DatosInvalidosError([
      {
        campo: 'pagina',
        problema: `Solo se pueden recorrer ${MAXIMO_DE_REGISTROS_RECORRIBLES} registros; use los filtros`,
      },
    ]);
  }
  return limite;
}

const ETIQUETA_DE_ATENCION: Record<TipoDeAtencion, string> = {
  CONSULTA: 'Consulta',
  CONTROL: 'Control',
  VACUNACION: 'Vacunación',
  URGENCIA: 'Urgencia',
  EVOLUCION: 'Evolución',
};

const ETIQUETA_DE_CONSENTIMIENTO: Record<string, string> = {
  CIRUGIA: 'cirugía',
  ANESTESIA: 'anestesia',
  EUTANASIA: 'eutanasia',
  OTRO: 'otro procedimiento',
};

/** La atención finalizada como registro de la historia (FR-004: un borrador no entra). */
export function registroDeAtencion(atencion: Atencion): RegistroDeHistoria {
  if (atencion.estado !== 'FINALIZADA' || atencion.finalizadaEn === null) {
    throw new Error('La historia clínica solo incluye atenciones finalizadas');
  }
  const diagnostico = atencion.diagnosticoDefinitivo ?? atencion.diagnosticoPresuntivo;
  const partes = [
    `${ETIQUETA_DE_ATENCION[atencion.tipo]}: ${atencion.motivo ?? 'sin motivo registrado'}`,
  ];
  if (diagnostico !== null) partes.push(`Diagnóstico: ${diagnostico}`);
  return {
    tipo: 'ATENCION',
    fecha: atencion.finalizadaEn,
    resumen: partes.join(' · '),
    referenciaId: atencion.id,
    atencionId: atencion.id,
    veterinarioNombre: atencion.veterinarioNombre,
    detalle: {
      tipoDeAtencion: atencion.tipo,
      motivo: atencion.motivo,
      anamnesis: atencion.anamnesis,
      diagnosticoPresuntivo: atencion.diagnosticoPresuntivo,
      diagnosticoDefinitivo: atencion.diagnosticoDefinitivo,
      planTratamiento: atencion.planTratamiento,
      observaciones: atencion.observaciones,
      pesoKg: atencion.examenFisico?.datos().pesoKg ?? null,
    },
  };
}

export function registroDeVacuna(vacuna: VacunaAplicada): RegistroDeHistoria {
  return {
    tipo: 'VACUNA',
    fecha: vacuna.aplicadaEn,
    resumen: `${vacuna.nombreVacuna} · ${vacuna.dosisNombre}`,
    referenciaId: vacuna.id,
    atencionId: vacuna.atencionId,
    veterinarioNombre: vacuna.veterinarioNombre,
    detalle: {
      nombreVacuna: vacuna.nombreVacuna,
      dosis: vacuna.dosisNombre,
      codigoLote: vacuna.codigoLote,
      proximaDosisFecha: vacuna.proximaDosisFecha,
    },
  };
}

/** La receta EMITIDA como registro de la historia; una receta en borrador no entra. */
export function registroDeReceta(receta: Receta, cantidadDeItems: number): RegistroDeHistoria {
  if (receta.estado !== 'EMITIDA' || receta.emitidaEn === null) {
    throw new Error('La historia clínica solo incluye recetas emitidas');
  }
  const medicamentos = `${cantidadDeItems} ${cantidadDeItems === 1 ? 'medicamento' : 'medicamentos'}`;
  return {
    tipo: 'RECETA',
    fecha: receta.emitidaEn,
    resumen: `Receta ${receta.codigo ?? 'sin código'} · ${medicamentos}`,
    referenciaId: receta.id,
    atencionId: receta.atencionId,
    veterinarioNombre: receta.veterinarioNombre,
    detalle: {
      codigo: receta.codigo,
      cantidadDeMedicamentos: cantidadDeItems,
      venceEn: receta.venceEn,
    },
  };
}

export function registroDeConsentimiento(
  consentimiento: ResumenDeConsentimiento,
): RegistroDeHistoria {
  const procedimiento =
    ETIQUETA_DE_CONSENTIMIENTO[consentimiento.tipo] ?? consentimiento.tipo.toLowerCase();
  return {
    tipo: 'CONSENTIMIENTO',
    fecha: consentimiento.firmadoEn,
    resumen: `Consentimiento de ${procedimiento} firmado por ${consentimiento.firmante.nombre}`,
    referenciaId: consentimiento.id,
    atencionId: consentimiento.atencionId,
    veterinarioNombre: null,
    detalle: {
      tipoDeConsentimiento: consentimiento.tipo,
      firmante: consentimiento.firmante.nombre,
      tipoDeFirmante: consentimiento.firmante.tipo,
    },
  };
}

/** FR-003 y caso límite: el peso del examen de una atención finalizada; nulo si no lo tomó. */
export function puntoDePeso(
  atencionId: string,
  finalizadaEn: Date | null,
  examen: ExamenFisico | null,
): PuntoDePeso | null {
  const pesoKg = examen?.datos().pesoKg ?? null;
  if (finalizadaEn === null || pesoKg === null) return null;
  return { atencionId, fecha: finalizadaEn, pesoKg };
}

export function compararRegistros(a: RegistroDeHistoria, b: RegistroDeHistoria): number {
  return (
    b.fecha.getTime() - a.fecha.getTime() ||
    PRIORIDAD_DE_TIPO[a.tipo] - PRIORIDAD_DE_TIPO[b.tipo] ||
    (a.referenciaId < b.referenciaId ? 1 : a.referenciaId > b.referenciaId ? -1 : 0)
  );
}

/** Lo que entrega cada fuente: cuántos registros tiene en total y los primeros, ya ordenados. */
export interface FuenteOrdenada {
  total: number;
  registros: readonly RegistroDeHistoria[];
}

export class HistoriaClinica {
  private constructor(
    readonly registros: readonly RegistroDeHistoria[],
    readonly total: number,
    readonly curvaDePeso: readonly PuntoDePeso[],
  ) {}

  /**
   * Une las fuentes en una sola línea de tiempo y corta la página. Cada fuente debe traer al menos
   * sus primeros `pagina * tamanoPagina` registros (o todos si tiene menos): así el registro que
   * ocupa un lugar de la página nunca queda fuera de la unión.
   */
  static componer(
    fuentes: readonly FuenteOrdenada[],
    curvaDePeso: readonly PuntoDePeso[],
    paginacion: ParametrosPaginacion,
  ): HistoriaClinica {
    const todos = fuentes.flatMap((f) => [...f.registros]).sort(compararRegistros);
    const desde = calcularDesplazamiento(paginacion);
    const total = fuentes.reduce((suma, f) => suma + f.total, 0);
    const ordenada = [...curvaDePeso].sort(
      (a, b) => a.fecha.getTime() - b.fecha.getTime() || (a.atencionId < b.atencionId ? -1 : 1),
    );
    return new HistoriaClinica(
      todos.slice(desde, desde + paginacion.tamanoPagina),
      total,
      ordenada,
    );
  }

  pagina(paginacion: ParametrosPaginacion): Pagina<RegistroDeHistoria> {
    return crearPagina([...this.registros], this.total, paginacion);
  }
}
