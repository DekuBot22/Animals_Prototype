// Feature M1-009
// Feature M1-011
// Feature M1-012
// Feature M2-012
// Cliente de «Atención clínica»: abrir, leer, guardar el borrador, finalizar y descartar una
// atención en el backend de M1 (`/api/atenciones`). Abrir usa la sede activa (cabecera X-Sede-Id).
// Las fechas-hora llegan con el offset de la zona de la clínica; las cantidades y los precios, como
// texto decimal; el peso del examen, como texto (`"12.4"`), nunca como número.
import { peticion } from './http';

export const TIPOS_DE_ATENCION = [
  'CONSULTA',
  'CONTROL',
  'VACUNACION',
  'URGENCIA',
  'EVOLUCION',
] as const;
export type TipoDeAtencion = (typeof TIPOS_DE_ATENCION)[number];
export type EstadoDeAtencion = 'BORRADOR' | 'FINALIZADA';

export interface ExamenFisicoApi {
  pesoKg: string | null;
  temperaturaC: string | null;
  frecuenciaCardiaca: number | null;
  frecuenciaRespiratoria: number | null;
  mucosas: string | null;
  tllcSeg: string | null;
  condicionCorporal: number | null;
  hidratacionPct: number | null;
  estadoMental: string | null;
}

export interface LineaDeServicioApi {
  lineaId: string;
  servicioId: string;
  codigo: string;
  nombre: string;
  cantidad: number | string;
  /** Nulo en borrador; el precio congelado al finalizar. */
  precioBase: string | null;
  /** Feature M1-012: el servicio exige consentimiento firmado para finalizar la atención. */
  requiereConsentimiento: boolean;
}

export interface LineaDeInsumoApi {
  lineaId: string;
  nombre: string;
  cantidad: string;
  unidad: string;
  facturable: boolean;
}

export interface AtencionApi {
  atencionId: string;
  urlIngresoHospitalizacion: string;
  tipo: TipoDeAtencion;
  estado: EstadoDeAtencion;
  sedeId: string;
  citaId: string | null;
  hospitalizacionId: string | null;
  mascota: { mascotaId: string; nombre: string };
  veterinario: { usuarioId: string; nombre: string };
  iniciadaEn: string;
  finalizadaEn: string | null;
  motivo: string | null;
  anamnesis: string | null;
  diagnosticoPresuntivo: string | null;
  diagnosticoDefinitivo: string | null;
  planTratamiento: string | null;
  observaciones: string | null;
  examenFisico: ExamenFisicoApi | null;
  servicios: LineaDeServicioApi[];
  insumos: LineaDeInsumoApi[];
  /** Feature M1-011: la receta del borrador o la emitida; nula si no hay. */
  receta: RecetaApi | null;
  /** Feature M1-012: los consentimientos firmados (sin la imagen de la firma). */
  consentimientos: ConsentimientoApi[];
  version: number;
}

export interface BorradorDeListaApi {
  atencionId: string;
  tipo: TipoDeAtencion;
  mascota: { mascotaId: string; nombre: string };
  motivo: string | null;
  iniciadaEn: string;
  version: number;
}

export interface CuerpoDeApertura {
  mascotaId: string;
  tipo: TipoDeAtencion;
  citaId?: string;
  hospitalizacionId?: string;
  motivo?: string;
}

/** Lo que el veterinario escribe; lo ausente se borra (se guarda el borrador completo). */
export interface CuerpoDeBorrador {
  motivo?: string;
  anamnesis?: string;
  diagnosticoPresuntivo?: string;
  diagnosticoDefinitivo?: string;
  planTratamiento?: string;
  observaciones?: string;
  examenFisico?: Partial<{
    pesoKg: string;
    temperaturaC: string;
    frecuenciaCardiaca: number;
    frecuenciaRespiratoria: number;
    mucosas: string;
    tllcSeg: string;
    condicionCorporal: number;
    hidratacionPct: number;
    estadoMental: string;
  }>;
  version: number;
}

export const abrirAtencion = (cuerpo: CuerpoDeApertura, sedeId: string | null) =>
  peticion<{ atencionId: string; estado: 'BORRADOR'; iniciadaEn: string; version: number }>(
    '/api/atenciones',
    { method: 'POST', body: cuerpo, sedeId: sedeId ?? undefined },
  );

export const misBorradores = () =>
  peticion<{ items: BorradorDeListaApi[] }>('/api/atenciones', {
    consulta: { estado: 'BORRADOR' },
  });

export const atencionPorId = (atencionId: string) =>
  peticion<AtencionApi>(`/api/atenciones/${atencionId}`);

export const guardarBorrador = (atencionId: string, cuerpo: CuerpoDeBorrador) =>
  peticion<{ atencionId: string; estado: 'BORRADOR'; version: number }>(
    `/api/atenciones/${atencionId}`,
    { method: 'PUT', body: cuerpo },
  );

export const finalizarAtencion = (atencionId: string, version: number) =>
  peticion<{ estado: 'FINALIZADA'; finalizadaEn: string }>(
    `/api/atenciones/${atencionId}/finalizar`,
    { method: 'POST', body: { version } },
  );

export const descartarBorrador = (atencionId: string) =>
  peticion<void>(`/api/atenciones/${atencionId}`, { method: 'DELETE' });

// Feature M1-010
// Servicios e insumos de una atención en borrador (`/api/atenciones/{id}/servicios|insumos`). La
// cantidad de un insumo y las existencias viajan como texto decimal. Buscar productos exige la sede.
export interface ServicioDelCatalogoApi {
  servicioId: string;
  codigo: string;
  nombre: string;
  precioBase: string;
}

export interface LoteDeProductoApi {
  loteId: string;
  codigoLote: string;
  fechaVencimiento: string;
  cantidadDisponible: string;
}

export interface ProductoDeFarmaciaApi {
  productoId: string;
  nombre: string;
  presentacion: string;
  categoria: string;
  unidad: string;
  /** Si es `false`, el producto no tiene lotes que elegir: se agrega sin `loteId`. */
  manejaLote: boolean;
  existenciaSede: string;
  lotes: LoteDeProductoApi[];
}

export interface CuerpoDeInsumo {
  productoId: string;
  /** Obligatorio si el producto maneja lote; se omite si no lo maneja. */
  loteId?: string;
  cantidad: string;
  dosisCodigo?: string;
  proximaDosisFecha?: string;
}

export const catalogoDeServicios = () =>
  peticion<{ items: ServicioDelCatalogoApi[] }>('/api/servicios');

export const buscarProductosDeFarmacia = (q: string, sedeId: string) =>
  peticion<{ items: ProductoDeFarmaciaApi[] }>('/api/farmacia/productos', {
    consulta: { q },
    sedeId,
  });

export const agregarServicio = (
  atencionId: string,
  cuerpo: { servicioId: string; cantidad: number },
) =>
  peticion<{ lineaId: string }>(`/api/atenciones/${atencionId}/servicios`, {
    method: 'POST',
    body: cuerpo,
  });

export const quitarServicio = (atencionId: string, lineaId: string) =>
  peticion<void>(`/api/atenciones/${atencionId}/servicios/${lineaId}`, { method: 'DELETE' });

export const agregarInsumo = (atencionId: string, cuerpo: CuerpoDeInsumo, sedeId: string) =>
  peticion<{ lineaId: string; advertencias?: string[]; proximaDosisFecha?: string | null }>(
    `/api/atenciones/${atencionId}/insumos`,
    { method: 'POST', body: cuerpo, sedeId },
  );

export const quitarInsumo = (atencionId: string, lineaId: string) =>
  peticion<void>(`/api/atenciones/${atencionId}/insumos/${lineaId}`, { method: 'DELETE' });

// Feature M1-011
// Receta de una atención (`PUT|DELETE /api/atenciones/{id}/receta`, `GET /api/recetas/{id}`). La
// cantidad viaja como texto decimal. El consecutivo (`codigo`) y el vencimiento llegan al finalizar.
export interface ItemDeRecetaApi {
  itemId: string;
  productoId: string | null;
  descripcion: string;
  cantidad: string;
  unidad: string;
  indicaciones: string;
}

export interface RecetaApi {
  recetaId: string;
  estado: 'BORRADOR' | 'EMITIDA';
  codigo: string | null;
  venceEnDias: number;
  venceEn: string | null;
  emitidaEn: string | null;
  observaciones: string | null;
  items: ItemDeRecetaApi[];
  version: number;
}

export interface RecetaParaImprimirApi extends RecetaApi {
  atencionId: string;
  mascota: { mascotaId: string; nombre: string; numeroHistoria: string };
  tutor: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };
  veterinario: { usuarioId: string; nombre: string; tarjetaProfesional: string };
}

export interface CuerpoDeItemDeReceta {
  productoId?: string | null;
  descripcion: string;
  cantidad: string;
  unidad: string;
  indicaciones: string;
}

export interface CuerpoDeReceta {
  venceEnDias: number;
  observaciones?: string;
  items: CuerpoDeItemDeReceta[];
  /** Versión de la atención que se tiene en pantalla. */
  version: number;
}

export const reemplazarReceta = (atencionId: string, cuerpo: CuerpoDeReceta) =>
  peticion<{ recetaId: string; estado: 'BORRADOR'; version: number }>(
    `/api/atenciones/${atencionId}/receta`,
    { method: 'PUT', body: cuerpo },
  );

export const quitarReceta = (atencionId: string) =>
  peticion<void>(`/api/atenciones/${atencionId}/receta`, { method: 'DELETE' });

export const recetaParaImprimir = (recetaId: string) =>
  peticion<RecetaParaImprimirApi>(`/api/recetas/${recetaId}`);

// Feature M1-012
// Consentimiento informado de una atención (`POST /api/atenciones/{id}/consentimientos`,
// `GET /api/consentimientos/{id}`). La firma viaja como PNG en base64 (hasta 200 KB). Un consentimiento
// firmado no se cambia ni se borra: no hay llamadas para eso.
export const TIPOS_DE_CONSENTIMIENTO = ['CIRUGIA', 'ANESTESIA', 'EUTANASIA', 'OTRO'] as const;
export type TipoDeConsentimiento = (typeof TIPOS_DE_CONSENTIMIENTO)[number];
export type TipoDeFirmante = 'TUTOR' | 'AUTORIZADO';

export interface FirmanteApi {
  tipo: TipoDeFirmante;
  nombre: string;
  tipoDocumento: string;
  numeroDocumento: string;
  relacionConTutor: string | null;
}

export interface ConsentimientoApi {
  consentimientoId: string;
  tipo: TipoDeConsentimiento;
  servicioLineaId: string | null;
  firmante: FirmanteApi;
  firmadoEn: string;
}

export interface ConsentimientoParaImprimirApi extends ConsentimientoApi {
  atencionId: string;
  texto: string;
  firmaPng: string;
  mascota: { mascotaId: string; nombre: string; numeroHistoria: string };
  tutor: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };
  veterinario: { usuarioId: string; nombre: string };
}

export interface CuerpoDeConsentimiento {
  tipo: TipoDeConsentimiento;
  servicioLineaId?: string;
  texto: string;
  firmante: {
    tipo: TipoDeFirmante;
    nombre: string;
    tipoDocumento: string;
    numeroDocumento: string;
    relacionConTutor?: string;
  };
  firmaPng: string;
}

export const firmarConsentimiento = (atencionId: string, cuerpo: CuerpoDeConsentimiento) =>
  peticion<{ consentimientoId: string; firmadoEn: string }>(
    `/api/atenciones/${atencionId}/consentimientos`,
    { method: 'POST', body: cuerpo },
  );

export const consentimientoParaImprimir = (consentimientoId: string) =>
  peticion<ConsentimientoParaImprimirApi>(`/api/consentimientos/${consentimientoId}`);
