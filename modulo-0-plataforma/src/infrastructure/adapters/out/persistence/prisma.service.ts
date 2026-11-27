// Feature BASE
// Feature M0-001
// Cliente Prisma del servicio. La conexión es perezosa: si PostgreSQL no está al arrancar, el
// servicio sube igual y `/health` lo reporta; la primera consulta reintenta la conexión.
import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { ENTORNO, type Entorno } from '../../../config/entorno';
import { BUSQUEDAS_SIN_CLINICA, crearVerificadorFiltroClinica } from './verificador-filtro-clinica';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(
    @Inject(ENTORNO) entorno: Entorno,
    @Optional() @Inject(BUSQUEDAS_SIN_CLINICA) exentas: readonly string[] = [],
  ) {
    super({ datasources: { db: { url: entorno.databaseUrl } } });
    // Verificación de pruebas: toda consulta a un modelo con `clinica_id` debe filtrar por él.
    if (process.env.VERIFICAR_FILTRO_CLINICA === 'true') {
      const modelos = Prisma.dmmf.datamodel.models
        .filter((m) => m.fields.some((f) => f.name === 'clinicaId'))
        .map((m) => m.name);
      this.$use(crearVerificadorFiltroClinica(modelos, exentas) as unknown as Prisma.Middleware);
    }
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
    } catch (error) {
      this.logger.error(`No se pudo conectar a PostgreSQL al arrancar: ${String(error)}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
