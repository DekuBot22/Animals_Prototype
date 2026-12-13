// Feature M2-017
import nodemailer from 'nodemailer';
import type { MensajeRecordatorio } from '../../../../domain/model/recordatorios/mensaje-recordatorio';
import type { CanalMensajeria } from '../../../../domain/ports/out/recordatorios/canal-mensajeria.port';
import type { ConfiguracionRecordatorios } from '../../../config/entorno';

export class SmtpCanalMensajeria implements CanalMensajeria {
  constructor(
    private readonly transporte: Pick<nodemailer.Transporter, 'sendMail'>,
    private readonly remitente: string,
  ) {}

  static con({ smtpUrl, remitente }: ConfiguracionRecordatorios): SmtpCanalMensajeria {
    const secure = smtpUrl.protocol === 'smtps:';
    const transporte = nodemailer.createTransport({
      host: smtpUrl.hostname.replace(/^\[|\]$/g, ''),
      port: Number(smtpUrl.port || (secure ? '465' : '25')),
      secure,
      ...(smtpUrl.username
        ? {
            auth: {
              user: decodeURIComponent(smtpUrl.username),
              pass: decodeURIComponent(smtpUrl.password),
            },
          }
        : {}),
      connectionTimeout: 8_000,
      greetingTimeout: 8_000,
      socketTimeout: 15_000,
    });
    return new SmtpCanalMensajeria(transporte, remitente);
  }

  async enviar({ destino, asunto, texto }: MensajeRecordatorio): Promise<void> {
    await this.transporte.sendMail({
      from: this.remitente,
      to: { name: '', address: destino },
      subject: asunto,
      text: texto,
    });
  }
}
