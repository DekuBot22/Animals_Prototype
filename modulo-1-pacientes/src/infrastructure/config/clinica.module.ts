// Feature M1-008
// Feature M1-009
// Feature M1-010
// Feature M1-011
// Feature M1-012
// Feature M1-013
// Feature M1-014
// Feature M1-015
// Feature M2-012
// Contexto `clinica`: conecta cada puerto con su adaptador (regla 4). M1-008 aporta el puerto de
// Farmacia (cliente de S-M4-01) y su proxy para las pantallas; M1-009 a M1-014 agregan aquí lo
// suyo. `FARMACIA_PORT` se exporta para M1-010 (insumos y vacunas) y M1-011 (receta). M1-009
// (atención clínica) agrega sus puertos de acceso a datos, el aviso `ATENCION_FINALIZADA` por el
// outbox y el registro NEUTRO de reglas y efectos de finalización, que M1-010, M1-011 y M1-012
// completan desde su propio módulo (regla 9 del plan de plataforma). M1-010 (servicios e insumos
// aplicados) agrega sus líneas, las vacunas aplicadas y el aviso `VACUNA_APLICADA`, y registra su
// efecto de finalización en el registro neutro al arrancar (`onModuleInit`). M1-011 (receta) agrega
// sus recetas e ítems, el aviso `RECETA_EMITIDA` y registra su regla, su efecto y su complemento del
// detalle de la atención de la misma manera. M1-012 (consentimiento informado) agrega sus
// consentimientos firmados y registra su regla de finalización y su complemento del detalle; no
// publica avisos. M1-013 (historia clínica) agrega su acceso a datos de solo lectura y su caso de
// uso de consulta; no registra extensiones ni publica avisos. M1-014 (adenda) agrega el acceso a datos
// de las adendas y su caso de uso; la historia las lee por ese mismo acceso a datos. No registra
// extensiones ni publica avisos.
import { Module } from '@nestjs/common';
import { ReglaConsentimientoRequerido } from '../../application/services/clinica/consentimiento-requerido-al-finalizar';
import { ConsentimientosEnDetalleDeAtencion } from '../../application/services/clinica/consentimientos-en-detalle-de-atencion';
import { AgregarAdendaService } from '../../application/services/clinica/agregar-adenda.service';
import { ConsultarCarnetDeVacunacionService } from '../../application/services/clinica/consultar-carnet-de-vacunacion.service';
import { ConsultarHistoriaClinicaService } from '../../application/services/clinica/consultar-historia-clinica.service';
import { FirmarConsentimientoInformadoService } from '../../application/services/clinica/firmar-consentimiento-informado.service';
import { CrearVacunasAplicadasAlFinalizar } from '../../application/services/clinica/crear-vacunas-aplicadas-al-finalizar';
import {
  EmitirRecetaAlFinalizar,
  ReglaRecetaConAlMenosUnItem,
} from '../../application/services/clinica/emitir-receta-al-finalizar';
import { EmitirRecetaService } from '../../application/services/clinica/emitir-receta.service';
import { RecetaEnDetalleDeAtencion } from '../../application/services/clinica/receta-en-detalle-de-atencion';
import { DosisDelEsquema } from '../../application/services/clinica/dosis-del-esquema';
import { RegistrarServiciosEInsumosAplicadosService } from '../../application/services/clinica/registrar-servicios-e-insumos-aplicados.service';
import { FinalizarAtencionService } from '../../application/services/clinica/finalizar-atencion.service';
import { RegistrarAtencionClinicaService } from '../../application/services/clinica/registrar-atencion-clinica.service';
import { ConsultarProductosYExistenciasM4Service } from '../../application/services/clinica/consultar-productos-y-existencias-m4.service';
import { CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4_USE_CASE } from '../../domain/ports/in/clinica/consultar-productos-y-existencias-m4.use-case';
import {
  FIRMAR_CONSENTIMIENTO_INFORMADO_USE_CASE,
  type FirmarConsentimientoInformadoUseCase,
} from '../../domain/ports/in/clinica/firmar-consentimiento-informado.use-case';
import {
  CONSENTIMIENTO_REPOSITORY_PORT,
  type ConsentimientoRepositoryPort,
} from '../../domain/ports/out/clinica/consentimiento.repository.port';
import {
  EMITIR_RECETA_USE_CASE,
  type EmitirRecetaUseCase,
} from '../../domain/ports/in/clinica/emitir-receta.use-case';
import {
  REGISTRAR_ATENCION_CLINICA_USE_CASE,
  type RegistrarAtencionClinicaUseCase,
} from '../../domain/ports/in/clinica/registrar-atencion-clinica.use-case';
import {
  REGISTRAR_SERVICIOS_E_INSUMOS_APLICADOS_USE_CASE,
  type RegistrarServiciosEInsumosAplicadosUseCase,
} from '../../domain/ports/in/clinica/registrar-servicios-e-insumos-aplicados.use-case';
import {
  CONSULTAR_HISTORIA_CLINICA_USE_CASE,
  type ConsultarHistoriaClinicaUseCase,
} from '../../domain/ports/in/clinica/consultar-historia-clinica.use-case';
import {
  AGREGAR_ADENDA_USE_CASE,
  type AgregarAdendaUseCase,
} from '../../domain/ports/in/clinica/agregar-adenda.use-case';
import { ADENDA_REPOSITORY_PORT } from '../../domain/ports/out/clinica/adenda.repository.port';
import { HISTORIA_CLINICA_REPOSITORY_PORT } from '../../domain/ports/out/clinica/historia-clinica.repository.port';
import {
  CONSULTAR_CARNET_DE_VACUNACION_USE_CASE,
  type ConsultarCarnetDeVacunacionUseCase,
} from '../../domain/ports/in/clinica/consultar-carnet-de-vacunacion.use-case';
import { ESQUEMA_DOSIS_REPOSITORY_PORT } from '../../domain/ports/out/catalogos/esquema-dosis.repository.port';
import { ESQUEMA_VACUNACION_REPOSITORY_PORT } from '../../domain/ports/out/catalogos/esquema-vacunacion.repository.port';
import { RAZA_REPOSITORY_PORT } from '../../domain/ports/out/catalogos/raza.repository.port';
import { ESPECIE_REPOSITORY_PORT } from '../../domain/ports/out/catalogos/especie.repository.port';
import { SERVICIO_REPOSITORY_PORT } from '../../domain/ports/out/catalogos/servicio.repository.port';
import { ATENCION_EVENTOS_PORT } from '../../domain/ports/out/clinica/atencion-eventos.port';
import { ATENCION_INSUMO_REPOSITORY_PORT } from '../../domain/ports/out/clinica/atencion-insumo.repository.port';
import { ATENCION_SERVICIO_REPOSITORY_PORT } from '../../domain/ports/out/clinica/atencion-servicio.repository.port';
import { ATENCION_REPOSITORY_PORT } from '../../domain/ports/out/clinica/atencion.repository.port';
import {
  EXTENSIONES_FINALIZACION_ATENCION_PORT,
  type RegistroDeExtensionesDeFinalizacion,
} from '../../domain/ports/out/clinica/extensiones-finalizacion-atencion.port';
import {
  RECETA_EVENTOS_PORT,
  type RecetaEventosPort,
} from '../../domain/ports/out/clinica/receta-eventos.port';
import {
  RECETA_ITEM_REPOSITORY_PORT,
  type RecetaItemRepositoryPort,
} from '../../domain/ports/out/clinica/receta-item.repository.port';
import {
  RECETA_REPOSITORY_PORT,
  type RecetaRepositoryPort,
} from '../../domain/ports/out/clinica/receta.repository.port';
import {
  VACUNA_APLICADA_EVENTOS_PORT,
  type VacunaAplicadaEventosPort,
} from '../../domain/ports/out/clinica/vacuna-aplicada-eventos.port';
import {
  VACUNA_APLICADA_REPOSITORY_PORT,
  type VacunaAplicadaRepositoryPort,
} from '../../domain/ports/out/clinica/vacuna-aplicada.repository.port';
import { CONSECUTIVO_PORT, type ConsecutivoPort } from '../../domain/ports/out/consecutivo.port';
import { FARMACIA_PORT } from '../../domain/ports/out/farmacia.port';
import { GENERADOR_ID_PORT, type GeneradorIdPort } from '../../domain/ports/out/generador-id.port';
import { MASCOTA_REPOSITORY_PORT } from '../../domain/ports/out/registro/mascota.repository.port';
import { TUTOR_REPOSITORY_PORT } from '../../domain/ports/out/registro/tutor.repository.port';
import { RELOJ_PORT } from '../../domain/ports/out/reloj.port';
import { TRANSACCION_PORT } from '../../domain/ports/out/transaccion.port';
import { AgregarAdendaController } from '../adapters/in/http/clinica/agregar-adenda.controller';
import { ConsultarCarnetDeVacunacionController } from '../adapters/in/http/clinica/consultar-carnet-de-vacunacion.controller';
import { ConsultarHistoriaClinicaController } from '../adapters/in/http/clinica/consultar-historia-clinica.controller';
import { FirmarConsentimientoInformadoController } from '../adapters/in/http/clinica/firmar-consentimiento-informado.controller';
import { EmitirRecetaController } from '../adapters/in/http/clinica/emitir-receta.controller';
import { RegistrarServiciosEInsumosAplicadosController } from '../adapters/in/http/clinica/registrar-servicios-e-insumos-aplicados.controller';
import { RegistrarAtencionClinicaController } from '../adapters/in/http/clinica/registrar-atencion-clinica.controller';
import { ConsultarProductosYExistenciasM4Controller } from '../adapters/in/http/clinica/consultar-productos-y-existencias-m4.controller';
import { FabricaClientesHttp } from '../adapters/out/http/fabrica-clientes-http';
import { FarmaciaHttpClient } from '../adapters/out/http/farmacia-http.client';
import { AtencionEventosOutbox } from '../adapters/out/messaging/atencion-eventos.outbox';
import { RecetaEventosOutbox } from '../adapters/out/messaging/receta-eventos.outbox';
import { VacunaAplicadaEventosOutbox } from '../adapters/out/messaging/vacuna-aplicada-eventos.outbox';
import { RegistroDeExtensionesDeServiciosEInsumos } from '../adapters/out/clinica/registro-de-extensiones-de-servicios-e-insumos';
import { RegistroDeExtensionesDeReceta } from '../adapters/out/clinica/registro-de-extensiones-de-receta';
import { RegistroDeExtensionesDeConsentimiento } from '../adapters/out/clinica/registro-de-extensiones-de-consentimiento';
import { PrismaAdendaRepository } from '../adapters/out/persistence/clinica/prisma-adenda.repository';
import { PrismaHistoriaClinicaRepository } from '../adapters/out/persistence/clinica/prisma-historia-clinica.repository';
import { PrismaConsentimientoRepository } from '../adapters/out/persistence/clinica/prisma-consentimiento.repository';
import { PrismaRecetaItemRepository } from '../adapters/out/persistence/clinica/prisma-receta-item.repository';
import { PrismaRecetaRepository } from '../adapters/out/persistence/clinica/prisma-receta.repository';
import { PrismaVacunaAplicadaRepository } from '../adapters/out/persistence/clinica/prisma-vacuna-aplicada.repository';
import { ExtensionesFinalizacionAtencionRegistro } from '../adapters/out/clinica/extensiones-finalizacion-atencion.registro';
import { PrismaAtencionInsumoRepository } from '../adapters/out/persistence/clinica/prisma-atencion-insumo.repository';
import { PrismaAtencionServicioRepository } from '../adapters/out/persistence/clinica/prisma-atencion-servicio.repository';
import { PrismaAtencionRepository } from '../adapters/out/persistence/clinica/prisma-atencion.repository';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { GeneradorIdCrypto } from '../adapters/out/sistema/generador-id-crypto';
import { RelojSistema } from '../adapters/out/sistema/reloj-sistema';
import { CatalogosModule } from './catalogos.module';
import { configurarAgendaFrontUrl } from './entorno';
import { RegistroModule } from './registro.module';

const AGENDA_FRONT_URL = Symbol('AGENDA_FRONT_URL');

@Module({
  // M1-009 lee mascotas y tutores (`registro`) y especies y servicios (`catalogos`).
  imports: [CatalogosModule, RegistroModule],
  controllers: [
    ConsultarProductosYExistenciasM4Controller,
    RegistrarAtencionClinicaController,
    RegistrarServiciosEInsumosAplicadosController,
    EmitirRecetaController,
    FirmarConsentimientoInformadoController,
    ConsultarHistoriaClinicaController,
    AgregarAdendaController,
    ConsultarCarnetDeVacunacionController,
  ],
  providers: [
    { provide: AGENDA_FRONT_URL, useFactory: () => configurarAgendaFrontUrl() },
    // Puerto de salida: cliente de S-M4-01 (el cliente HTTP lo crea la fábrica de la base).
    {
      provide: FARMACIA_PORT,
      useFactory: (fabrica: FabricaClientesHttp) =>
        new FarmaciaHttpClient(fabrica.para('FARMACIA')),
      inject: [FabricaClientesHttp],
    },
    // M1-009: puertos de salida de la atención clínica
    { provide: GENERADOR_ID_PORT, useFactory: () => new GeneradorIdCrypto() },
    { provide: RELOJ_PORT, useFactory: () => new RelojSistema() },
    {
      provide: ATENCION_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaAtencionRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: ATENCION_SERVICIO_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaAtencionServicioRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: ATENCION_INSUMO_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaAtencionInsumoRepository(prisma),
      inject: [PrismaService],
    },
    { provide: ATENCION_EVENTOS_PORT, useClass: AtencionEventosOutbox },
    // M1-010: vacunas aplicadas y su aviso por el outbox
    {
      provide: VACUNA_APLICADA_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaVacunaAplicadaRepository(prisma),
      inject: [PrismaService],
    },
    { provide: VACUNA_APLICADA_EVENTOS_PORT, useClass: VacunaAplicadaEventosOutbox },
    // M1-011: recetas, ítems y su aviso por el outbox
    {
      provide: RECETA_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaRecetaRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: RECETA_ITEM_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaRecetaItemRepository(prisma),
      inject: [PrismaService],
    },
    { provide: RECETA_EVENTOS_PORT, useClass: RecetaEventosOutbox },
    // M1-012: consentimientos firmados (sin aviso: no publica eventos)
    {
      provide: CONSENTIMIENTO_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaConsentimientoRepository(prisma),
      inject: [PrismaService],
    },
    // M1-013: acceso a datos de solo lectura de la historia clínica
    {
      provide: HISTORIA_CLINICA_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaHistoriaClinicaRepository(prisma),
      inject: [PrismaService],
    },
    // M1-014: adendas (sin aviso: no publica eventos)
    {
      provide: ADENDA_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaAdendaRepository(prisma),
      inject: [PrismaService],
    },
    // Adaptador neutro (regla 9): arranca sin reglas ni efectos; M1-010, M1-011 y M1-012 registran los suyos.
    {
      provide: EXTENSIONES_FINALIZACION_ATENCION_PORT,
      useFactory: () => new ExtensionesFinalizacionAtencionRegistro(),
    },

    // Casos de uso (puertos de entrada)
    {
      provide: FinalizarAtencionService,
      useFactory: (...dependencias: ConstructorParameters<typeof FinalizarAtencionService>) =>
        new FinalizarAtencionService(...dependencias),
      inject: [
        ATENCION_REPOSITORY_PORT,
        ATENCION_SERVICIO_REPOSITORY_PORT,
        ATENCION_INSUMO_REPOSITORY_PORT,
        SERVICIO_REPOSITORY_PORT,
        MASCOTA_REPOSITORY_PORT,
        TUTOR_REPOSITORY_PORT,
        ESPECIE_REPOSITORY_PORT,
        ATENCION_EVENTOS_PORT,
        EXTENSIONES_FINALIZACION_ATENCION_PORT,
      ],
    },
    {
      provide: REGISTRAR_ATENCION_CLINICA_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof RegistrarAtencionClinicaService>
      ): RegistrarAtencionClinicaUseCase => new RegistrarAtencionClinicaService(...dependencias),
      inject: [
        TRANSACCION_PORT,
        ATENCION_REPOSITORY_PORT,
        ATENCION_SERVICIO_REPOSITORY_PORT,
        ATENCION_INSUMO_REPOSITORY_PORT,
        MASCOTA_REPOSITORY_PORT,
        GENERADOR_ID_PORT,
        FinalizarAtencionService,
        RELOJ_PORT,
        AGENDA_FRONT_URL,
        // M1-011: complementos del detalle (la receta)
        EXTENSIONES_FINALIZACION_ATENCION_PORT,
      ],
    },
    // M1-010: las dosis del esquema, el efecto de finalización y su registro al arrancar
    {
      provide: DosisDelEsquema,
      useFactory: (...dependencias: ConstructorParameters<typeof DosisDelEsquema>) =>
        new DosisDelEsquema(...dependencias),
      inject: [ESQUEMA_VACUNACION_REPOSITORY_PORT, ESQUEMA_DOSIS_REPOSITORY_PORT],
    },
    {
      provide: CrearVacunasAplicadasAlFinalizar,
      useFactory: (
        vacunas: VacunaAplicadaRepositoryPort,
        eventos: VacunaAplicadaEventosPort,
        dosis: DosisDelEsquema,
        generadorId: GeneradorIdPort,
      ) => new CrearVacunasAplicadasAlFinalizar(vacunas, eventos, dosis, generadorId),
      inject: [
        VACUNA_APLICADA_REPOSITORY_PORT,
        VACUNA_APLICADA_EVENTOS_PORT,
        DosisDelEsquema,
        GENERADOR_ID_PORT,
      ],
    },
    {
      provide: RegistroDeExtensionesDeServiciosEInsumos,
      useFactory: (
        registro: RegistroDeExtensionesDeFinalizacion,
        efecto: CrearVacunasAplicadasAlFinalizar,
      ) => new RegistroDeExtensionesDeServiciosEInsumos(registro, efecto),
      inject: [EXTENSIONES_FINALIZACION_ATENCION_PORT, CrearVacunasAplicadasAlFinalizar],
    },
    {
      provide: REGISTRAR_SERVICIOS_E_INSUMOS_APLICADOS_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof RegistrarServiciosEInsumosAplicadosService>
      ): RegistrarServiciosEInsumosAplicadosUseCase =>
        new RegistrarServiciosEInsumosAplicadosService(...dependencias),
      inject: [
        TRANSACCION_PORT,
        ATENCION_REPOSITORY_PORT,
        ATENCION_SERVICIO_REPOSITORY_PORT,
        ATENCION_INSUMO_REPOSITORY_PORT,
        SERVICIO_REPOSITORY_PORT,
        FARMACIA_PORT,
        MASCOTA_REPOSITORY_PORT,
        DosisDelEsquema,
        GENERADOR_ID_PORT,
        RELOJ_PORT,
      ],
    },
    // M1-011: el caso de uso, la regla y el efecto de finalización, el complemento del detalle y su registro al arrancar
    {
      provide: EMITIR_RECETA_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof EmitirRecetaService>
      ): EmitirRecetaUseCase => new EmitirRecetaService(...dependencias),
      inject: [
        TRANSACCION_PORT,
        ATENCION_REPOSITORY_PORT,
        RECETA_REPOSITORY_PORT,
        RECETA_ITEM_REPOSITORY_PORT,
        MASCOTA_REPOSITORY_PORT,
        TUTOR_REPOSITORY_PORT,
        GENERADOR_ID_PORT,
      ],
    },
    {
      provide: ReglaRecetaConAlMenosUnItem,
      useFactory: (recetas: RecetaRepositoryPort, items: RecetaItemRepositoryPort) =>
        new ReglaRecetaConAlMenosUnItem(recetas, items),
      inject: [RECETA_REPOSITORY_PORT, RECETA_ITEM_REPOSITORY_PORT],
    },
    {
      provide: EmitirRecetaAlFinalizar,
      useFactory: (
        recetas: RecetaRepositoryPort,
        items: RecetaItemRepositoryPort,
        consecutivo: ConsecutivoPort,
        eventos: RecetaEventosPort,
      ) => new EmitirRecetaAlFinalizar(recetas, items, consecutivo, eventos),
      inject: [
        RECETA_REPOSITORY_PORT,
        RECETA_ITEM_REPOSITORY_PORT,
        CONSECUTIVO_PORT,
        RECETA_EVENTOS_PORT,
      ],
    },
    {
      provide: RecetaEnDetalleDeAtencion,
      useFactory: (recetas: RecetaRepositoryPort, items: RecetaItemRepositoryPort) =>
        new RecetaEnDetalleDeAtencion(recetas, items),
      inject: [RECETA_REPOSITORY_PORT, RECETA_ITEM_REPOSITORY_PORT],
    },
    {
      provide: RegistroDeExtensionesDeReceta,
      useFactory: (
        registro: RegistroDeExtensionesDeFinalizacion,
        regla: ReglaRecetaConAlMenosUnItem,
        efecto: EmitirRecetaAlFinalizar,
        complemento: RecetaEnDetalleDeAtencion,
      ) => new RegistroDeExtensionesDeReceta(registro, regla, efecto, complemento),
      inject: [
        EXTENSIONES_FINALIZACION_ATENCION_PORT,
        ReglaRecetaConAlMenosUnItem,
        EmitirRecetaAlFinalizar,
        RecetaEnDetalleDeAtencion,
      ],
    },
    // M1-012: el caso de uso, la regla de finalización, el complemento del detalle y su registro al arrancar
    {
      provide: FIRMAR_CONSENTIMIENTO_INFORMADO_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof FirmarConsentimientoInformadoService>
      ): FirmarConsentimientoInformadoUseCase =>
        new FirmarConsentimientoInformadoService(...dependencias),
      inject: [
        TRANSACCION_PORT,
        ATENCION_REPOSITORY_PORT,
        ATENCION_SERVICIO_REPOSITORY_PORT,
        CONSENTIMIENTO_REPOSITORY_PORT,
        MASCOTA_REPOSITORY_PORT,
        TUTOR_REPOSITORY_PORT,
        GENERADOR_ID_PORT,
        RELOJ_PORT,
      ],
    },
    {
      provide: ReglaConsentimientoRequerido,
      useFactory: (consentimientos: ConsentimientoRepositoryPort) =>
        new ReglaConsentimientoRequerido(consentimientos),
      inject: [CONSENTIMIENTO_REPOSITORY_PORT],
    },
    {
      provide: ConsentimientosEnDetalleDeAtencion,
      useFactory: (consentimientos: ConsentimientoRepositoryPort) =>
        new ConsentimientosEnDetalleDeAtencion(consentimientos),
      inject: [CONSENTIMIENTO_REPOSITORY_PORT],
    },
    {
      provide: RegistroDeExtensionesDeConsentimiento,
      useFactory: (
        registro: RegistroDeExtensionesDeFinalizacion,
        regla: ReglaConsentimientoRequerido,
        complemento: ConsentimientosEnDetalleDeAtencion,
      ) => new RegistroDeExtensionesDeConsentimiento(registro, regla, complemento),
      inject: [
        EXTENSIONES_FINALIZACION_ATENCION_PORT,
        ReglaConsentimientoRequerido,
        ConsentimientosEnDetalleDeAtencion,
      ],
    },
    // M1-013: el caso de uso de la historia clínica (solo lectura)
    {
      provide: CONSULTAR_HISTORIA_CLINICA_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof ConsultarHistoriaClinicaService>
      ): ConsultarHistoriaClinicaUseCase => new ConsultarHistoriaClinicaService(...dependencias),
      inject: [HISTORIA_CLINICA_REPOSITORY_PORT, MASCOTA_REPOSITORY_PORT, ADENDA_REPOSITORY_PORT],
    },
    // M1-014: el caso de uso de agregar adenda
    {
      provide: AGREGAR_ADENDA_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof AgregarAdendaService>
      ): AgregarAdendaUseCase => new AgregarAdendaService(...dependencias),
      inject: [ATENCION_REPOSITORY_PORT, ADENDA_REPOSITORY_PORT, GENERADOR_ID_PORT],
    },
    // M1-015: el caso de uso del carnet de vacunación (solo lectura)
    {
      provide: CONSULTAR_CARNET_DE_VACUNACION_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof ConsultarCarnetDeVacunacionService>
      ): ConsultarCarnetDeVacunacionUseCase =>
        new ConsultarCarnetDeVacunacionService(...dependencias),
      inject: [
        MASCOTA_REPOSITORY_PORT,
        TUTOR_REPOSITORY_PORT,
        ESPECIE_REPOSITORY_PORT,
        RAZA_REPOSITORY_PORT,
        ESQUEMA_VACUNACION_REPOSITORY_PORT,
        ESQUEMA_DOSIS_REPOSITORY_PORT,
        VACUNA_APLICADA_REPOSITORY_PORT,
        RELOJ_PORT,
      ],
    },
    {
      provide: CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof ConsultarProductosYExistenciasM4Service>
      ) => new ConsultarProductosYExistenciasM4Service(...dependencias),
      inject: [FARMACIA_PORT],
    },
  ],
  // M1-010 (líneas), M1-011 y M1-012 (reglas y efectos) usan lo de la atención.
  exports: [
    FARMACIA_PORT,
    ATENCION_REPOSITORY_PORT,
    ATENCION_SERVICIO_REPOSITORY_PORT,
    ATENCION_INSUMO_REPOSITORY_PORT,
    EXTENSIONES_FINALIZACION_ATENCION_PORT,
    // M1-013 (historia) y M1-015 (carnet) leen las vacunas aplicadas.
    VACUNA_APLICADA_REPOSITORY_PORT,
    // M1-013 (historia) lee las recetas y sus ítems.
    RECETA_REPOSITORY_PORT,
    RECETA_ITEM_REPOSITORY_PORT,
    // M1-013 (historia) lee los consentimientos firmados.
    CONSENTIMIENTO_REPOSITORY_PORT,
  ],
})
export class ClinicaModule {}
