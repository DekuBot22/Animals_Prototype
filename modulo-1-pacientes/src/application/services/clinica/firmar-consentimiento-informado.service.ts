// Feature M1-012
// Caso de uso «Firmar consentimiento informado» (US1, FR-001, FR-003, FR-004). El veterinario autor de
// una atención en borrador registra el consentimiento que firmó el tutor o la persona que él autorizó;
// el consentimiento registrado se consulta para imprimirlo. No hay operación para modificarlo ni
// borrarlo: un error se corrige registrando otro (FR-003). Mismos errores y mismo orden que M1-009,
// M1-010 y M1-011: no existe → finalizada → de otro veterinario → datos. La atención no cambia de
// versión al firmar. Que no se pueda finalizar sin consentimiento lo decide
// `ReglaConsentimientoRequerido` (ver `consentimiento-requerido-al-finalizar.ts`).
import { AtencionNoEditableError } from '../../../domain/errors/atencion-no-editable.error';
import { AtencionNoEncontradaError } from '../../../domain/errors/atencion-no-encontrada.error';
import { ConsentimientoNoEncontradoError } from '../../../domain/errors/consentimiento-no-encontrado.error';
import { ProhibidoError } from '../../../domain/errors/error-dominio';
import { LineaNoEncontradaError } from '../../../domain/errors/linea-no-encontrada.error';
import { MascotaNoEncontradaError } from '../../../domain/errors/mascota-no-encontrada.error';
import { TutorNoEncontradoError } from '../../../domain/errors/tutor-no-encontrado.error';
import type { Atencion } from '../../../domain/model/clinica/atencion';
import {
  ConsentimientoInformado,
  validarConsentimiento,
  type ResumenDeConsentimiento,
} from '../../../domain/model/clinica/consentimiento-informado';
import { firmaABase64 } from '../../../domain/model/clinica/firma-png';
import type { UsuarioAutenticado } from '../../../domain/model/shared/claims-token';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import type {
  ComandoFirmarConsentimiento,
  ConsentimientoFirmado,
  ConsentimientoParaImprimir,
  ConsentimientoVista,
  FirmarConsentimientoInformadoUseCase,
} from '../../../domain/ports/in/clinica/firmar-consentimiento-informado.use-case';
import type { AtencionServicioRepositoryPort } from '../../../domain/ports/out/clinica/atencion-servicio.repository.port';
import type { AtencionRepositoryPort } from '../../../domain/ports/out/clinica/atencion.repository.port';
import type { ConsentimientoRepositoryPort } from '../../../domain/ports/out/clinica/consentimiento.repository.port';
import type { GeneradorIdPort } from '../../../domain/ports/out/generador-id.port';
import type { MascotaRepositoryPort } from '../../../domain/ports/out/registro/mascota.repository.port';
import type { TutorRepositoryPort } from '../../../domain/ports/out/registro/tutor.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type {
  ContextoTransaccion,
  TransaccionPort,
} from '../../../domain/ports/out/transaccion.port';

/** Un consentimiento como lo ve la pantalla de la atención (sin la imagen de la firma). */
export function vistaDeConsentimiento(
  c: ResumenDeConsentimiento,
  zonaHoraria: string,
): ConsentimientoVista {
  return {
    consentimientoId: c.id,
    tipo: c.tipo,
    servicioLineaId: c.servicioLineaId,
    firmante: { ...c.firmante },
    firmadoEn: fechaConOffset(c.firmadoEn, zonaHoraria),
  };
}

export class FirmarConsentimientoInformadoService implements FirmarConsentimientoInformadoUseCase {
  constructor(
    private readonly transaccion: TransaccionPort,
    private readonly atenciones: AtencionRepositoryPort,
    private readonly lineasDeServicio: AtencionServicioRepositoryPort,
    private readonly consentimientos: ConsentimientoRepositoryPort,
    private readonly mascotas: MascotaRepositoryPort,
    private readonly tutores: TutorRepositoryPort,
    private readonly generadorId: GeneradorIdPort,
    private readonly reloj: RelojPort,
  ) {}

  async firmar(
    actor: UsuarioAutenticado,
    atencionId: string,
    comando: ComandoFirmarConsentimiento,
  ): Promise<ConsentimientoFirmado> {
    const clinicaId = this.clinicaDe(actor);
    // 1. Antes de abrir la transacción: la atención existe, es un borrador y es del autor; después
    //    los datos (la firma pesada se valida aquí, sin tener la fila bloqueada).
    await this.exigirBorradorPropio(clinicaId, atencionId, actor);
    const valido = validarConsentimiento(comando);
    const firmadoEn = this.reloj.ahora();

    // 2. Se guarda con la fila de la atención bloqueada: finalizar espera a que termine la firma.
    return this.transaccion.ejecutar(async (tx) => {
      await this.exigirBorradorPropio(clinicaId, atencionId, actor, tx);
      if (!(await this.atenciones.bloquearBorrador(clinicaId, atencionId, tx))) {
        throw new AtencionNoEditableError();
      }
      if (valido.servicioLineaId !== null) {
        const lineas = await this.lineasDeServicio.listarPorAtencion(clinicaId, atencionId, tx);
        if (!lineas.some((l) => l.id === valido.servicioLineaId)) {
          throw new LineaNoEncontradaError();
        }
      }
      const consentimiento = new ConsentimientoInformado({
        ...valido,
        id: this.generadorId.nuevoId(),
        clinicaId,
        atencionId,
        firmadoEn,
        registradoPor: actor.usuarioId,
      });
      await this.consentimientos.crear(consentimiento, tx);
      return {
        consentimientoId: consentimiento.id,
        firmadoEn: fechaConOffset(firmadoEn, actor.zonaHoraria),
      };
    });
  }

  async obtenerParaImprimir(
    actor: UsuarioAutenticado,
    consentimientoId: string,
  ): Promise<ConsentimientoParaImprimir> {
    const clinicaId = this.clinicaDe(actor);
    const consentimiento = await this.consentimientos.buscar(clinicaId, consentimientoId);
    if (!consentimiento) throw new ConsentimientoNoEncontradoError();
    const atencion = await this.atenciones.buscar(clinicaId, consentimiento.atencionId);
    if (!atencion) throw new AtencionNoEncontradaError();
    const mascota = await this.mascotas.buscar(clinicaId, atencion.mascotaId);
    if (!mascota) throw new MascotaNoEncontradaError();
    const tutor = await this.tutores.buscar(clinicaId, atencion.tutorId);
    if (!tutor) throw new TutorNoEncontradoError();
    return {
      ...vistaDeConsentimiento(consentimiento, actor.zonaHoraria),
      atencionId: atencion.id,
      texto: consentimiento.texto,
      firmaPng: firmaABase64(consentimiento.firmaPng),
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
      veterinario: { usuarioId: atencion.veterinarioId, nombre: atencion.veterinarioNombre },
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

  private clinicaDe(actor: UsuarioAutenticado): string {
    if (!actor.clinicaId) throw new ProhibidoError();
    return actor.clinicaId;
  }
}
