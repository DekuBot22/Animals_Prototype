// Feature M3-001
import type {
  AltaNumeracion,
  Numeracion,
  TipoDocumento,
} from '../../../model/configuracion/numeracion';
import type { ContextoTransaccion } from '../transaccion.port';
import type { CambioFiscal } from './configuracion-fiscal.repository.port';

export interface ResolucionNumeracionRepositoryPort {
  listar(clinicaId: string): Promise<Numeracion[]>;
  activa(
    clinicaId: string,
    tipoDocumento: TipoDocumento,
    tx: ContextoTransaccion,
  ): Promise<Numeracion | null>;
  bloquearAltas(clinicaId: string, tx: ContextoTransaccion): Promise<void>;
  existeRangoSolapado(
    clinicaId: string,
    datos: Pick<AltaNumeracion, 'prefijo' | 'rangoDesde' | 'rangoHasta'>,
    tx: ContextoTransaccion,
  ): Promise<boolean>;
  desactivar(
    cambio: CambioFiscal,
    tipoDocumento: TipoDocumento,
    tx: ContextoTransaccion,
  ): Promise<void>;
  crear(cambio: CambioFiscal, datos: AltaNumeracion, tx: ContextoTransaccion): Promise<string>;
  bloquearActiva(
    clinicaId: string,
    tipoDocumento: TipoDocumento,
    tx: ContextoTransaccion,
  ): Promise<Numeracion | null>;
  guardarUltimoNumero(
    cambio: CambioFiscal,
    resolucionId: string,
    numero: number,
    tx: ContextoTransaccion,
  ): Promise<void>;
}

export const RESOLUCION_NUMERACION_REPOSITORY = Symbol('RESOLUCION_NUMERACION_REPOSITORY');
