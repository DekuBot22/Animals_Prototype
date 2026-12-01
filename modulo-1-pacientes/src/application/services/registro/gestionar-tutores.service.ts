// Feature M1-003
// Feature M1-004
// Caso de uso «Gestionar tutores» (US1 y US2, FR-001 a FR-007). La clínica sale siempre del token
// del actor. Editar compara el tutor antes y después de guardar y, si cambió el contacto o la
// autorización de recordatorios, escribe `TUTOR_ACTUALIZADO` en el outbox en la MISMA transacción
// (T026): si el evento no se puede escribir, el cambio no se guarda. Nada se borra.
import {
  BusquedaMuyCortaError,
  LARGO_MINIMO_BUSQUEDA,
} from '../../../domain/errors/busqueda-muy-corta.error';
import { ProhibidoError, VersionEnConflictoError } from '../../../domain/errors/error-dominio';
import { TutorNoEncontradoError } from '../../../domain/errors/tutor-no-encontrado.error';
import { Tutor } from '../../../domain/model/registro/tutor';
import { datosDeTutorActualizado } from '../../../domain/model/registro/tutor-actualizado';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import { normalizarPaginacion, type Pagina } from '../../../domain/model/shared/paginacion';
import type {
  ConsultaDeTutores,
  EditarTutorComando,
  GestionarTutoresUseCase,
  RegistrarTutorComando,
  TutorEncontrado,
  TutorRegistrado,
  TutorVista,
} from '../../../domain/ports/in/registro/gestionar-tutores.use-case';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { MascotaRepositoryPort } from '../../../domain/ports/out/registro/mascota.repository.port';
import type { TutorEventosPort } from '../../../domain/ports/out/registro/tutor-eventos.port';
import type { TutorRepositoryPort } from '../../../domain/ports/out/registro/tutor.repository.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';

export class GestionarTutoresService implements GestionarTutoresUseCase {
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly tutores: TutorRepositoryPort,
    private readonly eventos: TutorEventosPort,
    private readonly ids: GeneradorIdPort,
    /** M1-004: de aquí sale `mascotasActivas` de cada resultado de la búsqueda. */
    private readonly mascotas: MascotaRepositoryPort,
  ) {}

  async buscar(
    actor: UsuarioAutenticado,
    consulta: ConsultaDeTutores,
  ): Promise<Pagina<TutorEncontrado>> {
    const clinicaId = this.clinicaDe(actor);
    const q = typeof consulta.q === 'string' ? consulta.q.trim() : '';
    if (q.length < LARGO_MINIMO_BUSQUEDA) throw new BusquedaMuyCortaError();
    const paginacion = normalizarPaginacion(consulta);
    const pagina = await this.tutores.buscarPorTexto(clinicaId, q, paginacion);
    const activas = await this.mascotas.contarActivasPorTutor(
      clinicaId,
      pagina.items.map((t) => t.id),
    );
    return {
      ...pagina,
      items: pagina.items.map((t) => ({
        ...this.vista(t, actor),
        mascotasActivas: activas.get(t.id) ?? 0,
      })),
    };
  }

  async registrar(
    actor: UsuarioAutenticado,
    comando: RegistrarTutorComando,
  ): Promise<TutorRegistrado> {
    const clinicaId = this.clinicaDe(actor);
    const nuevo = Tutor.crear({ ...comando, id: this.ids.nuevoId(), clinicaId }, new Date());
    await this.tutores.crear(nuevo, actor.usuarioId);
    return { tutorId: nuevo.id, version: nuevo.version };
  }

  async editar(
    actor: UsuarioAutenticado,
    tutorId: string,
    comando: EditarTutorComando,
  ): Promise<TutorVista> {
    const clinicaId = this.clinicaDe(actor);
    await this.transaccion.ejecutar(async (tx) => {
      const actual = await this.tutores.buscar(clinicaId, tutorId, tx);
      if (!actual) throw new TutorNoEncontradoError();
      if (actual.version !== comando.version) throw new VersionEnConflictoError();
      const ahora = new Date();
      const cambiado = actual.conDatos(comando, ahora);
      if (!(await this.tutores.guardar(cambiado, actor.usuarioId, tx))) {
        throw new VersionEnConflictoError();
      }
      // FR-007: solo un cambio de contacto o de autorización deja aviso; la dirección o la ciudad no.
      if (cambiado.cambioElContactoRespectoDe(actual)) {
        await this.eventos.tutorActualizado(
          datosDeTutorActualizado(cambiado, ahora, actor.zonaHoraria),
          ahora,
          tx,
        );
      }
    });
    const guardado = await this.tutores.buscar(clinicaId, tutorId);
    if (!guardado) throw new TutorNoEncontradoError();
    return this.vista(guardado, actor);
  }

  // Apoyo ---------------------------------------------------------------------------------------

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }

  private vista(t: Tutor, actor: UsuarioAutenticado): TutorVista {
    return {
      tutorId: t.id,
      tipoDocumento: t.documento.tipo,
      numeroDocumento: t.documento.numero,
      nombres: t.nombres,
      apellidos: t.apellidos,
      nombre: t.nombre,
      email: t.email,
      telefono: t.telefono,
      direccion: t.direccion,
      ciudad: t.ciudad,
      aceptaRecordatorios: t.aceptaRecordatorios,
      version: t.version,
      actualizadoEn: t.actualizadoEn ? fechaConOffset(t.actualizadoEn, actor.zonaHoraria) : null,
    };
  }
}
