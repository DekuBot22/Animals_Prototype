// Feature M1-001
// Feature M1-002
// Feature M1-007
// Contexto `catalogos`: conecta cada puerto con su adaptador (regla 4) y cada caso de uso con sus
// puertos. Las features siguientes del contexto (M1-002, M1-007) agregan aquí su cableado.
import { Module } from '@nestjs/common';
import { ConsultarCatalogoDeServiciosService } from '../../application/services/catalogos/consultar-catalogo-de-servicios.service';
import { GestionarServiciosYPrecioBaseService } from '../../application/services/catalogos/gestionar-servicios-y-precio-base.service';
import { ConfigurarEspeciesYEsquemasDeVacunasService } from '../../application/services/catalogos/configurar-especies-y-esquemas-de-vacunas.service';
import { CONFIGURAR_ESPECIES_Y_ESQUEMAS_DE_VACUNAS_USE_CASE } from '../../domain/ports/in/catalogos/configurar-especies-y-esquemas-de-vacunas.use-case';
import { CONSULTAR_CATALOGO_DE_SERVICIOS_USE_CASE } from '../../domain/ports/in/catalogos/consultar-catalogo-de-servicios.use-case';
import { GESTIONAR_SERVICIOS_Y_PRECIO_BASE_USE_CASE } from '../../domain/ports/in/catalogos/gestionar-servicios-y-precio-base.use-case';
import { ESPECIE_REPOSITORY_PORT } from '../../domain/ports/out/catalogos/especie.repository.port';
import { ESQUEMA_DOSIS_REPOSITORY_PORT } from '../../domain/ports/out/catalogos/esquema-dosis.repository.port';
import { ESQUEMA_VACUNACION_REPOSITORY_PORT } from '../../domain/ports/out/catalogos/esquema-vacunacion.repository.port';
import { SERVICIO_PRECIO_HISTORIAL_REPOSITORY_PORT } from '../../domain/ports/out/catalogos/servicio-precio-historial.repository.port';
import { SERVICIO_REPOSITORY_PORT } from '../../domain/ports/out/catalogos/servicio.repository.port';
import { RAZA_REPOSITORY_PORT } from '../../domain/ports/out/catalogos/raza.repository.port';
import { GENERADOR_ID_PORT } from '../../domain/ports/out/generador-id.port';
import { TRANSACCION_PORT } from '../../domain/ports/out/transaccion.port';
import { ConsultarCatalogoDeServiciosController } from '../adapters/in/http/catalogos/consultar-catalogo-de-servicios.controller';
import { ConfigurarEspeciesYEsquemasDeVacunasController } from '../adapters/in/http/catalogos/configurar-especies-y-esquemas-de-vacunas.controller';
import { GestionarServiciosYPrecioBaseController } from '../adapters/in/http/catalogos/gestionar-servicios-y-precio-base.controller';
import { PrismaEspecieRepository } from '../adapters/out/persistence/catalogos/prisma-especie.repository';
import { PrismaEsquemaDosisRepository } from '../adapters/out/persistence/catalogos/prisma-esquema-dosis.repository';
import { PrismaEsquemaVacunacionRepository } from '../adapters/out/persistence/catalogos/prisma-esquema-vacunacion.repository';
import { PrismaRazaRepository } from '../adapters/out/persistence/catalogos/prisma-raza.repository';
import { PrismaServicioPrecioHistorialRepository } from '../adapters/out/persistence/catalogos/prisma-servicio-precio-historial.repository';
import { PrismaServicioRepository } from '../adapters/out/persistence/catalogos/prisma-servicio.repository';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { GeneradorIdCrypto } from '../adapters/out/sistema/generador-id-crypto';

@Module({
  controllers: [
    ConfigurarEspeciesYEsquemasDeVacunasController,
    GestionarServiciosYPrecioBaseController,
    ConsultarCatalogoDeServiciosController,
  ],
  providers: [
    // Puertos de salida
    { provide: GENERADOR_ID_PORT, useFactory: () => new GeneradorIdCrypto() },
    {
      provide: ESPECIE_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaEspecieRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: RAZA_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaRazaRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: ESQUEMA_VACUNACION_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaEsquemaVacunacionRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: ESQUEMA_DOSIS_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaEsquemaDosisRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: SERVICIO_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaServicioRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: SERVICIO_PRECIO_HISTORIAL_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaServicioPrecioHistorialRepository(prisma),
      inject: [PrismaService],
    },

    // Casos de uso (puertos de entrada)
    {
      provide: CONFIGURAR_ESPECIES_Y_ESQUEMAS_DE_VACUNAS_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof ConfigurarEspeciesYEsquemasDeVacunasService>
      ) => new ConfigurarEspeciesYEsquemasDeVacunasService(...dependencias),
      inject: [
        TRANSACCION_PORT,
        ESPECIE_REPOSITORY_PORT,
        RAZA_REPOSITORY_PORT,
        ESQUEMA_VACUNACION_REPOSITORY_PORT,
        ESQUEMA_DOSIS_REPOSITORY_PORT,
        GENERADOR_ID_PORT,
      ],
    },
    {
      provide: GESTIONAR_SERVICIOS_Y_PRECIO_BASE_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof GestionarServiciosYPrecioBaseService>
      ) => new GestionarServiciosYPrecioBaseService(...dependencias),
      inject: [
        TRANSACCION_PORT,
        SERVICIO_REPOSITORY_PORT,
        SERVICIO_PRECIO_HISTORIAL_REPOSITORY_PORT,
        GENERADOR_ID_PORT,
      ],
    },
    {
      provide: CONSULTAR_CATALOGO_DE_SERVICIOS_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof ConsultarCatalogoDeServiciosService>
      ) => new ConsultarCatalogoDeServiciosService(...dependencias),
      inject: [SERVICIO_REPOSITORY_PORT],
    },
  ],
  // Las features siguientes (M1-004 mascotas, M1-010 vacunas, M1-015 carnet) leen el catálogo.
  exports: [
    ESPECIE_REPOSITORY_PORT,
    RAZA_REPOSITORY_PORT,
    ESQUEMA_VACUNACION_REPOSITORY_PORT,
    ESQUEMA_DOSIS_REPOSITORY_PORT,
    // M1-007 (catálogo para M2), M1-010 y M1-009 leen los servicios y su precio.
    SERVICIO_REPOSITORY_PORT,
  ],
})
export class CatalogosModule {}
