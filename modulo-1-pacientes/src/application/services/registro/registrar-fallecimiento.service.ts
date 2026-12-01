// Feature M1-005
// Caso de uso «Registrar fallecimiento» (US1, FR-001 a FR-004, NFR-001). La clínica y el
// responsable salen siempre del token. El cambio de estado y el `MASCOTA_INACTIVADA` del outbox van
// en UNA transacción: el aviso sale si y solo si el cambio se guardó. Una mascota ya fallecida se
// rechaza antes de tocar nada, así que un segundo registro no publica otro aviso (SC-001). Nada
// se borra y no hay forma de deshacerlo (BR-001).
import { ProhibidoError, VersionEnConflictoError } from '../../../domain/errors/error-dominio';
import { MascotaNoEncontradaError } from '../../../domain/errors/mascota-no-encontrada.error';
import { datosDeMascotaInactivada } from '../../../domain/model/registro/mascota-inactivada';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaLocal } from '../../../domain/model/shared/fechas';
import type {
  FallecimientoRegistrado,
  RegistrarFallecimientoComando,
  RegistrarFallecimientoUseCase,
} from '../../../domain/ports/in/registro/registrar-fallecimiento.use-case';
import type { MascotaEventosPort } from '../../../domain/ports/out/registro/mascota-eventos.port';
import type { MascotaRepositoryPort } from '../../../domain/ports/out/registro/mascota.repository.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';

export class RegistrarFallecimientoService implements RegistrarFallecimientoUseCase {
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly mascotas: MascotaRepositoryPort,
    private readonly eventos: MascotaEventosPort,
    // Reloj inyectable para las pruebas («hoy» depende de la zona de la clínica); en producción, la hora real.
    private readonly reloj: () => Date = () => new Date(),
  ) {}

  async registrarFallecimiento(
    actor: UsuarioAutenticado,
    mascotaId: string,
    comando: RegistrarFallecimientoComando,
  ): Promise<FallecimientoRegistrado> {
    if (!actor.clinicaId) throw new ProhibidoError();
    const clinicaId = actor.clinicaId;
    const ahora = this.reloj();
    const hoy = fechaLocal(ahora, actor.zonaHoraria);

    await this.transaccion.ejecutar(async (tx) => {
      const actual = await this.mascotas.buscar(clinicaId, mascotaId, tx);
      if (!actual) throw new MascotaNoEncontradaError();
      // FR-003: una fallecida no se registra otra vez (y entonces no se publica otro aviso).
      actual.exigirActiva();
      if (actual.version !== comando.version) throw new VersionEnConflictoError();
      const fallecida = actual.registrarFallecimiento(comando, actor.usuarioId, hoy, ahora);
      if (!(await this.mascotas.guardar(fallecida, actor.usuarioId, tx))) {
        throw new VersionEnConflictoError();
      }
      // FR-002 y NFR-001: el aviso va con el cambio, en la misma transacción.
      await this.eventos.mascotaInactivada(
        datosDeMascotaInactivada(fallecida, actor.zonaHoraria),
        ahora,
        tx,
      );
    });

    const guardada = await this.mascotas.buscar(clinicaId, mascotaId);
    if (!guardada) throw new MascotaNoEncontradaError();
    return { mascotaId: guardada.id, estado: 'FALLECIDA', version: guardada.version };
  }
}
