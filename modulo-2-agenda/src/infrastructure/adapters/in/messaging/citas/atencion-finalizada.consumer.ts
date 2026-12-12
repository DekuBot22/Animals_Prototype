// Feature M2-010
import { Inject, Injectable } from '@nestjs/common';
import { SobreEventoInvalidoError } from '../../../../../domain/errors/error-dominio';
import { parsearFechaHoraConOffset } from '../../../../../domain/model/shared/fechas';
import { PATRON_UUID, type SobreEvento } from '../../../../../domain/model/shared/sobre-evento';
import {
  MARCAR_CITA_COMO_ATENDIDA,
  type MarcarCitaComoAtendidaUseCase,
} from '../../../../../domain/ports/in/citas/marcar-cita-como-atendida.use-case';
import type { ProcesarEventoUseCase } from '../../../../../domain/ports/in/procesar-evento.use-case';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../http/contexto/contexto-peticion.service';
import { ConexionRabbit } from '../../../out/messaging/conexion-rabbit';
import { ConsumidorBase } from '../consumidor-base';
import { PROCESAR_ATENCION_FINALIZADA } from '../procesador-con-revision-manual';

@Injectable()
export class AtencionFinalizadaConsumer extends ConsumidorBase {
  protected readonly tipoEvento = 'ATENCION_FINALIZADA';

  constructor(
    conexion: ConexionRabbit,
    @Inject(PROCESAR_ATENCION_FINALIZADA) procesador: ProcesarEventoUseCase,
    contexto: ContextoPeticionService,
    @Inject(MARCAR_CITA_COMO_ATENDIDA)
    private readonly casoDeUso: MarcarCitaComoAtendidaUseCase,
  ) {
    super(conexion, procesador, contexto);
  }

  protected async efecto(sobre: SobreEvento, tx: ContextoTransaccion): Promise<void> {
    if (sobre.moduloOrigen !== 'PACIENTES' || sobre.version !== 1) {
      throw new SobreEventoInvalidoError('Se esperaba un aviso de Pacientes en versión 1.');
    }
    // El inbox ya comprobó que datos es un objeto.
    const { citaId, atencionId, sedeId, finalizadaEn, veterinario } = sobre.datos as Record<
      string,
      unknown
    >;
    exigirUuid(sedeId, 'sedeId');
    const fecha = parsearFechaHoraConOffset(finalizadaEn);
    if (!fecha) {
      throw new SobreEventoInvalidoError('finalizadaEn debe ser una fecha ISO 8601 con offset.');
    }
    const usuarioId = (veterinario as { usuarioId?: unknown } | null | undefined)?.usuarioId;
    await this.casoDeUso.marcar(
      sobre.clinicaId,
      {
        citaId: citaId == null ? null : exigirUuid(citaId, 'citaId'),
        atencionId: exigirUuid(atencionId, 'atencionId'),
        finalizadaEn: fecha,
        veterinarioUsuarioId: exigirUuid(usuarioId, 'veterinario.usuarioId'),
      },
      tx,
    );
  }
}

function exigirUuid(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || !PATRON_UUID.test(valor)) {
    throw new SobreEventoInvalidoError(`${campo} debe ser un UUID.`);
  }
  return valor;
}
