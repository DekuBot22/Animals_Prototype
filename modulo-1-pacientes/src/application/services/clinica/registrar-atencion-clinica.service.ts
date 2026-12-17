// Feature M1-009
// Feature M1-011
// Feature M2-012
// Caso de uso «Registrar atención clínica» (US1 a US3, FR-001 a FR-008). La clínica, la sede activa y
// el veterinario salen siempre del token y de `X-Sede-Id`. Solo el autor edita, finaliza o descarta su
// borrador (FR-003, FR-007); una finalizada no cambia (FR-006). Descartar no publica ningún aviso;
// finalizar lo hace en la misma transacción (`FinalizarAtencionService`). M1 no valida la cita ni la
// hospitalización contra M2 (caso límite): las recibe de la navegación y las informa en el aviso.
import {
  DatosInvalidosError,
  ProhibidoError,
  VersionEnConflictoError,
} from '../../../domain/errors/error-dominio';
import { AtencionNoEditableError } from '../../../domain/errors/atencion-no-editable.error';
import { AtencionNoEncontradaError } from '../../../domain/errors/atencion-no-encontrada.error';
import { CitaYaTieneAtencionError } from '../../../domain/errors/cita-ya-tiene-atencion.error';
import { MascotaNoEncontradaError } from '../../../domain/errors/mascota-no-encontrada.error';
import { Atencion } from '../../../domain/model/clinica/atencion';
import type { Mascota } from '../../../domain/model/registro/mascota';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import type {
  AtencionFinalizadaRespuesta,
  AtencionIniciada,
  AtencionVista,
  BorradorGuardado,
  BorradorResumen,
  GuardarBorradorComando,
  IniciarAtencionComando,
  RegistrarAtencionClinicaUseCase,
} from '../../../domain/ports/in/clinica/registrar-atencion-clinica.use-case';
import type { AtencionInsumoRepositoryPort } from '../../../domain/ports/out/clinica/atencion-insumo.repository.port';
import type { AtencionServicioRepositoryPort } from '../../../domain/ports/out/clinica/atencion-servicio.repository.port';
import type { AtencionRepositoryPort } from '../../../domain/ports/out/clinica/atencion.repository.port';
import type { ExtensionesFinalizacionAtencionPort } from '../../../domain/ports/out/clinica/extensiones-finalizacion-atencion.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { MascotaRepositoryPort } from '../../../domain/ports/out/registro/mascota.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';
import type { FinalizarAtencionService } from './finalizar-atencion.service';

export class RegistrarAtencionClinicaService implements RegistrarAtencionClinicaUseCase {
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly atenciones: AtencionRepositoryPort,
    private readonly lineasDeServicio: AtencionServicioRepositoryPort,
    private readonly lineasDeInsumo: AtencionInsumoRepositoryPort,
    private readonly mascotas: MascotaRepositoryPort,
    private readonly generadorId: GeneradorIdPort,
    private readonly finalizador: FinalizarAtencionService,
    private readonly reloj: RelojPort,
    private readonly agendaFrontUrl: string,
    // M1-011: lo que las extensiones (receta, consentimientos, adendas) agregan al detalle.
    private readonly extensiones?: ExtensionesFinalizacionAtencionPort,
  ) {}

  async iniciar(
    actor: UsuarioAutenticado,
    sedeId: string,
    comando: IniciarAtencionComando,
  ): Promise<AtencionIniciada> {
    const clinicaId = this.clinicaDe(actor);
    if (typeof comando.mascotaId !== 'string' || !PATRON_UUID.test(comando.mascotaId)) {
      throw new DatosInvalidosError([
        { campo: 'mascotaId', problema: 'Debe ser un identificador válido' },
      ]);
    }
    // FR-001 y FR-002: el tipo y las referencias se validan antes de tocar la base.
    Atencion.validarInicio(comando);
    const mascotaId = comando.mascotaId;
    const ahora = this.reloj.ahora();

    const atencion = await this.transaccion.ejecutar(async (tx) => {
      const mascota = await this.mascotas.buscar(clinicaId, mascotaId, tx);
      if (!mascota) throw new MascotaNoEncontradaError();
      // Escenario «Mascota fallecida»: no se inician atenciones nuevas (las en borrador sí se finalizan).
      mascota.exigirActiva();
      const nueva = Atencion.iniciar(
        {
          id: this.generadorId.nuevoId(),
          clinicaId,
          sedeId,
          mascotaId,
          tutorId: mascota.tutorId,
          tipo: comando.tipo,
          citaId: comando.citaId,
          hospitalizacionId: comando.hospitalizacionId,
          motivo: comando.motivo,
          veterinarioId: actor.usuarioId,
          veterinarioNombre: actor.nombre,
        },
        ahora,
      );
      // Caso límite: una cita solo puede tener una atención (el índice único cubre la carrera).
      if (nueva.citaId && (await this.atenciones.buscarPorCita(clinicaId, nueva.citaId, tx))) {
        throw new CitaYaTieneAtencionError();
      }
      await this.atenciones.crear(nueva, actor.usuarioId, tx);
      return nueva;
    });

    return {
      atencionId: atencion.id,
      estado: 'BORRADOR',
      iniciadaEn: fechaConOffset(atencion.iniciadaEn, actor.zonaHoraria),
      version: atencion.version,
    };
  }

  async obtener(actor: UsuarioAutenticado, atencionId: string): Promise<AtencionVista> {
    const clinicaId = this.clinicaDe(actor);
    const atencion = await this.atenciones.buscar(clinicaId, atencionId);
    if (!atencion) throw new AtencionNoEncontradaError();
    const mascota = await this.mascotaDe(clinicaId, atencion);
    const servicios = await this.lineasDeServicio.listarPorAtencion(clinicaId, atencion.id);
    const insumos = await this.lineasDeInsumo.listarPorAtencion(clinicaId, atencion.id);
    const zona = actor.zonaHoraria;
    // M1-011: cada extensión registrada agrega su campo al detalle (`receta`...), sin que M1-009 la conozca.
    const complementos: Record<string, unknown> = {};
    for (const complemento of this.extensiones?.complementosDeDetalle() ?? []) {
      complementos[complemento.campo] = await complemento.cargar(clinicaId, atencion.id, actor);
    }
    const parametros = new URLSearchParams({ mascotaId: mascota.id, atencionId: atencion.id });
    return {
      ...complementos,
      urlIngresoHospitalizacion:
        this.agendaFrontUrl.replace(/\/+$/, '') + '/hospitalizacion/ingreso?' + parametros,
      atencionId: atencion.id,
      tipo: atencion.tipo,
      estado: atencion.estado,
      sedeId: atencion.sedeId,
      citaId: atencion.citaId,
      hospitalizacionId: atencion.hospitalizacionId,
      mascota: {
        mascotaId: mascota.id,
        nombre: mascota.nombre,
        numeroHistoria: mascota.numeroHistoria,
      },
      veterinario: { usuarioId: atencion.veterinarioId, nombre: atencion.veterinarioNombre },
      iniciadaEn: fechaConOffset(atencion.iniciadaEn, zona),
      finalizadaEn: atencion.finalizadaEn ? fechaConOffset(atencion.finalizadaEn, zona) : null,
      motivo: atencion.motivo,
      anamnesis: atencion.anamnesis,
      diagnosticoPresuntivo: atencion.diagnosticoPresuntivo,
      diagnosticoDefinitivo: atencion.diagnosticoDefinitivo,
      planTratamiento: atencion.planTratamiento,
      observaciones: atencion.observaciones,
      examenFisico: atencion.examenFisico ? atencion.examenFisico.datos() : null,
      servicios: servicios.map((l) => ({
        lineaId: l.id,
        servicioId: l.servicioId,
        codigo: l.codigo,
        nombre: l.nombre,
        categoriaServicio: l.categoriaServicio,
        cantidad: l.cantidad,
        precioBase: l.precioBase,
        categoriaImpuesto: l.categoriaImpuesto,
        requiereConsentimiento: l.requiereConsentimiento,
      })),
      insumos: insumos.map((l) => ({
        lineaId: l.id,
        productoId: l.productoId,
        loteId: l.loteId,
        codigoLote: l.codigoLote,
        nombre: l.nombre,
        categoriaProducto: l.categoriaProducto,
        unidad: l.unidad,
        cantidad: l.cantidadParaEvento,
        facturable: l.facturable,
        precioBase: l.precioBase,
        categoriaImpuesto: l.categoriaImpuesto,
        dosisCodigo: l.dosisCodigo,
        proximaDosisFecha: l.proximaDosisFecha,
      })),
      version: atencion.version,
    };
  }

  async guardarBorrador(
    actor: UsuarioAutenticado,
    atencionId: string,
    comando: GuardarBorradorComando,
  ): Promise<BorradorGuardado> {
    const clinicaId = this.clinicaDe(actor);
    return this.transaccion.ejecutar(async (tx) => {
      const actual = await this.atenciones.buscar(clinicaId, atencionId, tx);
      if (!actual) throw new AtencionNoEncontradaError();
      // Primero si ya está finalizada, luego de quién es, luego la versión y por último los datos.
      actual.exigirBorrador();
      actual.exigirAutor(actor.usuarioId);
      if (actual.version !== comando.version) throw new VersionEnConflictoError();
      const cambiada = actual.conBorrador(comando);
      if (!(await this.atenciones.guardar(cambiada, actor.usuarioId, tx))) {
        throw new VersionEnConflictoError();
      }
      return { atencionId: actual.id, estado: 'BORRADOR' as const, version: actual.version + 1 };
    });
  }

  async finalizar(
    actor: UsuarioAutenticado,
    atencionId: string,
    version: number,
  ): Promise<AtencionFinalizadaRespuesta> {
    const clinicaId = this.clinicaDe(actor);
    const ahora = this.reloj.ahora();
    const finalizada = await this.transaccion.ejecutar((tx) =>
      this.finalizador.finalizar(actor, clinicaId, atencionId, version, ahora, tx),
    );
    return {
      estado: 'FINALIZADA',
      finalizadaEn: fechaConOffset(finalizada.finalizadaEn as Date, actor.zonaHoraria),
    };
  }

  async descartar(actor: UsuarioAutenticado, atencionId: string): Promise<void> {
    const clinicaId = this.clinicaDe(actor);
    await this.transaccion.ejecutar(async (tx) => {
      const actual = await this.atenciones.buscar(clinicaId, atencionId, tx);
      if (!actual) throw new AtencionNoEncontradaError();
      actual.exigirBorrador();
      actual.exigirAutor(actor.usuarioId);
      if (!(await this.atenciones.eliminarBorrador(clinicaId, atencionId, tx))) {
        // Otra petición la finalizó o la descartó entre la lectura y el borrado.
        if (!(await this.atenciones.buscar(clinicaId, atencionId, tx))) {
          throw new AtencionNoEncontradaError();
        }
        throw new AtencionNoEditableError();
      }
    });
  }

  async listarBorradores(actor: UsuarioAutenticado): Promise<BorradorResumen[]> {
    const clinicaId = this.clinicaDe(actor);
    const borradores = await this.atenciones.listarBorradoresDe(clinicaId, actor.usuarioId);
    const nombres = new Map<string, string>();
    for (const mascotaId of new Set(borradores.map((b) => b.mascotaId))) {
      const mascota = await this.mascotas.buscar(clinicaId, mascotaId);
      if (mascota) nombres.set(mascotaId, mascota.nombre);
    }
    return borradores.map((b) => ({
      atencionId: b.id,
      tipo: b.tipo,
      sedeId: b.sedeId,
      citaId: b.citaId,
      hospitalizacionId: b.hospitalizacionId,
      mascota: { mascotaId: b.mascotaId, nombre: nombres.get(b.mascotaId) ?? '' },
      motivo: b.motivo,
      iniciadaEn: fechaConOffset(b.iniciadaEn, actor.zonaHoraria),
      version: b.version,
    }));
  }

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }

  private async mascotaDe(clinicaId: string, atencion: Atencion): Promise<Mascota> {
    const mascota = await this.mascotas.buscar(clinicaId, atencion.mascotaId);
    if (!mascota) throw new MascotaNoEncontradaError();
    return mascota;
  }
}
