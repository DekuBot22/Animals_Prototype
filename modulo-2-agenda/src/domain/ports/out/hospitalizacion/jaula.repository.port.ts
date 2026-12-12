// Feature M2-002
// Feature M2-012
import type { AreaJaula, DatosJaula, Jaula } from '../../../model/hospitalizacion/jaula';
import type { ContextoTransaccion } from '../transaccion.port';

export interface FiltroJaulas {
  sedeId: string;
  incluirArchivadas?: boolean;
  area?: AreaJaula;
}

export interface JaulaRepositoryPort {
  sedeActiva(clinicaId: string, sedeId: string): Promise<boolean>;
  listar(clinicaId: string, filtro: FiltroJaulas): Promise<Jaula[]>;
  buscar(clinicaId: string, jaulaId: string, tx?: ContextoTransaccion): Promise<Jaula | null>;
  bloquear(clinicaId: string, jaulaId: string, tx: ContextoTransaccion): Promise<Jaula | null>;
  crear(clinicaId: string, sedeId: string, datos: DatosJaula, usuarioId: string): Promise<Jaula>;
  guardar(
    jaula: Jaula,
    versionEsperada: number,
    usuarioId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean>;
}

export const JAULA_REPOSITORY = Symbol('JAULA_REPOSITORY');
