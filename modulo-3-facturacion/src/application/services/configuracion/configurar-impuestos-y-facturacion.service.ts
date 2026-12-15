// Feature M3-001
import { ConfiguracionFiscalNoEncontradaError } from '../../../domain/errors/configuracion-fiscal-no-encontrada.error';
import { VersionEnConflictoError } from '../../../domain/errors/error-dominio';
import { ResolucionInvalidaError } from '../../../domain/errors/resolucion-invalida.error';
import {
  validarEmisor,
  type DatosEmisor,
} from '../../../domain/model/configuracion/configuracion-fiscal';
import {
  validarNumeracion,
  type AltaNumeracion,
} from '../../../domain/model/configuracion/numeracion';
import {
  validarTarifa,
  type TarifaImpuesto,
} from '../../../domain/model/configuracion/tarifa-impuesto';
import type { ConfigurarImpuestosYFacturacionUseCase } from '../../../domain/ports/in/configuracion/configurar-impuestos-y-facturacion.use-case';
import type { ConfiguracionFiscalRepositoryPort } from '../../../domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import type { ResolucionNumeracionRepositoryPort } from '../../../domain/ports/out/configuracion/resolucion-numeracion.repository.port';
import type { TarifaImpuestoRepositoryPort } from '../../../domain/ports/out/configuracion/tarifa-impuesto.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';
import { cambioFiscal, contextoFiscal } from './contexto-fiscal';

export class ConfigurarImpuestosYFacturacionService
  implements ConfigurarImpuestosYFacturacionUseCase
{
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly emisores: ConfiguracionFiscalRepositoryPort,
    private readonly tarifas: TarifaImpuestoRepositoryPort,
    private readonly numeraciones: ResolucionNumeracionRepositoryPort,
    private readonly transaccion: TransaccionPort,
    private readonly reloj: RelojPort,
  ) {}

  async obtenerEmisor() {
    const emisor = await this.emisores.buscar(this.contexto.clinicaId());
    if (emisor === null) throw new ConfiguracionFiscalNoEncontradaError();
    return emisor;
  }

  async guardarEmisor(datos: DatosEmisor, version?: number) {
    const cambio = cambioFiscal(this.contexto);
    const emisor = validarEmisor(datos);
    return this.transaccion.ejecutar(async (tx) => {
      const guardado =
        version === undefined
          ? await this.emisores.crear(cambio, emisor, tx)
          : await this.emisores.actualizar(cambio, emisor, version, tx);
      if (!guardado) throw new VersionEnConflictoError();
      return { ...emisor, version: version === undefined ? 1 : version + 1 };
    });
  }

  async listarTarifas() {
    const { cambio, hoy } = contextoFiscal(this.contexto, this.reloj);
    return this.transaccion.ejecutar(async (tx) => {
      await this.tarifas.sembrar(cambio, hoy, tx);
      return { items: await this.tarifas.vigentesYProgramadas(cambio.clinicaId, hoy, tx) };
    });
  }

  async guardarTarifa(datos: TarifaImpuesto) {
    const { cambio, hoy } = contextoFiscal(this.contexto, this.reloj);
    const tarifa = validarTarifa(datos, hoy);
    await this.transaccion.ejecutar(async (tx) => {
      await this.tarifas.sembrar(cambio, hoy, tx);
      await this.tarifas.guardar(cambio, tarifa, tx);
    });
    return tarifa;
  }

  async listarNumeraciones() {
    const numeraciones = await this.numeraciones.listar(this.contexto.clinicaId());
    return {
      items: numeraciones.map((numeracion) => ({
        ...numeracion,
        ultimoNumero:
          numeracion.ultimoNumero < numeracion.rangoDesde ? null : numeracion.ultimoNumero,
      })),
    };
  }

  async registrarNumeracion(datos: AltaNumeracion) {
    const { cambio, hoy } = contextoFiscal(this.contexto, this.reloj);
    const { clinicaId } = cambio;
    const { tipoDocumento } = datos;
    return this.transaccion.ejecutar(async (tx) => {
      const emisor = await this.emisores.buscar(clinicaId, tx);
      validarNumeracion(datos, hoy, emisor?.facturacionElectronicaActiva ?? false);
      await this.numeraciones.bloquearAltas(clinicaId, tx);
      if (await this.numeraciones.existeRangoSolapado(clinicaId, datos, tx)) {
        throw new ResolucionInvalidaError();
      }
      await this.numeraciones.desactivar(cambio, tipoDocumento, tx);
      const resolucionId = await this.numeraciones.crear(cambio, datos, tx);
      return { resolucionId };
    });
  }
}
