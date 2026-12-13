// Feature M2-012
// Feature M2-013
// Feature M2-014
// Feature M2-015
import type { MascotaEncontrada } from './citas';
import { peticion } from './http';
import type { AreaJaula, DatosJaula, TamanoJaula } from './jaulas';

export interface FichaDeIngreso {
  mascota: Omit<MascotaEncontrada, 'tutor'> & {
    tamano: TamanoJaula | 'NO_APLICA';
    alertas: { tipo: 'ALERGIA' | 'CONDICION_CRONICA' | 'COMPORTAMIENTO'; texto: string }[];
  };
  tutor: { nombre: string; tipoDocumento: string; numeroDocumento: string };
}

export type JaulaDisponible = DatosJaula & { jaulaId: string };

export function obtenerFichaDeIngreso(mascotaId: string) {
  return peticion<FichaDeIngreso>(`/api/pacientes/mascotas/${encodeURIComponent(mascotaId)}`);
}

export function listarJaulasDisponibles(sedeId: string, area?: AreaJaula) {
  return peticion<{ items: JaulaDisponible[] }>('/api/jaulas', {
    sedeId,
    consulta: { soloDisponibles: true, area },
  });
}

export function registrarIngreso(
  sedeId: string,
  body: {
    mascotaId: string;
    jaulaId: string;
    motivo: string;
    diagnosticoIngreso?: string;
    infeccioso: boolean;
    atencionId?: string;
  },
) {
  return peticion<{
    hospitalizacionId: string;
    tramoId: string;
    ingresoEn: string;
    version: number;
  }>('/api/hospitalizaciones', { method: 'POST', sedeId, body });
}

export function registrarTraslado(
  sedeId: string,
  hospitalizacionId: string,
  body: { jaulaId: string; motivo: string; infeccioso: boolean; version: number },
) {
  return peticion<{ tramoId: string; desde: string; version: number }>(
    '/api/hospitalizaciones/' + encodeURIComponent(hospitalizacionId) + '/traslados',
    { method: 'POST', sedeId, body },
  );
}

export interface MascotaHospitalizada {
  mascotaId: string;
  nombre: string;
  especieNombre: string;
}

type EstadoHospitalizacion = 'ACTIVA' | 'CERRADA';
type Alerta = FichaDeIngreso['mascota']['alertas'][number];

interface Ocupante {
  hospitalizacionId: string;
  mascota: MascotaHospitalizada;
  alertas: Alerta[];
  tutorNombre: string;
  ingresoEn: string;
  noches: number;
  infeccioso: boolean;
  veterinario: { veterinarioId: string; nombre: string };
  requiereAlta: boolean;
  motivoRequiereAlta: string | null;
}

export interface JaulaDelTablero {
  jaulaId: string;
  codigo: string;
  estado: 'ACTIVA' | 'FUERA_DE_SERVICIO';
  ocupante: (Ocupante & { urlEvolucion: string }) | null;
}

export interface TableroHospitalizacion {
  areas: { area: AreaJaula; jaulas: JaulaDelTablero[] }[];
}

export interface DetalleHospitalizacion extends Ocupante {
  sedeId: string;
  estado: EstadoHospitalizacion;
  motivo: string;
  diagnosticoIngreso: string | null;
  atencionOrigenId: string | null;
  tutor: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };
  altaEn: string | null;
  motivoAlta: string | null;
  indicacionesAlta: string | null;
  version: number;
  tramos: {
    tramoId: string;
    jaulaId: string;
    jaulaCodigo: string;
    area: AreaJaula;
    categoriaImpuesto: DatosJaula['categoriaImpuesto'];
    tarifaNoche: string;
    desde: string;
    hasta: string | null;
    motivoTraslado: string | null;
  }[];
}

export interface ConsultaHistorial {
  pagina: number;
  estado?: EstadoHospitalizacion;
  desde?: string;
  hasta?: string;
}

export interface PaginaHistorial {
  items: (Pick<
    DetalleHospitalizacion,
    | 'hospitalizacionId'
    | 'sedeId'
    | 'estado'
    | 'mascota'
    | 'ingresoEn'
    | 'altaEn'
    | 'motivoAlta'
    | 'noches'
  > & {
    jaula: { jaulaId: string; codigo: string; area: AreaJaula } | null;
  })[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

export function consultarTablero(sedeId: string) {
  return peticion<TableroHospitalizacion>('/api/hospitalizacion/tablero', { sedeId });
}

export function consultarDetalleHospitalizacion(hospitalizacionId: string) {
  return peticion<DetalleHospitalizacion>(
    '/api/hospitalizaciones/' + encodeURIComponent(hospitalizacionId),
  );
}

export type MotivoAlta = 'MEJORIA' | 'REMISION' | 'VOLUNTARIA' | 'FALLECIMIENTO';

export interface NocheCobrada {
  fecha: string;
  jaulaCodigo: string;
  area: AreaJaula;
  tarifaNoche: string;
}

export interface LiquidacionPrevia {
  noches: NocheCobrada[];
  totalBase: string;
}

export interface AltaRegistrada {
  altaEn: string;
  noches: NocheCobrada[];
}

export function consultarLiquidacionPrevia(id: string) {
  return peticion<LiquidacionPrevia>(
    '/api/hospitalizaciones/' + encodeURIComponent(id) + '/liquidacion-previa',
  );
}

export function registrarAlta(
  sedeId: string,
  id: string,
  body: { motivoAlta: MotivoAlta; indicaciones?: string; version: number },
) {
  return peticion<AltaRegistrada>('/api/hospitalizaciones/' + encodeURIComponent(id) + '/alta', {
    method: 'POST',
    sedeId,
    body,
  });
}

export function consultarHistorialHospitalizaciones(consulta: ConsultaHistorial, sedeId?: string) {
  return peticion<PaginaHistorial>('/api/hospitalizaciones', { consulta: { ...consulta }, sedeId });
}
