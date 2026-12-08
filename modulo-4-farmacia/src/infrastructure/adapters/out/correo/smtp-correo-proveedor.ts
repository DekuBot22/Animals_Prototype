// Feature M4-012
import nodemailer from 'nodemailer';
import type {
  CorreoProveedor,
  MensajeDeOrden,
} from '../../../../domain/ports/out/compras/correo-proveedor.port';
import type { ConfiguracionSmtp } from '../../../config/entorno';

export class SmtpCorreoProveedor implements CorreoProveedor {
  constructor(
    private readonly transporte: Pick<nodemailer.Transporter, 'sendMail'>,
    private readonly remitente: string,
  ) {}

  static con(config: ConfiguracionSmtp): SmtpCorreoProveedor {
    const transporte = nodemailer.createTransport({
      host: config.host,
      port: config.puerto,
      secure: config.seguro,
      requireTLS: config.requiereTls,
      ...(config.credenciales
        ? { auth: { user: config.credenciales.usuario, pass: config.credenciales.clave } }
        : {}),
      connectionTimeout: 8_000,
      greetingTimeout: 8_000,
      socketTimeout: 15_000,
    });
    return new SmtpCorreoProveedor(transporte, config.remitente);
  }

  async enviar(mensaje: MensajeDeOrden): Promise<void> {
    const detalle = mensaje.items.map(
      ({ productoNombre, cantidad, costoEstimado }) =>
        `- ${productoNombre}: ${cantidad}${costoEstimado === null ? '' : ` (costo unitario estimado: ${costoEstimado})`}`,
    );
    const text = [
      `Para ${mensaje.proveedor}:`,
      '',
      `Orden de compra ${mensaje.numero}`,
      `Dirección de entrega: ${mensaje.direccionEntrega}`,
      '',
      'Productos solicitados:',
      ...detalle,
      ...(mensaje.observaciones ? ['', `Observaciones: ${mensaje.observaciones}`] : []),
    ].join('\n');
    await this.transporte.sendMail({
      from: this.remitente,
      to: { name: mensaje.proveedor, address: mensaje.destino },
      subject: `Orden de compra ${mensaje.numero}`,
      text,
    });
  }
}
