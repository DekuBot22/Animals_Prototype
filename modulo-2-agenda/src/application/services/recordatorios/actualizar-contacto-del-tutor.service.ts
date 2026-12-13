// Feature M2-018
import type { EstadoAvisoPendiente } from '../../../domain/model/recordatorios/contacto-copiado';
import type {
  ActualizacionContactoTutor,
  ActualizarContactoDelTutorUseCase,
} from '../../../domain/ports/in/recordatorios/actualizar-contacto-del-tutor.use-case';
import type { ContactoCopiadoRepositoryPort } from '../../../domain/ports/out/recordatorios/contacto-copiado.repository.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';

export class ActualizarContactoDelTutorService implements ActualizarContactoDelTutorUseCase {
  constructor(
    private readonly copias: ContactoCopiadoRepositoryPort,
    private readonly reloj: () => Date,
  ) {}

  async actualizar(datos: ActualizacionContactoTutor, tx: ContextoTransaccion): Promise<void> {
    const ahora = this.reloj();
    const citas = await this.copias.bloquearCitas(datos, ahora, tx);
    const avisos = await this.copias.bloquearAvisos(datos, tx);

    if (citas.length) await this.copias.actualizarCitas(datos, citas, tx);
    const avisosPorEstado = new Map<EstadoAvisoPendiente, string[]>();
    for (const aviso of avisos) {
      const estado = datos.contacto.estadoDeAviso(aviso, ahora);
      const ids = avisosPorEstado.get(estado) ?? [];
      ids.push(aviso.id);
      avisosPorEstado.set(estado, ids);
    }
    for (const [estado, ids] of avisosPorEstado) {
      await this.copias.actualizarAvisos(datos, ids, estado, ahora, tx);
    }
  }
}
