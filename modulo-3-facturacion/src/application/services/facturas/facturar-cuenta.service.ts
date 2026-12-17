// Feature M3-010
// Feature M3-012
// Feature M3-008
// Feature M3-013
// Feature M3-014
import { historial } from '../caja/registrar-pago.service';
import type { PagoRepositoryPort } from '../../../domain/ports/out/caja/pago.repository.port';
import { CargoNoEncontradoError } from '../../../domain/errors/cargo-no-encontrado.error';
import { CargoNoPendienteError } from '../../../domain/errors/cargo-no-pendiente.error';
import { CuentaSinCargosError } from '../../../domain/errors/cuenta-sin-cargos.error';
import { DatosInvalidosError, NoAutenticadoError } from '../../../domain/errors/error-dominio';
import { FacturaNoEncontradaError } from '../../../domain/errors/factura-no-encontrada.error';
import {
  adquirienteDeTutor,
  adquirienteOtro,
  CONSUMIDOR_FINAL,
  leerSolicitudAdquiriente,
} from '../../../domain/model/facturas/adquiriente-factura';
import {
  ESTADOS_FACTURA,
  ESTADOS_PAGO,
  type AdquirienteFactura,
  type EstadoDian,
  type FiltroFacturas,
} from '../../../domain/model/facturas/factura';
import { limiteFecha } from '../../../domain/model/shared/limite-fecha';
import { fechaConOffset } from '../../../domain/model/shared/fechas';
import {
  crearPagina,
  normalizarPaginacion,
  type Pagina,
} from '../../../domain/model/shared/paginacion';
import { PATRON_UUID } from '../../../domain/model/shared/sobre-evento';
import type {
  CargoDescartadoRespuesta,
  ConsultaFacturas,
  CuentaDetalleRespuesta,
  CuentaResumenRespuesta,
  FacturaDetalleRespuesta,
  FacturaEmitidaRespuesta,
  FacturaResumenRespuesta,
  FacturarCuentaUseCase,
  SolicitudFactura,
} from '../../../domain/ports/in/facturas/facturar-cuenta.use-case';
import type { ContextoPeticionPort } from '../../../domain/ports/out/contexto-peticion.port';
import type { CargoFacturacionRepositoryPort } from '../../../domain/ports/out/facturas/cargo-facturacion.repository.port';
import type { FacturaLineaRepositoryPort } from '../../../domain/ports/out/facturas/factura-linea.repository.port';
import type { FacturaRepositoryPort } from '../../../domain/ports/out/facturas/factura.repository.port';
import type { NotaCreditoRepositoryPort } from '../../../domain/ports/out/facturas/nota-credito.repository.port';
import type { PacientesPort } from '../../../domain/ports/out/pacientes.port';
import type { TransaccionPort } from '../../../domain/ports/out/transaccion.port';
import type { CuentasPorFacturarService } from './cuentas-por-facturar.service';
import { sedeActivaDe } from './cuentas-por-facturar.service';
import type { EmisionFacturaService } from './emision-factura.service';

const NO_APLICA = 'NO_APLICA';
const MOTIVO_MINIMO = 10;
const MOTIVO_MAXIMO = 500;

export class FacturarCuentaService implements FacturarCuentaUseCase {
  constructor(
    private readonly contexto: ContextoPeticionPort,
    private readonly transaccion: TransaccionPort,
    private readonly pacientes: PacientesPort,
    private readonly emision: Pick<EmisionFacturaService, 'emitir'>,
    private readonly cuentas: Pick<CuentasPorFacturarService, 'listar' | 'detalle'>,
    private readonly cargos: CargoFacturacionRepositoryPort,
    private readonly facturas: Pick<FacturaRepositoryPort, 'buscar' | 'buscarPorId'>,
    private readonly lineas: Pick<FacturaLineaRepositoryPort, 'listar'>,
    private readonly pagos?: Pick<PagoRepositoryPort, 'listar'>,
    private readonly notas?: Pick<NotaCreditoRepositoryPort, 'deFactura' | 'reemplazaA'>,
  ) {}

  listarCuentas(consulta: {
    q?: string;
    pagina?: number;
    tamanoPagina?: number;
  }): Promise<Pagina<CuentaResumenRespuesta>> {
    return this.cuentas.listar(consulta);
  }

  obtenerCuenta(tutorId: string): Promise<CuentaDetalleRespuesta> {
    return this.cuentas.detalle(tutorId);
  }

  async emitir(solicitud: SolicitudFactura): Promise<FacturaEmitidaRespuesta> {
    const clinicaId = this.contexto.clinicaId();
    const { usuarioId, zonaHoraria } = this.contexto.obtener();
    if (!usuarioId) throw new NoAutenticadoError();
    const sedeId = sedeActivaDe(this.contexto);
    const tutorId = solicitud.tutorId.toLowerCase();
    const cargoIds = solicitud.cargoIds.map((id) => id.toLowerCase());
    if (cargoIds.length === 0) throw new CuentaSinCargosError();
    const pedido = leerSolicitudAdquiriente(solicitud.adquiriente);

    // M1 se consulta antes de abrir la transacción: no se sostienen bloqueos mientras se espera.
    let adquiriente: AdquirienteFactura;
    if (pedido.tipo === 'TUTOR') {
      adquiriente = { ...adquirienteDeTutor(await this.pacientes.obtenerTutor(tutorId)), tutorId };
    } else if (pedido.tipo === 'CONSUMIDOR_FINAL') {
      adquiriente = CONSUMIDOR_FINAL;
    } else {
      adquiriente = adquirienteOtro(pedido);
    }

    const factura = await this.transaccion.ejecutar((tx) =>
      this.emision.emitir(
        { clinicaId, sedeId, usuarioId, zonaHoraria, tutorId, cargoIds, adquiriente },
        tx,
      ),
    );
    return {
      facturaId: factura.facturaId,
      numero: factura.numero,
      subtotal: factura.subtotal,
      totalRecargos: factura.totalRecargos,
      totalImpuestos: factura.totalImpuestos,
      total: factura.total,
      saldo: factura.saldo,
      estadoDian: estadoDianDe(factura.estadoDian),
    };
  }

  async listarFacturas(consulta: ConsultaFacturas): Promise<Pagina<FacturaResumenRespuesta>> {
    const clinicaId = this.contexto.clinicaId();
    const { zonaHoraria } = this.contexto.obtener();
    const paginacion = normalizarPaginacion(consulta);
    const filtro = this.leerFiltro(consulta, zonaHoraria);
    const { items, total } = await this.facturas.buscar(clinicaId, filtro, paginacion);
    return crearPagina(
      items.map((factura) => ({
        facturaId: factura.facturaId,
        numero: factura.numero,
        emitidaEn: fechaConOffset(factura.emitidaEn, zonaHoraria),
        adquirienteNombre: factura.adquirienteNombre,
        adquirienteNumeroDocumento: factura.adquirienteNumeroDocumento,
        total: factura.total,
        saldo: factura.saldo,
        estado: factura.estado,
        estadoPago: factura.estadoPago,
        estadoDian: estadoDianDe(factura.estadoDian),
      })),
      total,
      paginacion,
    );
  }

  async obtenerFactura(facturaId: string): Promise<FacturaDetalleRespuesta> {
    if (!PATRON_UUID.test(facturaId)) throw new FacturaNoEncontradaError();
    const clinicaId = this.contexto.clinicaId();
    const { zonaHoraria } = this.contexto.obtener();
    const id = facturaId.toLowerCase();
    const factura = await this.facturas.buscarPorId(clinicaId, id);
    if (factura === null) throw new FacturaNoEncontradaError();
    const lineas = await this.lineas.listar(clinicaId, id);
    return {
      facturaId: factura.facturaId,
      numero: factura.numero,
      origen: factura.origen,
      sedeId: factura.sedeId,
      emitidaEn: fechaConOffset(factura.emitidaEn, zonaHoraria),
      emisor: factura.emisor,
      adquiriente: factura.adquiriente,
      lineas,
      subtotal: factura.subtotal,
      totalRecargos: factura.totalRecargos,
      totalImpuestos: factura.totalImpuestos,
      total: factura.total,
      estado: factura.estado,
      estadoPago: factura.estadoPago,
      saldo: factura.saldo,
      cufe: factura.cufe,
      estadoDian: estadoDianDe(factura.estadoDian),
      pagos: this.pagos ? await historial(this.pagos, clinicaId, id, zonaHoraria) : [],
      version: factura.version,
      notaCredito: (await this.notas?.deFactura(clinicaId, id)) ?? null,
      reemplazaA: (await this.notas?.reemplazaA(clinicaId, id)) ?? null,
    };
  }

  async descartarCargo(cargoId: string, motivo: unknown): Promise<CargoDescartadoRespuesta> {
    const clinicaId = this.contexto.clinicaId();
    const { usuarioId } = this.contexto.obtener();
    if (!usuarioId) throw new NoAutenticadoError();
    const texto = typeof motivo === 'string' ? motivo.trim() : '';
    const largo = [...texto].length;
    if (largo < MOTIVO_MINIMO || largo > MOTIVO_MAXIMO) {
      throw new DatosInvalidosError([
        {
          campo: 'motivo',
          problema: `Ingrese el motivo, de ${MOTIVO_MINIMO} a ${MOTIVO_MAXIMO} caracteres.`,
        },
      ]);
    }
    if (!PATRON_UUID.test(cargoId)) throw new CargoNoEncontradoError();
    const id = cargoId.toLowerCase();
    await this.transaccion.ejecutar(async (tx) => {
      const cargo = await this.cargos.bloquearUno(clinicaId, id, tx);
      if (cargo === null) throw new CargoNoEncontradoError();
      if (cargo.estado !== 'PENDIENTE') throw new CargoNoPendienteError();
      if (!(await this.cargos.descartar(clinicaId, id, texto, usuarioId, tx))) {
        throw new CargoNoPendienteError();
      }
    });
    return { cargoId: id, estado: 'DESCARTADO', motivoDescarte: texto, descartadoPor: usuarioId };
  }

  private leerFiltro(consulta: ConsultaFacturas, zona: string): FiltroFacturas {
    const detalles = [];
    const filtro: FiltroFacturas = {};
    const q = consulta.q?.trim();
    if (q) filtro.q = q;
    const fecha = (campo: 'desde' | 'hasta') => {
      const valor = consulta[campo];
      if (valor === undefined || valor === '') return undefined;
      const limite = limiteFecha(valor, campo, zona);
      if (!limite) {
        detalles.push({ campo, problema: 'Ingrese una fecha con el formato AAAA-MM-DD.' });
        return undefined;
      }
      return limite;
    };
    const desde = fecha('desde');
    const hasta = fecha('hasta');
    if (consulta.estado) {
      const estado = ESTADOS_FACTURA.find((e) => e === consulta.estado);
      if (estado) filtro.estado = estado;
      else detalles.push({ campo: 'estado', problema: 'Seleccione Emitida o Anulada.' });
    }
    if (consulta.estadoPago) {
      const estadoPago = ESTADOS_PAGO.find((e) => e === consulta.estadoPago);
      if (estadoPago) filtro.estadoPago = estadoPago;
      else {
        detalles.push({ campo: 'estadoPago', problema: 'Seleccione Pendiente, Parcial o Pagada.' });
      }
    }
    if (detalles.length > 0) throw new DatosInvalidosError(detalles);
    if (desde) filtro.desde = desde;
    if (hasta) filtro.hastaExclusivo = hasta;
    return filtro;
  }
}

function estadoDianDe(estado: EstadoDian | null): string {
  return estado ?? NO_APLICA;
}
