// Feature M2-016
import { Inject, Injectable } from '@nestjs/common';
import { SobreEventoInvalidoError } from '../../../../../domain/errors/error-dominio';
import { esFechaYmd, parsearFechaHoraConOffset } from '../../../../../domain/model/shared/fechas';
import { PATRON_UUID, type SobreEvento } from '../../../../../domain/model/shared/sobre-evento';
import {
  PROCESAR_EVENTO_USE_CASE,
  type ProcesarEventoUseCase,
} from '../../../../../domain/ports/in/procesar-evento.use-case';
import {
  PROGRAMAR_AVISO_DE_PROXIMA_VACUNA,
  type ProgramarAvisoDeProximaVacunaUseCase,
} from '../../../../../domain/ports/in/recordatorios/programar-aviso-de-proxima-vacuna.use-case';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../http/contexto/contexto-peticion.service';
import { ConexionRabbit } from '../../../out/messaging/conexion-rabbit';
import { ConsumidorBase } from '../consumidor-base';

@Injectable()
export class VacunaAplicadaConsumer extends ConsumidorBase {
  protected readonly tipoEvento = 'VACUNA_APLICADA';

  constructor(
    conexion: ConexionRabbit,
    @Inject(PROCESAR_EVENTO_USE_CASE) procesador: ProcesarEventoUseCase,
    contexto: ContextoPeticionService,
    @Inject(PROGRAMAR_AVISO_DE_PROXIMA_VACUNA)
    private readonly casoDeUso: ProgramarAvisoDeProximaVacunaUseCase,
  ) {
    super(conexion, procesador, contexto);
  }

  protected async efecto(sobre: SobreEvento, tx: ContextoTransaccion): Promise<void> {
    if (sobre.moduloOrigen !== 'PACIENTES' || sobre.version !== 1) {
      throw new SobreEventoInvalidoError('Se esperaba un aviso de Pacientes en versión 1.');
    }
    // Intl también admite offsets numéricos, pero el contrato requiere una zona IANA.
    if (/^[+-]/.test(sobre.zonaHoraria)) {
      throw new SobreEventoInvalidoError('zonaHoraria debe ser una zona IANA válida.');
    }

    const datos = sobre.datos as Record<string, unknown>;
    const aplicadaEn = parsearFechaHoraConOffset(datos.aplicadaEn);
    if (!aplicadaEn) {
      throw new SobreEventoInvalidoError('aplicadaEn debe ser una fecha ISO 8601 con offset.');
    }
    const { proximaDosisFecha } = datos;
    if (proximaDosisFecha != null && !esFechaYmd(proximaDosisFecha)) {
      throw new SobreEventoInvalidoError('proximaDosisFecha debe ser una fecha válida YYYY-MM-DD.');
    }

    const mascota = exigirObjeto(datos.mascota, 'mascota');
    const tutor = exigirObjeto(datos.tutor, 'tutor');
    const vacuna = exigirObjeto(datos.vacuna, 'vacuna');
    const { aceptaRecordatorios } = tutor;
    if (typeof aceptaRecordatorios !== 'boolean') {
      throw new SobreEventoInvalidoError('tutor.aceptaRecordatorios debe ser booleano.');
    }

    exigirUuid(datos.atencionId, 'atencionId');
    exigirTexto(mascota.especieCodigo, 'mascota.especieCodigo');
    exigirUuid(vacuna.productoId, 'vacuna.productoId');
    exigirUuid(vacuna.loteId, 'vacuna.loteId');
    exigirTexto(vacuna.codigoLote, 'vacuna.codigoLote');

    await this.casoDeUso.programar(
      {
        clinicaId: sobre.clinicaId,
        zonaHoraria: sobre.zonaHoraria,
        contactoActualizadoEn: new Date(sobre.ocurridoEn),
        aplicacionId: exigirUuid(datos.aplicacionId, 'aplicacionId'),
        sedeId: exigirUuid(datos.sedeId, 'sedeId'),
        aplicadaEn,
        proximaDosisFecha: proximaDosisFecha ?? null,
        mascotaId: exigirUuid(mascota.mascotaId, 'mascota.mascotaId'),
        mascotaNombre: exigirTexto(mascota.nombre, 'mascota.nombre'),
        tutorId: exigirUuid(tutor.tutorId, 'tutor.tutorId'),
        tutorNombre: exigirTexto(tutor.nombre, 'tutor.nombre'),
        tutorEmail: textoOpcional(tutor.email, 'tutor.email'),
        tutorTelefono: textoOpcional(tutor.telefono, 'tutor.telefono'),
        aceptaRecordatorios,
        vacunaNombre: exigirTexto(vacuna.nombre, 'vacuna.nombre'),
        dosisCodigo: exigirTexto(vacuna.dosisCodigo, 'vacuna.dosisCodigo'),
        dosisNombre: exigirTexto(vacuna.dosisNombre, 'vacuna.dosisNombre'),
      },
      tx,
    );
  }
}

function exigirObjeto(valor: unknown, campo: string): Record<string, unknown> {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    throw new SobreEventoInvalidoError(`${campo} debe ser un objeto.`);
  }
  return valor as Record<string, unknown>;
}

function exigirUuid(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || !PATRON_UUID.test(valor)) {
    throw new SobreEventoInvalidoError(`${campo} debe ser un UUID.`);
  }
  return valor;
}

function exigirTexto(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || valor.trim() === '') {
    throw new SobreEventoInvalidoError(`${campo} debe ser un texto no vacío.`);
  }
  return valor;
}

function textoOpcional(valor: unknown, campo: string): string | null {
  if (valor == null) return null;
  if (typeof valor !== 'string') {
    throw new SobreEventoInvalidoError(`${campo} debe ser texto si está presente.`);
  }
  return valor.trim() || null;
}
