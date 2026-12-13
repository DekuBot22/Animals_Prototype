// Feature M2-017
import {
  decidirRecordatorio,
  type IdentidadOrigenRecordatorio,
} from '../../../domain/model/recordatorios/elegibilidad-recordatorio';
import { EnvioRecordatorio } from '../../../domain/model/recordatorios/envio-recordatorio';
import { crearMensajeRecordatorio } from '../../../domain/model/recordatorios/mensaje-recordatorio';
import type {
  EnviarRecordatoriosUseCase,
  ResultadoCorridaRecordatorios,
} from '../../../domain/ports/in/recordatorios/enviar-recordatorios.use-case';
import type { CanalMensajeria } from '../../../domain/ports/out/recordatorios/canal-mensajeria.port';
import type {
  CandidatoRecordatorio,
  EnvioRecordatorioRepositoryPort,
} from '../../../domain/ports/out/recordatorios/envio-recordatorio.repository.port';

const TAMANO_LOTE = 100;

function claseError(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const codigo = error.code;
    if (typeof codigo === 'string' && codigo.length === 5 && /^[A-Z0-9]{5}$/.test(codigo)) {
      return codigo;
    }
  }
  if (error instanceof Error && /^(?:[A-Za-z]{1,60})?Error$/.test(error.name)) {
    return error.name;
  }
  return 'Error';
}

export class EnviarRecordatoriosService implements EnviarRecordatoriosUseCase {
  constructor(
    private readonly acceso: EnvioRecordatorioRepositoryPort,
    private readonly canal: CanalMensajeria,
    private readonly reloj: () => Date,
  ) {}

  async ejecutar(): Promise<ResultadoCorridaRecordatorios> {
    const resultado: ResultadoCorridaRecordatorios = { mensajesFallidos: 0 };
    const ahora = this.reloj();
    for (const tipo of ['CITA', 'VACUNA'] as const) {
      let desde: IdentidadOrigenRecordatorio | undefined;
      let lote: CandidatoRecordatorio[];
      do {
        lote = await this.acceso.listar(tipo, ahora, TAMANO_LOTE, desde);
        for (const origen of lote) {
          try {
            await this.procesar(origen, ahora);
          } catch (error) {
            resultado.mensajesFallidos++;
            resultado.primerError ??= claseError(error);
          }
        }
        desde = lote.at(-1);
      } while (lote.length === TAMANO_LOTE);
    }
    return resultado;
  }

  private async procesar(candidato: CandidatoRecordatorio, ahora: Date): Promise<void> {
    if (candidato.programadoPara === null) throw new RangeError('Zona horaria inválida.');
    const accion = decidirRecordatorio(candidato, ahora);
    if (accion === 'VENCER') {
      await this.acceso.vencerAviso(candidato, (aviso) => {
        const vigente = this.reloj();
        return decidirRecordatorio(aviso, vigente) === 'VENCER' ? vigente : undefined;
      });
    }
    if (accion !== 'ENVIAR') return;

    await this.acceso.conEnvio(candidato, async (origen, datos, intentos) => {
      const vigente = this.reloj();
      if (
        origen.programadoPara.getTime() !== candidato.programadoPara.getTime() ||
        decidirRecordatorio(origen, vigente) !== 'ENVIAR'
      )
        return;

      const envio = new EnvioRecordatorio(intentos);
      const destino = origen.correo?.trim();
      if (!destino) return envio.sinCanal();
      const mensaje = crearMensajeRecordatorio(origen, datos, destino);
      try {
        await this.canal.enviar(mensaje);
      } catch (error) {
        return envio.fallar(destino, error);
      }
      return envio.enviar(destino, this.reloj());
    });
  }
}
