// Feature M1-011
// Caso de uso «Emitir receta» (US1 y US2, FR-001, FR-002, FR-004, FR-005). El veterinario autor arma
// o reemplaza la receta del borrador de su atención y la quita; la receta emitida se consulta para
// imprimirla. Mismos errores y mismo orden que M1-009 y M1-010: no existe → finalizada → de otro →
// versión → datos. Emitirla (consecutivo, estado y aviso) NO ocurre aquí: lo hace
// `EmitirRecetaAlFinalizar` dentro de la transacción de la finalización.
// El producto del catálogo de M4 (`productoId`) llega tal como lo eligió el veterinario en el buscador
// de medicamentos, que consulta a Farmacia por el proxy de M1-008 (`FarmaciaPort`): guardar la receta
// no llama a Farmacia (el plan no pide sede ni lista errores de producto en este endpoint) y Farmacia
// decide al dispensar (BR-002).
import {
  DatosInvalidosError,
  ProhibidoError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import { AtencionNoEditableError } from '../../../domain/errors/atencion-no-editable.error';
import { AtencionNoEncontradaError } from '../../../domain/errors/atencion-no-encontrada.error';
import { MascotaNoEncontradaError } from '../../../domain/errors/mascota-no-encontrada.error';
import { RecetaNoEncontradaError } from '../../../domain/errors/receta-no-encontrada.error';
import { TutorNoEncontradoError } from '../../../domain/errors/tutor-no-encontrado.error';
import type { Atencion } from '../../../domain/model/clinica/atencion';
import { ItemReceta } from '../../../domain/model/clinica/item-receta';
import { Receta, validarRecetaEditada } from '../../../domain/model/clinica/receta';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type {
  ComandoReemplazarReceta,
  EmitirRecetaUseCase,
  RecetaGuardada,
  RecetaParaImprimir,
  RecetaVista,
} from '../../../domain/ports/in/clinica/emitir-receta.use-case';
import type { AtencionRepositoryPort } from '../../../domain/ports/out/clinica/atencion.repository.port';
import type { RecetaItemRepositoryPort } from '../../../domain/ports/out/clinica/receta-item.repository.port';
import type { RecetaRepositoryPort } from '../../../domain/ports/out/clinica/receta.repository.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { MascotaRepositoryPort } from '../../../domain/ports/out/registro/mascota.repository.port';
import type { TutorRepositoryPort } from '../../../domain/ports/out/registro/tutor.repository.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';

/** La tarjeta profesional va en la receta y en el aviso (contrato): sin ella no se puede recetar. */
export function exigirTarjetaProfesional(actor: UsuarioAutenticado): string {
  const tarjeta = actor.tarjetaProfesional?.trim();
  if (!tarjeta) {
    throw new DatosInvalidosError([
      {
        campo: 'tarjetaProfesional',
        problema:
          'Su usuario no tiene tarjeta profesional; pida a la administración que la registre',
      },
    ]);
  }
  return tarjeta;
}

/** La receta como la ve la pantalla de la atención. */
export function vistaDeReceta(receta: Receta, zonaHoraria: string): RecetaVista {
  return {
    recetaId: receta.id,
    estado: receta.estado,
    codigo: receta.codigo,
    venceEnDias: receta.venceEnDias,
    venceEn: receta.venceEn,
    emitidaEn: receta.emitidaEn ? fechaConOffset(receta.emitidaEn, zonaHoraria) : null,
    observaciones: receta.observaciones,
    items: receta.items.map((item) => ({
      itemId: item.id,
      productoId: item.productoId,
      descripcion: item.descripcion,
      cantidad: item.cantidadParaEvento,
      unidad: item.unidad,
      indicaciones: item.indicaciones,
    })),
    version: receta.version,
  };
}

export class EmitirRecetaService implements EmitirRecetaUseCase {
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly atenciones: AtencionRepositoryPort,
    private readonly recetas: RecetaRepositoryPort,
    private readonly items: RecetaItemRepositoryPort,
    private readonly mascotas: MascotaRepositoryPort,
    private readonly tutores: TutorRepositoryPort,
    private readonly generadorId: GeneradorIdPort,
  ) {}

  async reemplazar(
    actor: UsuarioAutenticado,
    atencionId: string,
    comando: ComandoReemplazarReceta,
  ): Promise<RecetaGuardada> {
    const clinicaId = this.clinicaDe(actor);
    // 1. Antes de abrir la transacción: la atención existe, es un borrador, es del autor y la versión
    //    es la que tiene en pantalla; después los datos.
    const atencion = await this.exigirBorradorPropio(clinicaId, atencionId, actor);
    const version = this.versionDe(comando.version);
    if (atencion.version !== version) throw new VersionEnConflictoError();
    const edicion = validarRecetaEditada(comando);
    const tarjeta = exigirTarjetaProfesional(actor);

    // 2. Se guarda con la fila de la atención bloqueada: finalizar espera a que termine este cambio.
    return this.transaccion.ejecutar(async (tx) => {
      await this.exigirBorradorPropio(clinicaId, atencionId, actor, tx);
      await this.exigirQueSigaEnBorrador(clinicaId, atencionId, tx);
      const vigente = await this.atenciones.buscar(clinicaId, atencionId, tx);
      if (!vigente || vigente.version !== version) throw new VersionEnConflictoError();

      const existente = await this.recetas.buscarPorAtencion(clinicaId, atencionId, tx);
      let receta: Receta;
      if (existente) {
        existente.exigirBorrador();
        receta = existente.conBorrador(edicion, tarjeta);
        if (!(await this.recetas.guardarBorrador(receta, actor.usuarioId, tx))) {
          throw new VersionEnConflictoError();
        }
      } else {
        receta = new Receta({
          id: this.generadorId.nuevoId(),
          clinicaId,
          sedeId: atencion.sedeId,
          atencionId,
          codigo: null,
          mascotaId: atencion.mascotaId,
          tutorId: atencion.tutorId,
          veterinarioId: atencion.veterinarioId,
          veterinarioNombre: atencion.veterinarioNombre,
          tarjetaProfesional: tarjeta,
          estado: 'BORRADOR',
          emitidaEn: null,
          venceEnDias: edicion.venceEnDias,
          venceEn: null,
          observaciones: edicion.observaciones,
          version: 1,
        });
        await this.recetas.crear(receta, actor.usuarioId, tx);
      }
      await this.items.reemplazar(
        clinicaId,
        receta.id,
        edicion.items.map(
          (item) =>
            new ItemReceta({
              id: this.generadorId.nuevoId(),
              clinicaId,
              recetaId: receta.id,
              ...item,
            }),
        ),
        tx,
      );
      return {
        recetaId: receta.id,
        estado: 'BORRADOR' as const,
        version: existente ? existente.version + 1 : 1,
      };
    });
  }

  async quitar(actor: UsuarioAutenticado, atencionId: string): Promise<void> {
    const clinicaId = this.clinicaDe(actor);
    await this.transaccion.ejecutar(async (tx) => {
      await this.exigirBorradorPropio(clinicaId, atencionId, actor, tx);
      await this.exigirQueSigaEnBorrador(clinicaId, atencionId, tx);
      // Quitar una receta que no hay es lo mismo que haberla quitado: la respuesta es siempre 204.
      await this.recetas.eliminarBorrador(clinicaId, atencionId, tx);
    });
  }

  async obtenerParaImprimir(
    actor: UsuarioAutenticado,
    recetaId: string,
  ): Promise<RecetaParaImprimir> {
    const clinicaId = this.clinicaDe(actor);
    const receta = await this.recetas.buscar(clinicaId, recetaId);
    // Un borrador no tiene consecutivo ni vencimiento: no se imprime (se ve en la atención).
    if (!receta || !receta.emitida) throw new RecetaNoEncontradaError();
    const mascota = await this.mascotas.buscar(clinicaId, receta.mascotaId);
    if (!mascota) throw new MascotaNoEncontradaError();
    const tutor = await this.tutores.buscar(clinicaId, receta.tutorId);
    if (!tutor) throw new TutorNoEncontradoError();
    const items = await this.items.listarPorReceta(clinicaId, receta.id);
    return {
      ...vistaDeReceta(receta.conItems(items), actor.zonaHoraria),
      atencionId: receta.atencionId,
      mascota: {
        mascotaId: mascota.id,
        nombre: mascota.nombre,
        numeroHistoria: mascota.numeroHistoria,
      },
      tutor: {
        tutorId: tutor.id,
        nombre: tutor.nombre,
        tipoDocumento: tutor.documento.tipo,
        numeroDocumento: tutor.documento.numero,
      },
      veterinario: {
        usuarioId: receta.veterinarioId,
        nombre: receta.veterinarioNombre,
        tarjetaProfesional: receta.tarjetaProfesional,
      },
    };
  }

  /** Orden de M1-009: la atención existe → no está finalizada → es del autor. */
  private async exigirBorradorPropio(
    clinicaId: string,
    atencionId: string,
    actor: UsuarioAutenticado,
    tx?: ContextoTransaccion,
  ): Promise<Atencion> {
    const atencion = await this.atenciones.buscar(clinicaId, atencionId, tx);
    if (!atencion) throw new AtencionNoEncontradaError();
    atencion.exigirBorrador();
    atencion.exigirAutor(actor.usuarioId);
    return atencion;
  }

  /**
   * Toma el bloqueo de la fila del borrador (el mismo de M1-010 y de la finalización): si la atención
   * se finalizó entre tanto, es no editable y no se escribe nada.
   */
  private async exigirQueSigaEnBorrador(
    clinicaId: string,
    atencionId: string,
    tx: ContextoTransaccion,
  ): Promise<void> {
    if (!(await this.atenciones.bloquearBorrador(clinicaId, atencionId, tx))) {
      throw new AtencionNoEditableError();
    }
  }

  private versionDe(valor: unknown): number {
    if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < 1) {
      throw new DatosInvalidosError([
        { campo: 'version', problema: 'Debe ser la versión de la atención' },
      ]);
    }
    return valor;
  }

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }
}
