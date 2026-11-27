// Feature BASE
// Health (`/health`): base de datos y RabbitMQ.
import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import {
  SaludController,
  SONDAS_SALUD,
  SondaIndicador,
  type SondaSalud,
} from '../adapters/in/http/salud/salud.controller';
import { ConexionRabbit } from '../adapters/out/messaging/conexion-rabbit';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { MensajeriaModule } from './mensajeria.module';
import { PersistenciaModule } from './persistencia.module';

@Module({
  imports: [TerminusModule, PersistenciaModule, MensajeriaModule],
  controllers: [SaludController],
  providers: [
    SondaIndicador,
    {
      provide: SONDAS_SALUD,
      useFactory: (prisma: PrismaService, rabbit: ConexionRabbit): SondaSalud[] => [
        {
          nombre: 'base_de_datos',
          comprobar: async () => {
            await Promise.race([
              prisma.$queryRaw`SELECT 1`,
              new Promise((_, rechazar) =>
                setTimeout(() => rechazar(new Error('Sin respuesta en 2 s')), 2_000).unref(),
              ),
            ]);
            return 'ok';
          },
        },
        {
          nombre: 'rabbitmq',
          comprobar: async () => {
            if (rabbit.estaDesactivada()) return 'desactivada';
            if (!rabbit.estaConectada()) throw new Error('Sin conexión con RabbitMQ');
            return 'ok';
          },
        },
      ],
      inject: [PrismaService, ConexionRabbit],
    },
  ],
})
export class SaludModule {}
