// Feature M1-004
// Feature M1-005
// Caso de uso «Gestionar mascotas» (US1 a US3, FR-001 a FR-006). La clínica sale siempre del token
// del actor. Registrar asigna el número de historia con el contador transaccional EN LA MISMA
// transacción del alta (FR-002, NFR-001): si el alta falla, el número no se gasta. Cambiar el tutor
// guarda la mascota, el historial y el `TUTOR_ACTUALIZADO` (motivo CAMBIO_DE_TUTOR) en una sola
// transacción: si el outbox falla, no cambia nada (FR-006). Nada se borra.
import {
  DatosInvalidosError,
  ProhibidoError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import { EspecieNoEncontradaError } from '../../../domain/errors/especie-no-encontrada.error';
import { MascotaNoEncontradaError } from '../../../domain/errors/mascota-no-encontrada.error';
import { RazaNoCorrespondeError } from '../../../domain/errors/raza-no-corresponde.error';
import { RazaNoEncontradaError } from '../../../domain/errors/raza-no-encontrada.error';
import { TutorNoEncontradoError } from '../../../domain/errors/tutor-no-encontrado.error';
import { HistorialTutor } from '../../../domain/model/registro/historial-tutor';
import { Mascota } from '../../../domain/model/registro/mascota';
import { datosDeTutorActualizado } from '../../../domain/model/registro/tutor-actualizado';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset, fechaLocal } from '../../../domain/model/shared/fechas';
import type {
  CambiarTutorComando,
  CambioDeTutorVista,
  EditarMascotaComando,
  GestionarMascotasUseCase,
  MascotaConHistorial,
  MascotaRegistrada,
  MascotaVista,
  RegistrarMascotaComando,
} from '../../../domain/ports/in/registro/gestionar-mascotas.use-case';
import type { EspecieRepositoryPort } from '../../../domain/ports/out/catalogos/especie.repository.port';
import type { RazaRepositoryPort } from '../../../domain/ports/out/catalogos/raza.repository.port';
import {
  formatearConsecutivo,
  type ConsecutivoPort,
} from '../../../domain/ports/out/consecutivo.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { MascotaTutorHistorialRepositoryPort } from '../../../domain/ports/out/registro/mascota-tutor-historial.repository.port';
import type { MascotaRepositoryPort } from '../../../domain/ports/out/registro/mascota.repository.port';
import type { TutorEventosPort } from '../../../domain/ports/out/registro/tutor-eventos.port';
import type { TutorRepositoryPort } from '../../../domain/ports/out/registro/tutor.repository.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';

/** Tipo del contador del número de historia (`contador_consecutivo.tipo`). */
export const TIPO_CONSECUTIVO_HISTORIA = 'HISTORIA';
/** Prefijo del número de historia: `HC-000124`. */
export const PREFIJO_HISTORIA = 'HC';

export class GestionarMascotasService implements GestionarMascotasUseCase {
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly mascotas: MascotaRepositoryPort,
    private readonly historial: MascotaTutorHistorialRepositoryPort,
    private readonly tutores: TutorRepositoryPort,
    private readonly especies: EspecieRepositoryPort,
    private readonly razas: RazaRepositoryPort,
    private readonly consecutivo: ConsecutivoPort,
    private readonly eventos: TutorEventosPort,
    private readonly ids: GeneradorIdPort,
  ) {}

  async registrar(
    actor: UsuarioAutenticado,
    comando: RegistrarMascotaComando,
  ): Promise<MascotaRegistrada> {
    const clinicaId = this.clinicaDe(actor);
    const ahora = new Date();
    const hoy = fechaLocal(ahora, actor.zonaHoraria);
    const tutorId = this.idDeRuta(comando.tutorId, 'tutorId');
    // Primero las reglas del dato: así un dato malo no gasta ni toca el contador.
    Mascota.validar(comando, hoy);
    const creada = await this.transaccion.ejecutar(async (tx) => {
      if (!(await this.tutores.buscar(clinicaId, tutorId, tx))) throw new TutorNoEncontradoError();
      await this.validarEspecieYRaza(clinicaId, comando, null, tx);
      const numero = await this.consecutivo.siguiente(clinicaId, TIPO_CONSECUTIVO_HISTORIA, tx);
      const nueva = Mascota.crear(
        {
          ...comando,
          id: this.ids.nuevoId(),
          clinicaId,
          tutorId,
          numeroHistoria: formatearConsecutivo(PREFIJO_HISTORIA, numero),
        },
        hoy,
        ahora,
      );
      await this.mascotas.crear(nueva, actor.usuarioId, tx);
      return nueva;
    });
    return {
      mascotaId: creada.id,
      numeroHistoria: creada.numeroHistoria,
      version: creada.version,
    };
  }

  async editar(
    actor: UsuarioAutenticado,
    mascotaId: string,
    comando: EditarMascotaComando,
  ): Promise<MascotaVista> {
    const clinicaId = this.clinicaDe(actor);
    const ahora = new Date();
    const hoy = fechaLocal(ahora, actor.zonaHoraria);
    await this.transaccion.ejecutar(async (tx) => {
      const actual = await this.mascotas.buscar(clinicaId, mascotaId, tx);
      if (!actual) throw new MascotaNoEncontradaError();
      actual.exigirActiva();
      if (actual.version !== comando.version) throw new VersionEnConflictoError();
      const cambiada = actual.conDatos(comando, hoy, ahora);
      await this.validarEspecieYRaza(clinicaId, cambiada, actual, tx);
      if (!(await this.mascotas.guardar(cambiada, actor.usuarioId, tx))) {
        throw new VersionEnConflictoError();
      }
    });
    return this.vistaGuardada(actor, clinicaId, mascotaId, hoy);
  }

  async listarDeTutor(
    actor: UsuarioAutenticado,
    tutorId: string,
  ): Promise<{ items: MascotaVista[] }> {
    const clinicaId = this.clinicaDe(actor);
    if (!(await this.tutores.buscar(clinicaId, tutorId))) throw new TutorNoEncontradoError();
    const hoy = fechaLocal(new Date(), actor.zonaHoraria);
    const mascotas = await this.mascotas.listarPorTutor(clinicaId, tutorId);
    return { items: mascotas.map((m) => this.vista(m, actor, hoy)) };
  }

  async cambiarTutor(
    actor: UsuarioAutenticado,
    mascotaId: string,
    comando: CambiarTutorComando,
  ): Promise<MascotaConHistorial> {
    const clinicaId = this.clinicaDe(actor);
    const ahora = new Date();
    const hoy = fechaLocal(ahora, actor.zonaHoraria);
    await this.transaccion.ejecutar(async (tx) => {
      const actual = await this.mascotas.buscar(clinicaId, mascotaId, tx);
      if (!actual) throw new MascotaNoEncontradaError();
      const nuevo = await this.tutores.buscar(clinicaId, comando.tutorId, tx);
      if (!nuevo) throw new TutorNoEncontradoError();
      actual.exigirActiva();
      if (actual.version !== comando.version) throw new VersionEnConflictoError();
      if (actual.tutorId === nuevo.id) {
        throw new DatosInvalidosError([
          { campo: 'tutorId', problema: 'Ese ya es el tutor de la mascota' },
        ]);
      }
      const cambiada = actual.conTutor(nuevo.id, ahora);
      if (!(await this.mascotas.guardar(cambiada, actor.usuarioId, tx))) {
        throw new VersionEnConflictoError();
      }
      await this.historial.agregar(
        HistorialTutor.registrar({
          id: this.ids.nuevoId(),
          clinicaId,
          mascotaId,
          tutorAnteriorId: actual.tutorId,
          tutorNuevoId: nuevo.id,
          cambiadoPor: actor.usuarioId,
          cambiadoEn: ahora,
        }),
        tx,
      );
      // FR-006: el aviso va con el tutor NUEVO y la mascota, en la misma transacción del cambio.
      await this.eventos.tutorActualizado(
        datosDeTutorActualizado(nuevo, ahora, actor.zonaHoraria, { mascotaId }),
        ahora,
        tx,
      );
    });
    const vista = await this.vistaGuardada(actor, clinicaId, mascotaId, hoy);
    const cambios = await this.historial.listarPorMascota(clinicaId, mascotaId);
    return {
      ...vista,
      historialDeTutor: cambios.map(
        (c): CambioDeTutorVista => ({
          tutorAnteriorId: c.tutorAnteriorId,
          tutorNuevoId: c.tutorNuevoId,
          cambiadoPor: c.cambiadoPor,
          cambiadoEn: fechaConOffset(c.cambiadoEn, actor.zonaHoraria),
        }),
      ),
    };
  }

  // Apoyo ---------------------------------------------------------------------------------------

  /**
   * FR-003: la especie existe en la clínica y está activa, y la raza (si hay) existe, es de esa
   * especie y está activa. Lo que la mascota ya tenía no se vuelve a exigir activo (una raza
   * desactivada después no impide editar a las mascotas que la conservan, M1-001).
   */
  private async validarEspecieYRaza(
    clinicaId: string,
    nueva: { especieId: unknown; razaId?: unknown },
    anterior: { especieId: string; razaId: string | null } | null,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const especieId = nueva.especieId as string;
    const razaId = (nueva.razaId as string | null | undefined) || null;
    const especieCambio = anterior === null || anterior.especieId !== especieId;
    const razaCambio = anterior === null || anterior.razaId !== razaId;
    if (!especieCambio && !razaCambio) return;

    const especie = await this.especies.buscar(clinicaId, especieId, tx);
    if (!especie) throw new EspecieNoEncontradaError();
    if (especieCambio && !especie.activa) {
      throw new DatosInvalidosError([{ campo: 'especieId', problema: 'La especie está inactiva' }]);
    }
    if (razaId === null) return;
    const raza = await this.razas.buscar(clinicaId, razaId, tx);
    if (!raza) throw new RazaNoEncontradaError();
    if (raza.especieId !== especieId) throw new RazaNoCorrespondeError();
    if (razaCambio && !raza.activa) {
      throw new DatosInvalidosError([{ campo: 'razaId', problema: 'La raza está inactiva' }]);
    }
  }

  private async vistaGuardada(
    actor: UsuarioAutenticado,
    clinicaId: string,
    mascotaId: string,
    hoy: string,
  ): Promise<MascotaVista> {
    const guardada = await this.mascotas.buscar(clinicaId, mascotaId);
    if (!guardada) throw new MascotaNoEncontradaError();
    return this.vista(guardada, actor, hoy);
  }

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }

  private idDeRuta(valor: unknown, campo: string): string {
    if (typeof valor !== 'string' || valor.trim() === '') {
      throw new DatosInvalidosError([{ campo, problema: 'Es obligatorio' }]);
    }
    return valor.trim();
  }

  private vista(m: Mascota, actor: UsuarioAutenticado, hoy: string): MascotaVista {
    return {
      mascotaId: m.id,
      tutorId: m.tutorId,
      numeroHistoria: m.numeroHistoria,
      nombre: m.nombre,
      especieId: m.especieId,
      razaId: m.razaId,
      sexo: m.sexo,
      fechaNacimiento: m.fechaNacimiento,
      fechaNacimientoEstimada: m.fechaNacimientoEstimada,
      edad: m.edad(hoy),
      color: m.color,
      microchip: m.microchip,
      esterilizado: m.esterilizado,
      tamano: m.tamano,
      pesoKg: m.pesoKg,
      alergias: m.alergias,
      condicionesCronicas: m.condicionesCronicas,
      alertaComportamiento: m.alertaComportamiento,
      alertas: m.alertas,
      estado: m.estado,
      fallecimiento: m.fallecimiento
        ? {
            fecha: m.fallecimiento.fecha,
            causa: m.fallecimiento.causa,
            registradoPor: m.fallecimiento.registradoPor,
            registradaEn: m.fallecimiento.registradoEn
              ? fechaConOffset(m.fallecimiento.registradoEn, actor.zonaHoraria)
              : null,
          }
        : null,
      version: m.version,
      actualizadoEn: m.actualizadoEn ? fechaConOffset(m.actualizadoEn, actor.zonaHoraria) : null,
    };
  }
}
