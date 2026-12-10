// Feature M2-002
import { peticion } from './http';

export type AreaJaula = 'GENERAL' | 'AISLAMIENTO' | 'UCI';
export type TamanoJaula = 'PEQUENO' | 'MEDIANO' | 'GRANDE' | 'GIGANTE';
export type CategoriaImpuesto = 'GENERAL' | 'REDUCIDA' | 'EXENTO' | 'EXCLUIDO';
export type EstadoJaula = 'ACTIVA' | 'FUERA_DE_SERVICIO' | 'ARCHIVADA';

export interface DatosJaula {
  codigo: string;
  area: AreaJaula;
  tamanoMaximo: TamanoJaula;
  tarifaNoche: string;
  categoriaImpuesto: CategoriaImpuesto;
}

export interface JaulaAdministrativa extends DatosJaula {
  jaulaId: string;
  estado: EstadoJaula;
  version: number;
  ocupada: boolean;
}

export interface EntradaTarifa {
  historialId: string;
  tarifaAnterior: string;
  tarifaNueva: string;
  categoriaAnterior: CategoriaImpuesto;
  categoriaNueva: CategoriaImpuesto;
  cambiadoPor: string;
  cambiadoEn: string;
}

const RUTA_JAULAS_ADMIN = '/admin/jaulas';

function rutaJaula(jaulaId: string) {
  return `${RUTA_JAULAS_ADMIN}/${encodeURIComponent(jaulaId)}`;
}

export function listarJaulas(sedeId: string, incluirArchivadas: boolean) {
  return peticion<{ items: JaulaAdministrativa[] }>(RUTA_JAULAS_ADMIN, {
    consulta: { sedeId, incluirArchivadas },
  });
}

export function crearJaula(sedeId: string, datos: DatosJaula) {
  return peticion<{ jaulaId: string; version: number }>(RUTA_JAULAS_ADMIN, {
    method: 'POST',
    body: { ...datos, sedeId },
  });
}

export function editarJaula(jaulaId: string, datos: DatosJaula, version: number) {
  return peticion<{ version: number }>(rutaJaula(jaulaId), {
    method: 'PUT',
    body: { ...datos, version },
  });
}

export function cambiarEstadoJaula(jaulaId: string, estado: EstadoJaula, version: number) {
  return peticion<{ version: number }>(`${rutaJaula(jaulaId)}/estado`, {
    method: 'PATCH',
    body: { estado, version },
  });
}

export function listarHistorialTarifas(jaulaId: string) {
  return peticion<{ items: EntradaTarifa[] }>(`${rutaJaula(jaulaId)}/historial-tarifas`);
}
