// Feature M2-017
import { Logger } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import {
  CRON_RECORDATORIOS,
  EnviarRecordatoriosJob,
} from '../../../src/infrastructure/adapters/in/scheduler/recordatorios/enviar-recordatorios.job';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { configurarRecordatorios } from '../../../src/infrastructure/config/entorno';
import { barrera } from '../../support/bloqueos-postgres';

describe('M2-017: programación de recordatorios', () => {
  it.each(['false', 'true'])(
    'RECORDATORIOS_ACTIVOS=%s controla el registro del cron',
    async (activos) => {
      const env = jest.replaceProperty(process, 'env', {
        ...process.env,
        RECORDATORIOS_ACTIVOS: activos,
        DATABASE_URL: 'postgresql://u:p@localhost:5432/x',
        RABBITMQ_URL: '',
        PLATAFORMA_PUBLIC_KEY_PEM: undefined,
        PLATAFORMA_JWKS_URL: 'http://localhost:3000/.well-known/jwks.json',
        PLATAFORMA_BASE_URL: 'http://localhost:3000',
        PACIENTES_BASE_URL: 'http://localhost:3001',
      });
      try {
        const { AppModule } = await import('../../../src/app.module');
        const app = await Test.createTestingModule({ imports: [AppModule] })
          .overrideProvider(PrismaService)
          .useValue({})
          .compile();
        try {
          await app.init();
          const registro = app.get(SchedulerRegistry).getCronJobs();
          expect(registro.has(CRON_RECORDATORIOS)).toBe(activos === 'true');
          if (activos === 'true') {
            expect(registro.get(CRON_RECORDATORIOS)?.cronTime.source).toBe('*/15 * * * *');
          }
        } finally {
          await app.close();
        }
      } finally {
        env.restore();
      }
    },
  );

  it('salta la corrida superpuesta y permite la siguiente', async () => {
    const enCurso = barrera();
    const ejecutar = jest
      .fn()
      .mockResolvedValue({ mensajesFallidos: 0 })
      .mockImplementationOnce(async () => {
        await enCurso.continuar;
        return { mensajesFallidos: 0 };
      });
    const job = new EnviarRecordatoriosJob({ ejecutar });
    const primera = job.ejecutar();
    try {
      await job.ejecutar();
      expect(ejecutar).toHaveBeenCalledTimes(1);
    } finally {
      enCurso.liberar();
      await primera;
    }
    await job.ejecutar();
    expect(ejecutar).toHaveBeenCalledTimes(2);
  });

  it('registra un fallo sin datos personales y libera la corrida', async () => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const ejecutar = jest
      .fn()
      .mockResolvedValue({ mensajesFallidos: 0 })
      .mockRejectedValueOnce(new Error('correo-privado@example.test'));
    const job = new EnviarRecordatoriosJob({ ejecutar });
    try {
      await expect(job.ejecutar()).resolves.toBeUndefined();
      expect(log.mock.calls).toEqual([['Falló el proceso de envío de recordatorios.']]);
      await job.ejecutar();
      expect(ejecutar).toHaveBeenCalledTimes(2);
    } finally {
      log.mockRestore();
    }
  });

  it('registra un solo log fijo con el total y la clase del primer error de mensaje', async () => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const ejecutar = jest.fn().mockResolvedValue({
      mensajesFallidos: 2,
      primerError: 'RangeError',
      mensaje: 'correo-privado@example.test',
      referenciaId: 'origen-privado',
    });
    try {
      await new EnviarRecordatoriosJob({ ejecutar }).ejecutar();
      expect(log.mock.calls).toEqual([
        [
          {
            mensaje: 'Fallaron mensajes durante el envío de recordatorios.',
            mensajesFallidos: 2,
            primerError: 'RangeError',
          },
        ],
      ]);
    } finally {
      log.mockRestore();
    }
  });

  it('usa Mailpit por defecto y rechaza una URL inválida sin mostrar credenciales', () => {
    expect(configurarRecordatorios({})).toEqual({
      smtpUrl: new URL('smtp://localhost:1025'),
      remitente: 'agenda@example.test',
      activos: true,
    });
    expect(() =>
      configurarRecordatorios({ SMTP_URL: 'https://usuario:clave@example.test' }),
    ).toThrow('SMTP_URL debe ser una URL smtp:// o smtps:// válida');
  });
});
