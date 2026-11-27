// Feature BASE
// Arma el sobre de un evento publicado con lo que ya sabe el servicio: `moduloOrigen` (config),
// `clinicaId`, `zonaHoraria` y `correlacionId` (contexto de la petición).
import { Inject, Injectable } from '@nestjs/common';
import { SobreEventoInvalidoError } from '../../../../domain/errors/error-dominio';
import { construirSobre, type SobreEvento } from '../../../../domain/model/shared/sobre-evento';
import { MODULO } from '../../../config/modulo.config';
import type { ConfiguracionModulo } from '../../../config/modulo.config.tipos';
import { ContextoPeticionService } from '../../in/http/contexto/contexto-peticion.service';
import { CONFIGURACION_MODULO } from './outbox.repository';

@Injectable()
export class FabricaSobres {
  constructor(
    private readonly contexto: ContextoPeticionService,
    @Inject(CONFIGURACION_MODULO) private readonly modulo: ConfiguracionModulo = MODULO,
  ) {}

  crear<T>(
    tipoEvento: string,
    datos: T,
    opciones: { ocurridoEn?: Date; version?: number } = {},
  ): SobreEvento<T> {
    if (!this.modulo.eventosPublicados.some((e) => e.tipoEvento === tipoEvento)) {
      throw new SobreEventoInvalidoError(
        `El servicio ${this.modulo.servicio} no declara que publique ${tipoEvento}`,
      );
    }
    const { clinicaId, zonaHoraria, correlacionId } = this.contexto.obtener();
    if (clinicaId === null) {
      throw new SobreEventoInvalidoError('Un evento necesita la clinicaId del contexto');
    }
    return construirSobre({
      tipoEvento,
      moduloOrigen: this.modulo.codigoOrigen,
      clinicaId,
      zonaHoraria,
      correlacionId,
      datos,
      ...opciones,
    });
  }
}
