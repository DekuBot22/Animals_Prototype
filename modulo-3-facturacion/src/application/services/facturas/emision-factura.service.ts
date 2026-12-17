// Feature M3-010
// Feature M3-008
// Feature M3-013
import { CargoNoEncontradoError } from '../../../domain/errors/cargo-no-encontrado.error';
import { CargoNoPendienteError } from '../../../domain/errors/cargo-no-pendiente.error';
import { CargosDeOtroTutorError } from '../../../domain/errors/cargos-de-otro-tutor.error';
import { ConfiguracionFiscalIncompletaError } from '../../../domain/errors/configuracion-fiscal-incompleta.error';
import { HospitalizacionEnCursoError } from '../../../domain/errors/hospitalizacion-en-curso.error';
import type { CategoriaImpuesto } from '../../../domain/model/configuracion/tarifa-impuesto';
import { exigirCorreoSiEsElectronica } from '../../../domain/model/facturas/adquiriente-factura';
import { CalculadoraFactura } from '../../../domain/model/facturas/calculadora-factura';
import type {
  AdquirienteFactura,
  EstadoDian,
  TotalesFactura,
} from '../../../domain/model/facturas/factura';
import type { Decimales } from '../../../domain/model/shared/decimal-texto';
import { fechaLocal } from '../../../domain/model/shared/fechas';
import type { ConfiguracionFiscalRepositoryPort } from '../../../domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import type { CargoFacturacionRepositoryPort } from '../../../domain/ports/out/facturas/cargo-facturacion.repository.port';
import type { EfectoEmisionDocumento } from '../../../domain/ports/out/facturas/efecto-emision-documento.port';
import type { EstanciasLiquidadasPort } from '../../../domain/ports/out/facturas/estancias-liquidadas.port';
import type { FacturaLineaRepositoryPort } from '../../../domain/ports/out/facturas/factura-linea.repository.port';
import type { FacturaRepositoryPort } from '../../../domain/ports/out/facturas/factura.repository.port';
import type { RelojPort } from '../../../domain/ports/out/reloj.port';
import type { ContextoTransaccion } from '../../../domain/ports/out/transaccion.port';
import type { NumeracionService } from '../configuracion/numeracion.service';
import type { TarifasImpuestoService } from '../configuracion/tarifas-impuesto.service';

interface DatosEmision {
  clinicaId: string;
  sedeId: string;
  usuarioId: string;
  zonaHoraria: string;
  cargoIds: readonly string[];
  adquiriente: AdquirienteFactura;
}

export type SolicitudEmision = DatosEmision &
  ({ origen?: 'CUENTA'; tutorId: string } | { origen: 'VENTA_MOSTRADOR'; tutorId: null });

export interface FacturaEmitida extends TotalesFactura {
  facturaId: string;
  numero: string;
  saldo: string;
  emitidaEn: Date;
  /** Estado leído después de los efectos de emisión: `PENDIENTE` si quedó por transmitir. */
  estadoDian: EstadoDian | null;
}

/**
 * Emite los cargos de una cuenta o de una venta sin tutor. Siempre recibe la
 * transacción de quien la llama (M3-010, y luego M3-008 y M3-014), así que todo se confirma o
 * nada. El orden de los bloqueos es fijo para no interbloquear: configuración y tarifas, cargos
 * por id y, al final, la numeración.
 */
export class EmisionFacturaService {
  constructor(
    private readonly tarifas: Pick<TarifasImpuestoService, 'porcentaje' | 'verificarPuedeFacturar'>,
    private readonly numeracion: Pick<NumeracionService, 'siguiente'>,
    private readonly emisores: Pick<ConfiguracionFiscalRepositoryPort, 'buscar'>,
    private readonly cargos: CargoFacturacionRepositoryPort,
    private readonly facturas: FacturaRepositoryPort,
    private readonly lineas: FacturaLineaRepositoryPort,
    private readonly estancias: EstanciasLiquidadasPort,
    private readonly efectos: readonly EfectoEmisionDocumento[],
    private readonly reloj: RelojPort,
  ) {}

  async emitir(solicitud: SolicitudEmision, tx: ContextoTransaccion): Promise<FacturaEmitida> {
    const { clinicaId, sedeId, tutorId, adquiriente } = solicitud;
    const ids = [...new Set(solicitud.cargoIds)];
    const hoy = fechaLocal(this.reloj.ahora(), solicitud.zonaHoraria);

    await this.tarifas.verificarPuedeFacturar(clinicaId, tx);

    // Un solo bloqueo ordenado por id: dos emisiones que se cruzan toman los cargos en el mismo
    // orden y no se interbloquean.
    const cargos = await this.cargos.bloquearPorIds(clinicaId, ids, tx);
    const porId = new Set(cargos.map((cargo) => cargo.cargoId));
    if (ids.some((id) => !porId.has(id))) throw new CargoNoEncontradoError();
    if (cargos.some((cargo) => cargo.estado !== 'PENDIENTE')) throw new CargoNoPendienteError();
    if (cargos.some((cargo) => cargo.tutorId !== tutorId || cargo.sedeId !== sedeId)) {
      throw new CargosDeOtroTutorError();
    }
    const hospitalizaciones = new Set(
      cargos.flatMap((cargo) => (cargo.hospitalizacionId ? [cargo.hospitalizacionId] : [])),
    );
    for (const hospitalizacionId of hospitalizaciones) {
      if (!(await this.estancias.liquidada(clinicaId, hospitalizacionId, tx))) {
        throw new HospitalizacionEnCursoError();
      }
    }

    const emisor = await this.emisores.buscar(clinicaId, tx);
    if (emisor === null) throw new ConfiguracionFiscalIncompletaError();
    exigirCorreoSiEsElectronica(adquiriente, emisor.facturacionElectronicaActiva);

    // Una consulta por categoría distinta, no por línea.
    const porcentajes = new Map<CategoriaImpuesto, Decimales>();
    for (const { categoriaImpuesto } of cargos) {
      if (!porcentajes.has(categoriaImpuesto)) {
        porcentajes.set(
          categoriaImpuesto,
          await this.tarifas.porcentaje(clinicaId, categoriaImpuesto, hoy, tx),
        );
      }
    }
    const { lineas, totales } = CalculadoraFactura.calcular(
      cargos,
      (categoria) => porcentajes.get(categoria)!,
    );

    const { resolucionId, prefijo, numero } = await this.numeracion.siguiente(
      clinicaId,
      'FACTURA',
      hoy,
      tx,
    );
    const numeroFactura = `${prefijo}-${numero}`;
    const { facturaId, emitidaEn } = await this.facturas.insertar(
      {
        clinicaId,
        sedeId,
        numero: numeroFactura,
        resolucionId,
        consecutivo: numero,
        origen: solicitud.origen ?? 'CUENTA',
        emisor: {
          razonSocial: emisor.razonSocial,
          nit: emisor.nit,
          digitoVerificacion: emisor.digitoVerificacion,
          direccion: emisor.direccion,
          ciudad: emisor.ciudad,
          telefono: emisor.telefono,
          email: emisor.email,
        },
        adquiriente,
        emitidaPor: solicitud.usuarioId,
        ...totales,
      },
      tx,
    );
    await this.lineas.insertar(clinicaId, facturaId, lineas, tx);
    const marcados = await this.cargos.marcarFacturados(clinicaId, ids, facturaId, tx);
    if (marcados !== ids.length) throw new CargoNoPendienteError();

    for (const efecto of this.efectos) {
      await efecto.ejecutar({ tipo: 'FACTURA', clinicaId, documentoId: facturaId }, tx);
    }
    const estadoDian = await this.facturas.estadoDian(clinicaId, facturaId, tx);
    return {
      facturaId,
      numero: numeroFactura,
      emitidaEn,
      saldo: totales.total,
      estadoDian,
      ...totales,
    };
  }
}
