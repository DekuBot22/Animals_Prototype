// Feature M3-001
import { ConfiguracionFiscalIncompletaError } from '../../../domain/errors/configuracion-fiscal-incompleta.error';
import { disponibleEn } from '../../../domain/model/configuracion/numeracion';
import {
  CATEGORIAS_CONFIGURABLES,
  type CategoriaImpuesto,
} from '../../../domain/model/configuracion/tarifa-impuesto';
import { aDecimal, type Decimales } from '../../../domain/model/shared/decimal-texto';
import type { ConfiguracionFiscalRepositoryPort } from '../../../domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import type { ResolucionNumeracionRepositoryPort } from '../../../domain/ports/out/configuracion/resolucion-numeracion.repository.port';
import type { TarifaImpuestoRepositoryPort } from '../../../domain/ports/out/configuracion/tarifa-impuesto.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';
import { contextoFiscal } from './contexto-fiscal';

export class TarifasImpuestoService {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly emisores: ConfiguracionFiscalRepositoryPort,
    private readonly tarifas: TarifaImpuestoRepositoryPort,
    private readonly numeraciones: ResolucionNumeracionRepositoryPort,
    private readonly transaccion: TransaccionPort,
    private readonly reloj: RelojPort,
  ) {}

  async porcentaje(
    clinicaId: string,
    categoria: CategoriaImpuesto,
    fechaLocal: string,
    tx?: ContextoTransaccion,
  ): Promise<Decimales> {
    const { cambio, hoy } = contextoFiscal(this.contexto, this.reloj, clinicaId);
    const consultar = async (tx: ContextoTransaccion) => {
      await this.tarifas.sembrar(cambio, hoy, tx);
      const emisor = await this.emisores.buscar(clinicaId, tx);
      if (emisor === null) return null;
      if (!emisor.responsableIva || categoria === 'EXENTO' || categoria === 'EXCLUIDO') return '0';
      const tarifa = await this.tarifas.vigente(clinicaId, categoria, fechaLocal, tx);
      return tarifa?.porcentaje ?? null;
    };
    const resultado = await (tx ? consultar(tx) : this.transaccion.ejecutar(consultar));
    if (resultado === null) throw new ConfiguracionFiscalIncompletaError();
    return aDecimal(resultado);
  }

  async verificarPuedeFacturar(clinicaId: string, tx?: ContextoTransaccion): Promise<void> {
    const { cambio, hoy } = contextoFiscal(this.contexto, this.reloj, clinicaId);
    const verificar = async (tx: ContextoTransaccion) => {
      await this.tarifas.sembrar(cambio, hoy, tx);
      const emisor = await this.emisores.buscar(clinicaId, tx);
      const numeracion = await this.numeraciones.activa(clinicaId, 'FACTURA', tx);
      if (emisor === null || numeracion === null || !disponibleEn(numeracion, hoy)) return false;
      if (emisor.facturacionElectronicaActiva && !numeracion.tieneClaveTecnica) return false;
      const tarifas = await Promise.all(
        CATEGORIAS_CONFIGURABLES.map((categoria) =>
          this.tarifas.vigente(clinicaId, categoria, hoy, tx),
        ),
      );
      return tarifas.every((tarifa) => tarifa !== null);
    };
    const habilitada = await (tx ? verificar(tx) : this.transaccion.ejecutar(verificar));
    if (!habilitada) throw new ConfiguracionFiscalIncompletaError();
  }
}
