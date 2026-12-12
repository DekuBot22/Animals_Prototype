// Feature M2-011
import { Inject, Injectable } from '@nestjs/common';
import { SobreEventoInvalidoError } from '../../../../../domain/errors/error-dominio';
import { esFechaYmd, parsearFechaHoraConOffset } from '../../../../../domain/model/shared/fechas';
import { PATRON_UUID, type SobreEvento } from '../../../../../domain/model/shared/sobre-evento';
import {
  CANCELAR_CITAS_DE_MASCOTA_INACTIVA,
  type CancelarCitasDeMascotaInactivaUseCase,
} from '../../../../../domain/ports/in/citas/cancelar-citas-de-mascota-inactiva.use-case';
import {
  PROCESAR_EVENTO_USE_CASE,
  type ProcesarEventoUseCase,
} from '../../../../../domain/ports/in/procesar-evento.use-case';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../http/contexto/contexto-peticion.service';
import { ConexionRabbit } from '../../../out/messaging/conexion-rabbit';
import { ConsumidorBase } from '../consumidor-base';

@Injectable()
export class MascotaInactivadaConsumer extends ConsumidorBase {
  protected readonly tipoEvento = 'MASCOTA_INACTIVADA';

  constructor(
    conexion: ConexionRabbit,
    @Inject(PROCESAR_EVENTO_USE_CASE) procesador: ProcesarEventoUseCase,
    contexto: ContextoPeticionService,
    @Inject(CANCELAR_CITAS_DE_MASCOTA_INACTIVA)
    private readonly casoDeUso: CancelarCitasDeMascotaInactivaUseCase,
  ) {
    super(conexion, procesador, contexto);
  }

  protected async efecto(sobre: SobreEvento, tx: ContextoTransaccion): Promise<void> {
    if (sobre.moduloOrigen !== 'PACIENTES' || sobre.version !== 1) {
      throw new SobreEventoInvalidoError('Se esperaba un aviso de Pacientes en versión 1.');
    }

    const { mascotaId, nombre, motivo, fecha, registradaEn } = sobre.datos as Record<
      string,
      unknown
    >;
    if (typeof mascotaId !== 'string' || !PATRON_UUID.test(mascotaId)) {
      throw new SobreEventoInvalidoError('mascotaId debe ser un UUID.');
    }
    if (typeof nombre !== 'string' || nombre.trim() === '') {
      throw new SobreEventoInvalidoError('nombre debe ser un texto no vacío.');
    }
    if (motivo !== 'FALLECIMIENTO') {
      throw new SobreEventoInvalidoError('motivo debe ser FALLECIMIENTO.');
    }
    if (!esFechaYmd(fecha)) {
      throw new SobreEventoInvalidoError('fecha debe ser una fecha válida YYYY-MM-DD.');
    }
    const registro = parsearFechaHoraConOffset(registradaEn);
    if (!registro) {
      throw new SobreEventoInvalidoError('registradaEn debe ser una fecha ISO 8601 con offset.');
    }

    await this.casoDeUso.cancelar(
      {
        clinicaId: sobre.clinicaId,
        mascotaId,
        motivo,
        fecha,
        registradaEn: registro,
        eventoId: sobre.eventoId,
      },
      tx,
    );
  }
}
