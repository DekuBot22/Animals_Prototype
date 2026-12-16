// Feature M3-010
import type { TipoRecargo } from '../configuracion/regla-recargo';
import type { CategoriaImpuesto } from '../configuracion/tarifa-impuesto';
import type { LineaFactura } from './factura';

export type EstadoCargo = 'PENDIENTE' | 'FACTURADO' | 'DESCARTADO';

/** Un cargo tal como lo ve la facturación: copia del precio, el recargo y los datos del tutor. */
export interface CargoDeCuenta {
  cargoId: string;
  sedeId: string;
  origen: string;
  origenId: string;
  tipo: string;
  hospitalizacionId: string | null;
  tutorId: string | null;
  tutorNombre: string | null;
  tutorTipoDocumento: string | null;
  tutorNumeroDocumento: string | null;
  mascotaId: string | null;
  mascotaNombre: string | null;
  descripcion: string;
  cantidad: string;
  precioUnitario: string;
  categoriaImpuesto: CategoriaImpuesto;
  recargoTipo: TipoRecargo | null;
  recargoPorcentaje: string | null;
  recargoValor: string | null;
  estado: EstadoCargo;
  fechaServicio: Date;
}

export interface TutorDeCuenta {
  tutorId: string;
  nombre: string | null;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
}

export interface CargoEstimado {
  cargo: CargoDeCuenta;
  baseEstimada: string;
  impuestoEstimado: string;
  totalEstimado: string;
  porcentajeImpuesto: string;
}

export const ORIGEN_HOSPITALIZACION = 'HOSPITALIZACION';

export interface GrupoCuenta {
  mascota: { mascotaId: string | null; nombre: string | null };
  /** `ATENCION` o `DISPENSACION`; `HOSPITALIZACION` si el grupo es una hospitalización. */
  origen: string;
  /** Nulo en el grupo de una hospitalización. */
  origenId: string | null;
  hospitalizacionId: string | null;
  /** Una hospitalización se factura cuando llega el alta; lo demás no espera nada. */
  liquidada: boolean;
  cargos: CargoEstimado[];
}

function claveDeGrupo(cargo: CargoDeCuenta): string {
  const destino = cargo.hospitalizacionId
    ? `H:${cargo.hospitalizacionId}`
    : `O:${cargo.origen}:${cargo.origenId}`;
  return `${cargo.mascotaId ?? ''}|${destino}`;
}

const comparar = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * FR-001: agrupa por mascota y, dentro de ella, por hospitalización si el cargo la tiene o por la
 * atención o dispensación de origen. `lineas[i]` es el cálculo de `cargos[i]`.
 */
export function agruparCargos(
  cargos: readonly CargoDeCuenta[],
  lineas: readonly LineaFactura[],
  hospitalizacionesLiquidadas: ReadonlySet<string>,
): GrupoCuenta[] {
  const grupos = new Map<string, GrupoCuenta>();
  const ordenados = cargos
    .map((cargo, indice) => ({ cargo, linea: lineas[indice] }))
    .sort(
      (a, b) =>
        a.cargo.fechaServicio.getTime() - b.cargo.fechaServicio.getTime() ||
        comparar(a.cargo.cargoId, b.cargo.cargoId),
    );
  for (const { cargo, linea } of ordenados) {
    const clave = claveDeGrupo(cargo);
    let grupo = grupos.get(clave);
    if (!grupo) {
      const hospitalizacionId = cargo.hospitalizacionId;
      grupo = {
        mascota: { mascotaId: cargo.mascotaId, nombre: cargo.mascotaNombre },
        origen: hospitalizacionId ? ORIGEN_HOSPITALIZACION : cargo.origen,
        origenId: hospitalizacionId ? null : cargo.origenId,
        hospitalizacionId,
        liquidada: hospitalizacionId ? hospitalizacionesLiquidadas.has(hospitalizacionId) : true,
        cargos: [],
      };
      grupos.set(clave, grupo);
    }
    grupo.cargos.push({
      cargo,
      baseEstimada: linea.baseGravable,
      impuestoEstimado: linea.valorImpuesto,
      totalEstimado: linea.totalLinea,
      porcentajeImpuesto: linea.porcentajeImpuesto,
    });
  }
  // Los grupos salen por mascota y, dentro de ella, en el orden en que empezaron (Map conserva
  // la inserción, que ya sigue la fecha del servicio).
  return [...grupos.values()].sort(
    (a, b) =>
      comparar(a.mascota.nombre ?? '', b.mascota.nombre ?? '') ||
      comparar(a.mascota.mascotaId ?? '', b.mascota.mascotaId ?? ''),
  );
}
