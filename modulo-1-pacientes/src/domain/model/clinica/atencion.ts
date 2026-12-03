// Feature M1-009
// Atención clínica (FR-001 a FR-007): el registro de un momento clínico, en BORRADOR o FINALIZADA.
// El borrador lo edita solo su autor, con control de versión; al finalizar queda inmutable (BR-001)
// y las correcciones son adendas (M1-014). Una evolución indica su hospitalización y los demás tipos
// no (FR-002). Inmutable: cada cambio devuelve una atención nueva; `version` es la leída y el acceso
// a datos la incrementa al guardar. `citaId` y `hospitalizacionId` son referencias a M2 que M1 no
// valida (caso límite): los recibe de la navegación y los informa en el aviso.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { AtencionNoEditableError } from '../../errors/atencion-no-editable.error';
import { NoEsAutorError } from '../../errors/no-es-autor.error';
import { TipoAtencionInvalidoError } from '../../errors/tipo-atencion-invalido.error';
import { PATRON_UUID } from '../shared/sobre-evento';
import { ExamenFisico } from './examen-fisico';

export const TIPOS_DE_ATENCION = [
  'CONSULTA',
  'CONTROL',
  'VACUNACION',
  'URGENCIA',
  'EVOLUCION',
] as const;
export type TipoDeAtencion = (typeof TIPOS_DE_ATENCION)[number];
export type EstadoDeAtencion = 'BORRADOR' | 'FINALIZADA';

export const LARGO_MAXIMO_TEXTO_CLINICO = 5000;

/** Lo que el veterinario escribe del borrador. Todo llega sin validar. */
export interface DatosEditablesDeAtencion {
  motivo?: unknown;
  anamnesis?: unknown;
  diagnosticoPresuntivo?: unknown;
  diagnosticoDefinitivo?: unknown;
  planTratamiento?: unknown;
  observaciones?: unknown;
  examenFisico?: unknown;
}

export interface NuevaAtencion {
  id: string;
  clinicaId: string;
  sedeId: string;
  mascotaId: string;
  tutorId: string;
  tipo: unknown;
  citaId?: unknown;
  hospitalizacionId?: unknown;
  motivo?: unknown;
  veterinarioId: string;
  veterinarioNombre: string;
}

export interface DatosAtencion {
  id: string;
  clinicaId: string;
  sedeId: string;
  mascotaId: string;
  /** El tutor al iniciar la atención. */
  tutorId: string;
  tipo: TipoDeAtencion;
  estado: EstadoDeAtencion;
  citaId: string | null;
  hospitalizacionId: string | null;
  veterinarioId: string;
  veterinarioNombre: string;
  iniciadaEn: Date;
  finalizadaEn: Date | null;
  motivo: string | null;
  anamnesis: string | null;
  diagnosticoPresuntivo: string | null;
  diagnosticoDefinitivo: string | null;
  planTratamiento: string | null;
  observaciones: string | null;
  examenFisico: ExamenFisico | null;
  version: number;
}

type TextosClinicos = Pick<
  DatosAtencion,
  | 'motivo'
  | 'anamnesis'
  | 'diagnosticoPresuntivo'
  | 'diagnosticoDefinitivo'
  | 'planTratamiento'
  | 'observaciones'
>;

/** Texto opcional: vacío o ausente = nulo; si no es texto o pasa de 5000, es un problema. */
function textoClinico(valor: unknown, campo: string, problemas: DetalleError[]): string | null {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') {
    problemas.push({ campo, problema: 'Debe ser texto' });
    return null;
  }
  const limpio = valor.trim();
  if (limpio === '') return null;
  if (limpio.length > LARGO_MAXIMO_TEXTO_CLINICO) {
    problemas.push({ campo, problema: `Máximo ${LARGO_MAXIMO_TEXTO_CLINICO} caracteres` });
  }
  return limpio;
}

function referencia(valor: unknown, campo: string, problemas: DetalleError[]): string | null {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string' || !PATRON_UUID.test(valor)) {
    problemas.push({ campo, problema: 'Debe ser un identificador válido' });
    return null;
  }
  return valor;
}

function textosDe(entrada: DatosEditablesDeAtencion, problemas: DetalleError[]): TextosClinicos {
  return {
    motivo: textoClinico(entrada.motivo, 'motivo', problemas),
    anamnesis: textoClinico(entrada.anamnesis, 'anamnesis', problemas),
    diagnosticoPresuntivo: textoClinico(
      entrada.diagnosticoPresuntivo,
      'diagnosticoPresuntivo',
      problemas,
    ),
    diagnosticoDefinitivo: textoClinico(
      entrada.diagnosticoDefinitivo,
      'diagnosticoDefinitivo',
      problemas,
    ),
    planTratamiento: textoClinico(entrada.planTratamiento, 'planTratamiento', problemas),
    observaciones: textoClinico(entrada.observaciones, 'observaciones', problemas),
  };
}

export class Atencion {
  readonly id: string;
  readonly clinicaId: string;
  readonly sedeId: string;
  readonly mascotaId: string;
  readonly tutorId: string;
  readonly tipo: TipoDeAtencion;
  readonly estado: EstadoDeAtencion;
  readonly citaId: string | null;
  readonly hospitalizacionId: string | null;
  readonly veterinarioId: string;
  readonly veterinarioNombre: string;
  readonly iniciadaEn: Date;
  readonly finalizadaEn: Date | null;
  readonly motivo: string | null;
  readonly anamnesis: string | null;
  readonly diagnosticoPresuntivo: string | null;
  readonly diagnosticoDefinitivo: string | null;
  readonly planTratamiento: string | null;
  readonly observaciones: string | null;
  readonly examenFisico: ExamenFisico | null;
  readonly version: number;

  constructor(datos: DatosAtencion) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.sedeId = datos.sedeId;
    this.mascotaId = datos.mascotaId;
    this.tutorId = datos.tutorId;
    this.tipo = datos.tipo;
    this.estado = datos.estado;
    this.citaId = datos.citaId;
    this.hospitalizacionId = datos.hospitalizacionId;
    this.veterinarioId = datos.veterinarioId;
    this.veterinarioNombre = datos.veterinarioNombre;
    this.iniciadaEn = datos.iniciadaEn;
    this.finalizadaEn = datos.finalizadaEn;
    this.motivo = datos.motivo;
    this.anamnesis = datos.anamnesis;
    this.diagnosticoPresuntivo = datos.diagnosticoPresuntivo;
    this.diagnosticoDefinitivo = datos.diagnosticoDefinitivo;
    this.planTratamiento = datos.planTratamiento;
    this.observaciones = datos.observaciones;
    this.examenFisico = datos.examenFisico;
    this.version = datos.version;
  }

  /**
   * Valida lo que escribe quien abre la atención, sin crear nada: `DATOS_INVALIDOS` si el tipo no
   * es uno de los cinco o una referencia no es un identificador; `TIPO_ATENCION_INVALIDO` si una
   * evolución no indica su hospitalización o otro tipo la indica (FR-002).
   */
  static validarInicio(
    entrada: Pick<NuevaAtencion, 'tipo' | 'citaId' | 'hospitalizacionId' | 'motivo'>,
  ): Pick<DatosAtencion, 'tipo' | 'citaId' | 'hospitalizacionId' | 'motivo'> {
    const problemas: DetalleError[] = [];
    let tipo: TipoDeAtencion = 'CONSULTA';
    if (
      typeof entrada.tipo !== 'string' ||
      !(TIPOS_DE_ATENCION as readonly string[]).includes(entrada.tipo)
    ) {
      problemas.push({ campo: 'tipo', problema: `Use una de: ${TIPOS_DE_ATENCION.join(', ')}` });
    } else {
      tipo = entrada.tipo as TipoDeAtencion;
    }
    const citaId = referencia(entrada.citaId, 'citaId', problemas);
    const hospitalizacionId = referencia(entrada.hospitalizacionId, 'hospitalizacionId', problemas);
    const motivo = textoClinico(entrada.motivo, 'motivo', problemas);
    if (problemas.length > 0) throw new DatosInvalidosError(problemas);
    if ((tipo === 'EVOLUCION') !== (hospitalizacionId !== null)) {
      throw new TipoAtencionInvalidoError();
    }
    return { tipo, citaId, hospitalizacionId, motivo };
  }

  /**
   * Abre una atención en BORRADOR (escenario «Desde la sala de espera»): con la sede activa, el
   * veterinario que la abre y, si viene de una cita, la cita.
   */
  static iniciar(nueva: NuevaAtencion, ahora: Date): Atencion {
    const validados = Atencion.validarInicio(nueva);
    return new Atencion({
      id: nueva.id,
      clinicaId: nueva.clinicaId,
      sedeId: nueva.sedeId,
      mascotaId: nueva.mascotaId,
      tutorId: nueva.tutorId,
      ...validados,
      estado: 'BORRADOR',
      veterinarioId: nueva.veterinarioId,
      veterinarioNombre: nueva.veterinarioNombre,
      iniciadaEn: ahora,
      finalizadaEn: null,
      anamnesis: null,
      diagnosticoPresuntivo: null,
      diagnosticoDefinitivo: null,
      planTratamiento: null,
      observaciones: null,
      examenFisico: null,
      version: 1,
    });
  }

  get finalizada(): boolean {
    return this.estado === 'FINALIZADA';
  }

  /** BR-001: una finalizada no se edita, no se finaliza otra vez y no se descarta. */
  exigirBorrador(): void {
    if (this.estado !== 'BORRADOR') throw new AtencionNoEditableError();
  }

  /** Solo el veterinario que inició la atención la edita, la finaliza o la descarta. */
  exigirAutor(usuarioId: string): void {
    if (this.veterinarioId !== usuarioId) throw new NoEsAutorError();
  }

  /**
   * FR-003: guarda el borrador (reemplaza motivo, anamnesis, diagnósticos, plan, observaciones y
   * examen físico; lo ausente se borra). Valida todo junto antes de cambiar nada.
   */
  conBorrador(cambios: DatosEditablesDeAtencion): Atencion {
    this.exigirBorrador();
    const problemas: DetalleError[] = [];
    const textos = textosDe(cambios, problemas);
    let examenFisico: ExamenFisico | null = null;
    try {
      examenFisico = ExamenFisico.desde(cambios.examenFisico);
    } catch (error) {
      if (error instanceof DatosInvalidosError) problemas.push(...(error.detalles ?? []));
      else throw error;
    }
    if (problemas.length > 0) throw new DatosInvalidosError(problemas);
    return new Atencion({ ...this.datos(), ...textos, examenFisico });
  }

  /** FR-005: pasa a FINALIZADA con su hora de finalización. */
  finalizar(ahora: Date): Atencion {
    this.exigirBorrador();
    return new Atencion({ ...this.datos(), estado: 'FINALIZADA', finalizadaEn: ahora });
  }

  private datos(): DatosAtencion {
    return { ...this };
  }
}
