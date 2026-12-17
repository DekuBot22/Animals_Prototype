// Feature M3-014
import { CuentaSinCargosError } from '../../../domain/errors/cuenta-sin-cargos.error';
import { NoAutenticadoError, VersionEnConflictoError } from '../../../domain/errors/error-dominio';
import { FacturaAnuladaError } from '../../../domain/errors/factura-anulada.error';
import { FacturaConPagosError } from '../../../domain/errors/factura-con-pagos.error';
import { FacturaNoEncontradaError } from '../../../domain/errors/factura-no-encontrada.error';
import { TutorNoEncontradoError } from '../../../domain/errors/tutor-no-encontrado.error';
import {
  adquirienteDeTutor,
  adquirienteOtro,
  CONSUMIDOR_FINAL,
  type SolicitudAdquiriente,
} from '../../../domain/model/facturas/adquiriente-factura';
import type { AdquirienteFactura } from '../../../domain/model/facturas/factura';
import { leerSolicitudAnulacion, NotaCredito } from '../../../domain/model/facturas/nota-credito';
import { fechaLocal } from '../../../domain/model/shared/fechas';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import type {
  AnulacionRespuesta,
  AnularFacturaUseCase,
} from '../../../domain/ports/in/facturas/anular-factura.use-case';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { EfectoEmisionDocumento } from '../../../domain/ports/out/facturas/efecto-emision-documento.port';
import type { NotaCreditoRepositoryPort } from '../../../domain/ports/out/facturas/nota-credito.repository.port';
import type { PacientesPort } from '../../../domain/ports/out/pacientes.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';
import type { NumeracionService } from '../configuracion/numeracion.service';
import type { TarifasImpuestoService } from '../configuracion/tarifas-impuesto.service';
import { sedeActivaDe } from './cuentas-por-facturar.service';
import type { EmisionFacturaService } from './emision-factura.service';

/**
 * Anula una factura con una nota crédito por el total, libera o descarta sus cargos y, si se pide,
 * refactura los mismos cargos a otro adquiriente. Todo en una transacción (NFR-001).
 *
 * Orden fijo de bloqueos, para no interbloquearse con la emisión (siembra, cargos, numeración) ni
 * con el pago (sesión de caja y luego factura): factura, siembra (solo al refacturar), cargos,
 * numeración de la nota crédito y, al emitir la factura nueva, la numeración de facturas. No toca
 * la sesión de caja ni actualiza filas existentes de `transmision_documento`: si algún día tuviera
 * que hacerlo, bloquearía antes la transmisión y después la factura, como el proceso de M3-013.
 */
export class AnularFacturaService implements AnularFacturaUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly transaccion: TransaccionPort,
    private readonly pacientes: PacientesPort,
    private readonly notas: NotaCreditoRepositoryPort,
    private readonly tarifas: Pick<TarifasImpuestoService, 'verificarPuedeFacturar'>,
    private readonly numeracion: Pick<NumeracionService, 'siguiente'>,
    private readonly emision: Pick<EmisionFacturaService, 'emitir'>,
    private readonly efectos: readonly EfectoEmisionDocumento[],
    private readonly reloj: RelojPort,
  ) {}

  async anular(id: string, entrada: unknown): Promise<AnulacionRespuesta> {
    const solicitud = leerSolicitudAnulacion(entrada);
    const clinicaId = this.contexto.clinicaId();
    const { usuarioId, zonaHoraria } = this.contexto.obtener();
    if (!usuarioId) throw new NoAutenticadoError();
    const sedeId = sedeActivaDe(this.contexto);
    const facturaId = PATRON_UUID.test(id) ? id.toLowerCase() : null;

    // M1 se consulta antes de abrir la transacción: no se sostienen bloqueos mientras se espera.
    const adquiriente = await this.adquirienteNuevo(clinicaId, facturaId, solicitud.refacturar);

    return this.transaccion.ejecutar(async (tx) => {
      if (facturaId === null) throw new FacturaNoEncontradaError();
      const factura = await this.notas.bloquearFactura(clinicaId, facturaId, tx);
      if (factura === null) throw new FacturaNoEncontradaError();
      NotaCredito.exigirAnulable(factura, solicitud.version);
      if (await this.notas.tienePagosVigentes(clinicaId, facturaId, tx)) {
        throw new FacturaConPagosError();
      }
      if (solicitud.refacturar) {
        NotaCredito.exigirRefacturable(factura);
        // Antes de los cargos: la emisión de M3-010 bloquea primero la siembra.
        await this.tarifas.verificarPuedeFacturar(clinicaId, tx);
      }
      const cargos = await this.notas.bloquearCargos(clinicaId, facturaId, tx);
      const cargoIds = cargos.map((cargo) => cargo.cargoId);

      const hoy = fechaLocal(this.reloj.ahora(), zonaHoraria);
      const {
        resolucionId,
        prefijo,
        numero: consecutivo,
      } = await this.numeracion.siguiente(clinicaId, 'NOTA_CREDITO', hoy, tx);
      const nota = NotaCredito.emitir({
        clinicaId,
        sedeId,
        numero: `${prefijo}-${consecutivo}`,
        resolucionId,
        consecutivo,
        factura,
        solicitud,
        emitidaPor: usuarioId,
      });
      const notaCreditoId = await this.notas.insertar(nota, tx);

      if (!(await this.notas.marcarAnulada(clinicaId, facturaId, tx))) {
        throw new FacturaAnuladaError();
      }
      await this.notas.anularLineas(clinicaId, facturaId, tx);
      const cambiados = nota.cargosLiberados
        ? await this.notas.liberarCargos(clinicaId, cargoIds, tx)
        : await this.notas.descartarCargos(
            clinicaId,
            cargoIds,
            `Anulación de la factura ${factura.numero}: ${solicitud.observacion}`,
            usuarioId,
            tx,
          );
      // Los cargos de una factura emitida están facturados; si no, alguien los cambió a mano.
      if (cambiados !== cargoIds.length) throw new VersionEnConflictoError();

      let facturaReemplazo: AnulacionRespuesta['facturaReemplazo'];
      if (solicitud.refacturar) {
        const tutorId = cargos[0]?.tutorId;
        if (cargoIds.length === 0) throw new CuentaSinCargosError();
        if (!adquiriente || !tutorId) throw new TutorNoEncontradoError();
        const nueva = await this.emision.emitir(
          {
            clinicaId,
            sedeId: factura.sedeId,
            usuarioId,
            zonaHoraria,
            tutorId,
            cargoIds,
            adquiriente,
          },
          tx,
        );
        await this.notas.enlazarReemplazo(clinicaId, notaCreditoId, nueva.facturaId, tx);
        facturaReemplazo = { facturaId: nueva.facturaId, numero: nueva.numero };
      }

      for (const efecto of this.efectos) {
        await efecto.ejecutar({ tipo: 'NOTA_CREDITO', clinicaId, documentoId: notaCreditoId }, tx);
      }
      return {
        notaCreditoId,
        numero: nota.numero,
        ...(facturaReemplazo ? { facturaReemplazo } : {}),
      };
    });
  }

  /** El adquiriente de la factura nueva; con `TUTOR`, el tutor de la cuenta según M1. */
  private async adquirienteNuevo(
    clinicaId: string,
    facturaId: string | null,
    pedido: SolicitudAdquiriente | undefined,
  ): Promise<AdquirienteFactura | undefined> {
    if (!pedido) return undefined;
    if (pedido.tipo === 'CONSUMIDOR_FINAL') return CONSUMIDOR_FINAL;
    if (pedido.tipo === 'OTRO') return adquirienteOtro(pedido);
    const tutorId = facturaId ? await this.notas.tutorDeFactura(clinicaId, facturaId) : null;
    // Sin factura o sin tutor, las reglas de la transacción responden con su error.
    if (!tutorId) return undefined;
    return { ...adquirienteDeTutor(await this.pacientes.obtenerTutor(tutorId)), tutorId };
  }
}
