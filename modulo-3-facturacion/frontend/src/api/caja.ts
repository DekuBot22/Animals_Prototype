// Feature M3-011
import { ErrorApi, peticion } from './http';

export const medios = {
  EFECTIVO: 'Efectivo',
  TARJETA_DEBITO: 'Tarjeta débito',
  TARJETA_CREDITO: 'Tarjeta crédito',
  TRANSFERENCIA: 'Transferencia',
} as const;
type Medio = keyof typeof medios;
export type TotalesPorMedio = Record<Medio, { pagos: string; devoluciones: string; neto: string }>;
export interface Arqueo {
  efectivoEsperado: string;
  efectivoContado: string;
  diferencia: string;
  totalesPorMedio: TotalesPorMedio;
}
interface Apertura {
  sesionCajaId: string;
  abiertaEn: string;
}
interface Sesion extends Apertura {
  sedeId: string;
  cajeroNombre: string;
  baseInicial: string;
  version: number;
}
export interface MiCaja extends Sesion {
  estado: 'ABIERTA';
  deDiasAnteriores: boolean;
  efectivoEsperado: string;
  totalesPorMedio: TotalesPorMedio;
  pagos: { pagoId: string; tipo: 'PAGO' | 'DEVOLUCION'; medio: Medio; valor: string }[];
}
export interface SesionListado extends Sesion {
  cajeroId: string;
  cerradaEn: string | null;
  estado: 'ABIERTA' | 'CERRADA';
  efectivoEsperado: string | null;
  efectivoContado: string | null;
  diferencia: string | null;
  totalesPorMedio: TotalesPorMedio | null;
  observaciones: string | null;
}
const ruta = '/api/cajas/sesiones';
export function abrirCaja(sedeId: string, baseInicial: string) {
  return peticion<Apertura>(ruta, { method: 'POST', sedeId, body: { baseInicial } });
}
export async function consultarCaja() {
  try {
    return { sesion: await peticion<MiCaja>(ruta + '/actual') };
  } catch (e) {
    if (e instanceof ErrorApi && e.codigoError === 'CAJA_NO_ABIERTA') return { sesion: null };
    throw e;
  }
}
export function cerrarCaja(sesion: MiCaja, efectivoContado: string, observaciones: string) {
  return peticion<Arqueo>(ruta + '/' + sesion.sesionCajaId + '/cierre', {
    method: 'POST',
    body: {
      version: sesion.version,
      efectivoContado,
      observaciones: observaciones.trim() || undefined,
    },
  });
}
export interface FiltrosCaja {
  desde: string;
  hasta: string;
  cajeroId: string;
  sedeId: string;
}
export function consultarArqueos(filtros: FiltrosCaja, pagina: number) {
  return peticion<{ items: SesionListado[]; pagina: number; tamanoPagina: number; total: number }>(
    ruta,
    { consulta: { ...filtros, cajeroId: filtros.cajeroId.trim(), pagina } },
  );
}
