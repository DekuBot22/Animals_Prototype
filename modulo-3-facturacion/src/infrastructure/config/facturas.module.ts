// Feature M3-009
// Feature M3-012
// Feature M3-010
// Feature M3-008
// Feature M3-005
// Feature M3-013
// Feature M3-014
import {
  PAGO_REPOSITORY,
  type PagoRepositoryPort,
} from '../../domain/ports/out/caja/pago.repository.port';
import { AnularFacturaService } from '../../application/services/facturas/anular-factura.service';
import { ANULAR_FACTURA } from '../../domain/ports/in/facturas/anular-factura.use-case';
import {
  NOTA_CREDITO_REPOSITORY,
  type NotaCreditoRepositoryPort,
} from '../../domain/ports/out/facturas/nota-credito.repository.port';
import { AnularFacturaController } from '../adapters/in/http/facturas/anular-factura.controller';
import { PrismaNotaCreditoRepository } from '../adapters/out/persistence/facturas/prisma-nota-credito.repository';
import { PrismaPagoRepository } from '../adapters/out/persistence/caja/prisma-pago.repository';
import { Logger, Module } from '@nestjs/common';
import { TransmitirFacturaElectronicaService } from '../../application/services/facturas/transmitir-factura-electronica.service';
import { TRANSMITIR_FACTURA_ELECTRONICA } from '../../domain/ports/in/facturas/transmitir-factura-electronica.use-case';
import {
  PROVEEDOR_FE,
  CORREO_FACTURA,
  type ProveedorFacturaElectronica,
  type CorreoFactura,
} from '../../domain/ports/out/facturas/proveedor-factura-electronica.port';
import {
  TRANSMISION_REPOSITORY,
  type TransmisionDocumentoRepositoryPort,
} from '../../domain/ports/out/facturas/transmision-documento.repository.port';
import { TransmitirFacturaElectronicaController } from '../adapters/in/http/facturas/transmitir-factura-electronica.controller';
import { CONFIGURACION_FE, TransmisionFeJob } from '../adapters/in/scheduler/transmision-fe.job';
import { SmtpCorreoFactura } from '../adapters/out/correo/smtp-correo-factura';
import { SimuladorProveedorFe } from '../adapters/out/facturas/simulador-proveedor-fe';
import { PrismaTransmisionDocumentoRepository } from '../adapters/out/persistence/facturas/prisma-transmision-documento.repository';
import { ConsultarPacienteYTutorM1Service } from '../../application/services/facturas/consultar-paciente-y-tutor-m1.service';
import { CuentasPorFacturarService } from '../../application/services/facturas/cuentas-por-facturar.service';
import { EmisionFacturaService } from '../../application/services/facturas/emision-factura.service';
import { FacturarCuentaService } from '../../application/services/facturas/facturar-cuenta.service';
import { NumeracionService } from '../../application/services/configuracion/numeracion.service';
import { TarifasImpuestoService } from '../../application/services/configuracion/tarifas-impuesto.service';
import { CONSULTAR_PACIENTE_Y_TUTOR_M1 } from '../../domain/ports/in/facturas/consultar-paciente-y-tutor-m1.use-case';
import { FACTURAR_CUENTA } from '../../domain/ports/in/facturas/facturar-cuenta.use-case';
import {
  CONFIGURACION_FISCAL_REPOSITORY,
  type ConfiguracionFiscalRepositoryPort,
} from '../../domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import {
  CONTEXTO_PETICION_PORT,
  type ContextoPeticionPort,
} from '../../domain/ports/out/contexto-peticion.port';
import {
  CARGO_FACTURACION_REPOSITORY,
  type CargoFacturacionRepositoryPort,
} from '../../domain/ports/out/facturas/cargo-facturacion.repository.port';
import {
  EFECTOS_EMISION_DOCUMENTO,
  type EfectoEmisionDocumento,
} from '../../domain/ports/out/facturas/efecto-emision-documento.port';
import {
  ESTANCIAS_LIQUIDADAS_PORT,
  type EstanciasLiquidadasPort,
} from '../../domain/ports/out/facturas/estancias-liquidadas.port';
import {
  FACTURA_LINEA_REPOSITORY,
  type FacturaLineaRepositoryPort,
} from '../../domain/ports/out/facturas/factura-linea.repository.port';
import {
  FACTURA_REPOSITORY,
  type FacturaRepositoryPort,
} from '../../domain/ports/out/facturas/factura.repository.port';
import { PACIENTES_PORT, type PacientesPort } from '../../domain/ports/out/pacientes.port';
import { RELOJ_PORT, type RelojPort } from '../../domain/ports/out/reloj.port';
import { TRANSACCION_PORT, type TransaccionPort } from '../../domain/ports/out/transaccion.port';
import { FacturarCuentaController } from '../adapters/in/http/facturas/facturar-cuenta.controller';
import { ConsultarPacienteYTutorM1Controller } from '../adapters/in/http/facturas/consultar-paciente-y-tutor-m1.controller';
import { ContextoPeticionService } from '../adapters/in/http/contexto/contexto-peticion.service';
import { EfectoTransmision } from '../adapters/out/facturas/efecto-transmision';
import { PrismaEstanciaRepository } from '../adapters/out/persistence/cargos/prisma-estancia.repository';
import type { FabricaClientesHttp } from '../adapters/out/http/fabrica-clientes-http';
import { fabricaPacientes, PacientesHttpClient } from '../adapters/out/http/pacientes-http.client';
import { PrismaConfiguracionFiscalRepository } from '../adapters/out/persistence/configuracion/prisma-configuracion-fiscal.repository';
import { PrismaCargoFacturacionRepository } from '../adapters/out/persistence/facturas/prisma-cargo-facturacion.repository';
import { PrismaFacturaLineaRepository } from '../adapters/out/persistence/facturas/prisma-factura-linea.repository';
import { PrismaFacturaRepository } from '../adapters/out/persistence/facturas/prisma-factura.repository';
import { ENTORNO, configurarTransmision, type ConfiguracionTransmision } from './entorno';
import { NucleoModule } from './nucleo.module';

const HTTP_PACIENTES = Symbol('HTTP_PACIENTES');
export const EMISION_FACTURA = Symbol('EMISION_FACTURA');
const CUENTAS_POR_FACTURAR = Symbol('CUENTAS_POR_FACTURAR');

@Module({
  imports: [NucleoModule],
  controllers: [
    ConsultarPacienteYTutorM1Controller,
    FacturarCuentaController,
    TransmitirFacturaElectronicaController,
    AnularFacturaController,
  ],
  providers: [
    { provide: PAGO_REPOSITORY, useClass: PrismaPagoRepository },
    {
      provide: HTTP_PACIENTES,
      inject: [ContextoPeticionService, ENTORNO],
      useFactory: fabricaPacientes,
    },
    {
      provide: PACIENTES_PORT,
      inject: [HTTP_PACIENTES],
      useFactory: (fabrica: FabricaClientesHttp) =>
        new PacientesHttpClient(fabrica.para('PACIENTES')),
    },
    {
      provide: CONSULTAR_PACIENTE_Y_TUTOR_M1,
      inject: [PACIENTES_PORT],
      useFactory: (pacientes: PacientesPort) => new ConsultarPacienteYTutorM1Service(pacientes),
    },
    // M3-010. El módulo de configuración no exporta el acceso a datos del emisor.
    { provide: CONFIGURACION_FISCAL_REPOSITORY, useClass: PrismaConfiguracionFiscalRepository },
    { provide: CARGO_FACTURACION_REPOSITORY, useClass: PrismaCargoFacturacionRepository },
    { provide: FACTURA_REPOSITORY, useClass: PrismaFacturaRepository },
    { provide: FACTURA_LINEA_REPOSITORY, useClass: PrismaFacturaLineaRepository },
    { provide: ESTANCIAS_LIQUIDADAS_PORT, useClass: PrismaEstanciaRepository },
    { provide: NOTA_CREDITO_REPOSITORY, useClass: PrismaNotaCreditoRepository },
    TransmisionFeJob,
    { provide: CONFIGURACION_FE, useFactory: () => configurarTransmision() },
    { provide: TRANSMISION_REPOSITORY, useClass: PrismaTransmisionDocumentoRepository },
    { provide: PROVEEDOR_FE, useFactory: () => new SimuladorProveedorFe() },
    { provide: CORREO_FACTURA, inject: [CONFIGURACION_FE], useFactory: SmtpCorreoFactura.con },
    {
      provide: TRANSMITIR_FACTURA_ELECTRONICA,
      inject: [
        CONTEXTO_PETICION_PORT,
        TRANSMISION_REPOSITORY,
        TRANSACCION_PORT,
        PROVEEDOR_FE,
        CORREO_FACTURA,
      ],
      useFactory: (
        contexto: ContextoPeticionPort,
        acceso: TransmisionDocumentoRepositoryPort,
        tx: TransaccionPort,
        proveedor: ProveedorFacturaElectronica,
        correo: CorreoFactura,
      ) =>
        new TransmitirFacturaElectronicaService(
          contexto,
          acceso,
          tx,
          proveedor,
          correo,
          (mensaje) => Logger.warn(mensaje, 'Transmisión electrónica'),
        ),
    },
    {
      provide: EFECTOS_EMISION_DOCUMENTO,
      inject: [
        CONTEXTO_PETICION_PORT,
        CONFIGURACION_FISCAL_REPOSITORY,
        TRANSMISION_REPOSITORY,
        CONFIGURACION_FE,
      ],
      useFactory: (
        contexto: ContextoPeticionPort,
        fiscal: ConfiguracionFiscalRepositoryPort,
        acceso: TransmisionDocumentoRepositoryPort,
        configuracion: ConfiguracionTransmision,
      ): EfectoEmisionDocumento[] => [
        new EfectoTransmision(contexto, fiscal, acceso, configuracion.pinSoftware),
      ],
    },
    {
      provide: EMISION_FACTURA,
      inject: [
        TarifasImpuestoService,
        NumeracionService,
        CONFIGURACION_FISCAL_REPOSITORY,
        CARGO_FACTURACION_REPOSITORY,
        FACTURA_REPOSITORY,
        FACTURA_LINEA_REPOSITORY,
        ESTANCIAS_LIQUIDADAS_PORT,
        EFECTOS_EMISION_DOCUMENTO,
        RELOJ_PORT,
      ],
      useFactory: (
        tarifas: TarifasImpuestoService,
        numeracion: NumeracionService,
        emisores: ConfiguracionFiscalRepositoryPort,
        cargos: CargoFacturacionRepositoryPort,
        facturas: FacturaRepositoryPort,
        lineas: FacturaLineaRepositoryPort,
        estancias: EstanciasLiquidadasPort,
        efectos: EfectoEmisionDocumento[],
        reloj: RelojPort,
      ) =>
        new EmisionFacturaService(
          tarifas,
          numeracion,
          emisores,
          cargos,
          facturas,
          lineas,
          estancias,
          efectos,
          reloj,
        ),
    },
    {
      provide: CUENTAS_POR_FACTURAR,
      inject: [
        CONTEXTO_PETICION_PORT,
        CARGO_FACTURACION_REPOSITORY,
        TarifasImpuestoService,
        ESTANCIAS_LIQUIDADAS_PORT,
        TRANSACCION_PORT,
        RELOJ_PORT,
      ],
      useFactory: (
        contexto: ContextoPeticionPort,
        cargos: CargoFacturacionRepositoryPort,
        tarifas: TarifasImpuestoService,
        estancias: EstanciasLiquidadasPort,
        transaccion: TransaccionPort,
        reloj: RelojPort,
      ) => new CuentasPorFacturarService(contexto, cargos, tarifas, estancias, transaccion, reloj),
    },
    {
      provide: FACTURAR_CUENTA,
      inject: [
        CONTEXTO_PETICION_PORT,
        TRANSACCION_PORT,
        PACIENTES_PORT,
        EMISION_FACTURA,
        CUENTAS_POR_FACTURAR,
        CARGO_FACTURACION_REPOSITORY,
        FACTURA_REPOSITORY,
        FACTURA_LINEA_REPOSITORY,
        PAGO_REPOSITORY,
        NOTA_CREDITO_REPOSITORY,
      ],
      useFactory: (
        contexto: ContextoPeticionPort,
        transaccion: TransaccionPort,
        pacientes: PacientesPort,
        emision: EmisionFacturaService,
        cuentas: CuentasPorFacturarService,
        cargos: CargoFacturacionRepositoryPort,
        facturas: FacturaRepositoryPort,
        lineas: FacturaLineaRepositoryPort,
        pagos: PagoRepositoryPort,
        notas: NotaCreditoRepositoryPort,
      ) =>
        new FacturarCuentaService(
          contexto,
          transaccion,
          pacientes,
          emision,
          cuentas,
          cargos,
          facturas,
          lineas,
          pagos,
          notas,
        ),
    },
    {
      provide: ANULAR_FACTURA,
      inject: [
        CONTEXTO_PETICION_PORT,
        TRANSACCION_PORT,
        PACIENTES_PORT,
        NOTA_CREDITO_REPOSITORY,
        TarifasImpuestoService,
        NumeracionService,
        EMISION_FACTURA,
        EFECTOS_EMISION_DOCUMENTO,
        RELOJ_PORT,
      ],
      useFactory: (
        contexto: ContextoPeticionPort,
        transaccion: TransaccionPort,
        pacientes: PacientesPort,
        notas: NotaCreditoRepositoryPort,
        tarifas: TarifasImpuestoService,
        numeracion: NumeracionService,
        emision: EmisionFacturaService,
        efectos: EfectoEmisionDocumento[],
        reloj: RelojPort,
      ) =>
        new AnularFacturaService(
          contexto,
          transaccion,
          pacientes,
          notas,
          tarifas,
          numeracion,
          emision,
          efectos,
          reloj,
        ),
    },
  ],
  exports: [PAGO_REPOSITORY, PACIENTES_PORT, EMISION_FACTURA],
})
export class FacturasModule {}
