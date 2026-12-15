// Feature M3-001
import type {
  ConfiguracionFiscal,
  DatosEmisor,
} from '../../../model/configuracion/configuracion-fiscal';
import type { AltaNumeracion, Numeracion } from '../../../model/configuracion/numeracion';
import type { TarifaImpuesto } from '../../../model/configuracion/tarifa-impuesto';

export type NumeracionAdministrativa = Omit<Numeracion, 'ultimoNumero'> & {
  ultimoNumero: number | null;
};

export interface ConfigurarImpuestosYFacturacionUseCase {
  obtenerEmisor(): Promise<ConfiguracionFiscal>;
  guardarEmisor(datos: DatosEmisor, version?: number): Promise<ConfiguracionFiscal>;
  listarTarifas(): Promise<{ items: TarifaImpuesto[] }>;
  guardarTarifa(tarifa: TarifaImpuesto): Promise<TarifaImpuesto>;
  listarNumeraciones(): Promise<{ items: NumeracionAdministrativa[] }>;
  registrarNumeracion(datos: AltaNumeracion): Promise<{ resolucionId: string }>;
}

export const CONFIGURAR_IMPUESTOS_Y_FACTURACION = Symbol('CONFIGURAR_IMPUESTOS_Y_FACTURACION');
