// Feature M3-013
// Feature M3-014
import { ConfiguracionFiscalIncompletaError } from '../../../../domain/errors/configuracion-fiscal-incompleta.error';
import { CalculadoraCufe } from '../../../../domain/model/facturas/calculadora-cufe';
import { fechaConOffset } from '../../../../domain/model/shared/fechas';
import type { ConfiguracionFiscalRepositoryPort } from '../../../../domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import type { ContextoPeticionPort } from '../../../../domain/ports/out/contexto-peticion.port';
import type {
  DocumentoEmitido,
  EfectoEmisionDocumento,
} from '../../../../domain/ports/out/facturas/efecto-emision-documento.port';
import type { TransmisionDocumentoRepositoryPort } from '../../../../domain/ports/out/facturas/transmision-documento.repository.port';
import type { ContextoTransaccion } from '../../../../domain/ports/out/transaccion.port';

/** PIN del software que reemplaza a la clave técnica en el CUDE si no se configura otro. */
export const PIN_SOFTWARE_LOCAL = '12345';

export class EfectoTransmision implements EfectoEmisionDocumento {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly fiscal: Pick<ConfiguracionFiscalRepositoryPort, 'buscar'>,
    private readonly acceso: Pick<
      TransmisionDocumentoRepositoryPort,
      'datosFactura' | 'crear' | 'datosNotaCredito' | 'crearNotaCredito'
    >,
    private readonly pinSoftware: string = PIN_SOFTWARE_LOCAL,
  ) {}

  async ejecutar({ tipo, clinicaId, documentoId }: DocumentoEmitido, tx: ContextoTransaccion) {
    const config = await this.fiscal.buscar(clinicaId, tx);
    if (!config) throw new ConfiguracionFiscalIncompletaError();
    if (!config.facturacionElectronicaActiva) return;
    const zona = this.contexto.obtener().zonaHoraria;
    if (tipo === 'NOTA_CREDITO') {
      // El CUDE sale de la nota (número, fecha y hora) y de los valores y el adquiriente de la
      // factura anulada; el PIN del software hace de clave técnica.
      const {
        claveTecnica: _sinClave,
        emitidaEn,
        ...datos
      } = await this.acceso.datosNotaCredito(clinicaId, documentoId, tx);
      const contenido = {
        ...datos,
        ambiente: config.ambiente,
        emitidaEn: fechaConOffset(emitidaEn, zona),
      };
      const cude = CalculadoraCufe.calcularCude({
        ...contenido,
        nit: config.nit,
        numeroDocumento: datos.adquiriente.numeroDocumento,
        pinSoftware: this.pinSoftware,
      });
      await this.acceso.crearNotaCredito(clinicaId, documentoId, { ...contenido, cufe: cude }, tx);
      return;
    }
    const { claveTecnica, emitidaEn, ...datos } = await this.acceso.datosFactura(
      clinicaId,
      documentoId,
      tx,
    );
    if (!claveTecnica?.trim()) throw new ConfiguracionFiscalIncompletaError();
    const contenido = {
      ...datos,
      ambiente: config.ambiente,
      emitidaEn: fechaConOffset(emitidaEn, zona),
    };
    const cufe = CalculadoraCufe.calcular({
      ...contenido,
      nit: config.nit,
      numeroDocumento: datos.adquiriente.numeroDocumento,
      claveTecnica,
    });
    await this.acceso.crear(clinicaId, documentoId, { ...contenido, cufe }, tx);
  }
}
