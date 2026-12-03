// Feature M1-011
// Receta (entidad «Receta»): los medicamentos para la casa de una atención. Solo existe ligada a una
// atención (BR-001) y una atención tiene como máximo una. Nace como BORRADOR dentro del borrador de
// la atención y, al finalizarla, recibe su consecutivo (`RX-000045`), pasa a EMITIDA y ya no cambia
// (FR-003, FR-004). `venceEnDias` se elige entre 1 y 90 (por defecto 30, FR-002); el día de
// vencimiento (`venceEn`) se calcula al emitir con el día de la clínica, nunca con el del servidor.
// El contrato del aviso manda sobre sus campos (`docs/contratos-integracion.md`).
import { AtencionNoEditableError } from '../../errors/atencion-no-editable.error';
import { DatosInvalidosError } from '../../errors/error-dominio';
import { RecetaSinItemsError } from '../../errors/receta-sin-items.error';
import { VencimientoRecetaInvalidoError } from '../../errors/vencimiento-receta-invalido.error';
import type { Mascota } from '../registro/mascota';
import type { Tutor } from '../registro/tutor';
import { fechaConOffset, fechaLocal } from '../shared/fechas';
import type { ItemReceta, ItemRecetaPedido, ItemRecetaValido } from './item-receta';
import { validarItemsDeReceta } from './item-receta';

export const TIPO_EVENTO_RECETA_EMITIDA = 'RECETA_EMITIDA';
/** Tipo del contador de la receta (`contador_consecutivo.tipo`). */
export const TIPO_CONSECUTIVO_RECETA = 'RECETA';
/** Prefijo del consecutivo: `RX-000045`. */
export const PREFIJO_RECETA = 'RX';
export const VENCIMIENTO_POR_DEFECTO_DIAS = 30;
export const VENCIMIENTO_MINIMO_DIAS = 1;
export const VENCIMIENTO_MAXIMO_DIAS = 90;
export const LARGO_MAXIMO_OBSERVACIONES_RECETA = 2000;

export type EstadoDeReceta = 'BORRADOR' | 'EMITIDA';

/** FR-002: entero de 1 a 90; si no viene, 30. Un valor ajeno (texto, decimal, fuera de rango) se rechaza. */
export function validarVencimientoEnDias(valor: unknown): number {
  if (valor === undefined || valor === null) return VENCIMIENTO_POR_DEFECTO_DIAS;
  if (
    typeof valor !== 'number' ||
    !Number.isInteger(valor) ||
    valor < VENCIMIENTO_MINIMO_DIAS ||
    valor > VENCIMIENTO_MAXIMO_DIAS
  ) {
    throw new VencimientoRecetaInvalidoError();
  }
  return valor;
}

/** `YYYY-MM-DD` más `dias` días de calendario (sin horas: no depende de ninguna zona). */
export function sumarDias(ymd: string, dias: number): string {
  const [anio, mes, dia] = ymd.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia + dias)).toISOString().slice(0, 10);
}

export interface DatosReceta {
  id: string;
  clinicaId: string;
  sedeId: string;
  atencionId: string;
  /** Nulo en borrador. */
  codigo: string | null;
  mascotaId: string;
  tutorId: string;
  veterinarioId: string;
  veterinarioNombre: string;
  /** La del token del veterinario (M0). */
  tarjetaProfesional: string;
  estado: EstadoDeReceta;
  emitidaEn: Date | null;
  /** Los días que se pidió que valga (1 a 90). */
  venceEnDias: number;
  /** `YYYY-MM-DD`; nulo en borrador (se calcula al emitir). */
  venceEn: string | null;
  observaciones: string | null;
  version: number;
  items?: readonly ItemReceta[];
}

/** Lo editable de una receta en borrador, tal como llega en el cuerpo de la petición. */
export interface DatosEditablesDeReceta {
  venceEnDias?: unknown;
  observaciones?: unknown;
  items?: unknown;
}

export interface RecetaEditada {
  venceEnDias: number;
  observaciones: string | null;
  items: ItemRecetaValido[];
}

/**
 * FR-001 y FR-002: la receta que se arma lleva al menos un ítem, un vencimiento válido y, si hay,
 * observaciones de hasta 2000 caracteres. Un cuerpo sin `items` o con otra cosa que una lista es un
 * dato inválido; una lista vacía es `RECETA_SIN_ITEMS`.
 */
export function validarRecetaEditada(cambios: DatosEditablesDeReceta): RecetaEditada {
  if (!Array.isArray(cambios.items)) {
    throw new DatosInvalidosError([
      { campo: 'items', problema: 'Debe ser una lista de medicamentos' },
    ]);
  }
  if (cambios.items.length === 0) throw new RecetaSinItemsError();
  const venceEnDias = validarVencimientoEnDias(cambios.venceEnDias);
  const observaciones = cambios.observaciones;
  if (observaciones !== undefined && observaciones !== null) {
    if (typeof observaciones !== 'string') {
      throw new DatosInvalidosError([{ campo: 'observaciones', problema: 'Debe ser un texto' }]);
    }
    if (observaciones.trim().length > LARGO_MAXIMO_OBSERVACIONES_RECETA) {
      throw new DatosInvalidosError([
        {
          campo: 'observaciones',
          problema: `Debe tener máximo ${LARGO_MAXIMO_OBSERVACIONES_RECETA} caracteres`,
        },
      ]);
    }
  }
  return {
    venceEnDias,
    observaciones:
      typeof observaciones === 'string' && observaciones.trim() !== ''
        ? observaciones.trim()
        : null,
    items: validarItemsDeReceta(cambios.items as ItemRecetaPedido[]),
  };
}

export class Receta {
  readonly id: string;
  readonly clinicaId: string;
  readonly sedeId: string;
  readonly atencionId: string;
  readonly codigo: string | null;
  readonly mascotaId: string;
  readonly tutorId: string;
  readonly veterinarioId: string;
  readonly veterinarioNombre: string;
  readonly tarjetaProfesional: string;
  readonly estado: EstadoDeReceta;
  readonly emitidaEn: Date | null;
  readonly venceEnDias: number;
  readonly venceEn: string | null;
  readonly observaciones: string | null;
  readonly version: number;
  readonly items: readonly ItemReceta[];

  constructor(datos: DatosReceta) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.sedeId = datos.sedeId;
    this.atencionId = datos.atencionId;
    this.codigo = datos.codigo;
    this.mascotaId = datos.mascotaId;
    this.tutorId = datos.tutorId;
    this.veterinarioId = datos.veterinarioId;
    this.veterinarioNombre = datos.veterinarioNombre;
    this.tarjetaProfesional = datos.tarjetaProfesional;
    this.estado = datos.estado;
    this.emitidaEn = datos.emitidaEn;
    this.venceEnDias = datos.venceEnDias;
    this.venceEn = datos.venceEn;
    this.observaciones = datos.observaciones;
    this.version = datos.version;
    this.items = datos.items ?? [];
  }

  get emitida(): boolean {
    return this.estado === 'EMITIDA';
  }

  /** FR-004: una receta emitida no se modifica ni se quita (las correcciones son adendas). */
  exigirBorrador(): void {
    if (this.estado !== 'BORRADOR') throw new AtencionNoEditableError();
  }

  conItems(items: readonly ItemReceta[]): Receta {
    return new Receta({ ...this, items });
  }

  /** Reemplaza vencimiento, observaciones y la tarjeta del autor; los ítems los cambia su acceso a datos. */
  conBorrador(edicion: RecetaEditada, tarjetaProfesional: string): Receta {
    this.exigirBorrador();
    return new Receta({
      ...this,
      venceEnDias: edicion.venceEnDias,
      observaciones: edicion.observaciones,
      tarjetaProfesional,
    });
  }

  /**
   * FR-003: la receta pasa a EMITIDA con su consecutivo en el instante de la finalización. Vence
   * `venceEnDias` días después del día local de la clínica en que se emitió.
   */
  emitir(codigo: string, ahora: Date, zonaHoraria: string, tarjetaProfesional: string): Receta {
    this.exigirBorrador();
    if (this.items.length === 0) throw new RecetaSinItemsError();
    return new Receta({
      ...this,
      codigo,
      estado: 'EMITIDA',
      emitidaEn: ahora,
      venceEn: sumarDias(fechaLocal(ahora, zonaHoraria), this.venceEnDias),
      tarjetaProfesional,
    });
  }
}

export interface RecetaEmitidaDatos {
  recetaId: string;
  codigo: string;
  atencionId: string;
  sedeId: string;
  emitidaEn: string;
  venceEn: string;
  mascota: { mascotaId: string; nombre: string; especieCodigo: string };
  tutor: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };
  veterinario: { usuarioId: string; nombre: string; tarjetaProfesional: string };
  items: Array<{
    itemId: string;
    productoId: string | null;
    descripcion: string;
    cantidad: string;
    unidad: string;
    indicaciones: string;
  }>;
}

/**
 * Los datos del aviso `RECETA_EMITIDA` (contrato de la raíz). `items[].productoId` es el único
 * opcional y viaja `null` en un medicamento externo. La receta debe venir ya EMITIDA, con sus ítems.
 */
export function datosDeRecetaEmitida(
  receta: Receta,
  mascota: Pick<Mascota, 'id' | 'nombre'>,
  especieCodigo: string,
  tutor: Pick<Tutor, 'id' | 'nombre' | 'documento'>,
  zonaHoraria: string,
): RecetaEmitidaDatos {
  if (
    !receta.emitida ||
    receta.codigo === null ||
    receta.emitidaEn === null ||
    receta.venceEn === null
  ) {
    throw new Error('No se puede publicar RECETA_EMITIDA de una receta sin emitir');
  }
  if (receta.items.length === 0) throw new RecetaSinItemsError();
  return {
    recetaId: receta.id,
    codigo: receta.codigo,
    atencionId: receta.atencionId,
    sedeId: receta.sedeId,
    emitidaEn: fechaConOffset(receta.emitidaEn, zonaHoraria),
    venceEn: receta.venceEn,
    mascota: { mascotaId: mascota.id, nombre: mascota.nombre, especieCodigo },
    tutor: {
      tutorId: tutor.id,
      nombre: tutor.nombre,
      tipoDocumento: tutor.documento.tipo,
      numeroDocumento: tutor.documento.numero,
    },
    veterinario: {
      usuarioId: receta.veterinarioId,
      nombre: receta.veterinarioNombre,
      tarjetaProfesional: receta.tarjetaProfesional,
    },
    items: receta.items.map((item) => ({
      itemId: item.id,
      productoId: item.productoId,
      descripcion: item.descripcion,
      cantidad: item.cantidadParaEvento,
      unidad: item.unidad,
      indicaciones: item.indicaciones,
    })),
  };
}
