// Feature M3-001
import { SinResolucionVigenteError } from '../../../domain/errors/sin-resolucion-vigente.error';
import {
  disponibleEn,
  type NumeroDocumento,
  type TipoDocumento,
} from '../../../domain/model/configuracion/numeracion';
import type { ResolucionNumeracionRepositoryPort } from '../../../domain/ports/out/configuracion/resolucion-numeracion.repository.port';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';
import { cambioFiscal } from './contexto-fiscal';

export class NumeracionService {
  constructor(
    private readonly numeraciones: ResolucionNumeracionRepositoryPort,
    private readonly contexto: ContextoPeticionPort,
  ) {}

  async siguiente(
    clinicaId: string,
    tipoDocumento: TipoDocumento,
    fechaLocal: string,
    tx: ContextoTransaccion,
  ): Promise<NumeroDocumento> {
    const cambio = cambioFiscal(this.contexto, clinicaId);
    const activa = await this.numeraciones.bloquearActiva(clinicaId, tipoDocumento, tx);
    if (activa === null || !disponibleEn(activa, fechaLocal)) throw new SinResolucionVigenteError();
    const { resolucionId, prefijo, ultimoNumero } = activa;
    const numero = ultimoNumero + 1;
    await this.numeraciones.guardarUltimoNumero(cambio, resolucionId, numero, tx);
    return { resolucionId, prefijo, numero };
  }
}
