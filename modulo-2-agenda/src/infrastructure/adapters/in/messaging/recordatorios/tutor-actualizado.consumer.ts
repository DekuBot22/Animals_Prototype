// Feature M2-018
import { Inject, Injectable } from '@nestjs/common';
import { SobreEventoInvalidoError } from '../../../../../domain/errors/error-dominio';
import { ContactoCopiado } from '../../../../../domain/model/recordatorios/contacto-copiado';
import { parsearFechaHoraConOffset } from '../../../../../domain/model/shared/fechas';
import { PATRON_UUID, type SobreEvento } from '../../../../../domain/model/shared/sobre-evento';
import {
  PROCESAR_EVENTO_USE_CASE,
  type ProcesarEventoUseCase,
} from '../../../../../domain/ports/in/procesar-evento.use-case';
import {
  ACTUALIZAR_CONTACTO_DEL_TUTOR,
  type ActualizarContactoDelTutorUseCase,
} from '../../../../../domain/ports/in/recordatorios/actualizar-contacto-del-tutor.use-case';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../http/contexto/contexto-peticion.service';
import { ConexionRabbit } from '../../../out/messaging/conexion-rabbit';
import { ConsumidorBase } from '../consumidor-base';

@Injectable()
export class TutorActualizadoConsumer extends ConsumidorBase {
  protected readonly tipoEvento = 'TUTOR_ACTUALIZADO';

  constructor(
    conexion: ConexionRabbit,
    @Inject(PROCESAR_EVENTO_USE_CASE) procesador: ProcesarEventoUseCase,
    contexto: ContextoPeticionService,
    @Inject(ACTUALIZAR_CONTACTO_DEL_TUTOR)
    private readonly casoDeUso: ActualizarContactoDelTutorUseCase,
  ) {
    super(conexion, procesador, contexto);
  }

  protected async efecto(sobre: SobreEvento, tx: ContextoTransaccion): Promise<void> {
    if (sobre.moduloOrigen !== 'PACIENTES' || sobre.version !== 1) {
      throw new SobreEventoInvalidoError('Se esperaba un aviso de Pacientes en versión 1.');
    }
    if (/^[+-]/.test(sobre.zonaHoraria)) {
      throw new SobreEventoInvalidoError('zonaHoraria debe ser una zona IANA válida.');
    }
    const { motivo, mascotaId, actualizadoEn, tutor } = sobre.datos as Record<string, unknown>;
    const fecha = parsearFechaHoraConOffset(actualizadoEn);
    if (!fecha) {
      throw new SobreEventoInvalidoError('actualizadoEn debe ser una fecha ISO 8601 con offset.');
    }
    const alcance = validarAlcance(motivo, mascotaId);
    const contacto = ContactoCopiado.de(validarTutor(tutor));
    await this.casoDeUso.actualizar(
      { ...alcance, clinicaId: sobre.clinicaId, actualizadoEn: fecha, contacto },
      tx,
    );
  }
}

function validarAlcance(motivo: unknown, mascotaId: unknown) {
  if (motivo === 'CAMBIO_DE_TUTOR') {
    if (typeof mascotaId !== 'string' || !PATRON_UUID.test(mascotaId)) {
      throw new SobreEventoInvalidoError('mascotaId debe ser un UUID para el cambio de tutor.');
    }
    return { motivo, mascotaId } as const;
  }
  if (motivo === 'DATOS_DE_CONTACTO') {
    if (mascotaId != null) {
      throw new SobreEventoInvalidoError('mascotaId solo se admite con el cambio de tutor.');
    }
    return { motivo } as const;
  }
  throw new SobreEventoInvalidoError('El motivo del aviso de tutor no es válido.');
}

function validarTutor(tutor: unknown): Record<string, unknown> {
  if (typeof tutor !== 'object' || tutor === null || Array.isArray(tutor)) {
    throw new SobreEventoInvalidoError('tutor debe ser un objeto.');
  }
  const campos = tutor as Record<string, unknown>;
  const { tipoDocumento, numeroDocumento } = campos;
  if (typeof tipoDocumento !== 'string' || tipoDocumento.trim() === '') {
    throw new SobreEventoInvalidoError('tutor.tipoDocumento debe ser un texto no vacío.');
  }
  if (typeof numeroDocumento !== 'string' || numeroDocumento.trim() === '') {
    throw new SobreEventoInvalidoError('tutor.numeroDocumento debe ser un texto no vacío.');
  }
  return campos;
}
