// Feature M3-013
// Feature M3-014
import nodemailer from 'nodemailer';
import type { ContenidoDocumento } from '../../../../domain/model/facturas/transmision';
import type { CorreoFactura } from '../../../../domain/ports/out/facturas/proveedor-factura-electronica.port';
import type { ConfiguracionTransmision } from '../../../config/entorno';

function escapar(valor: string) {
  return valor.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}
export class SmtpCorreoFactura implements CorreoFactura {
  constructor(
    private readonly transporte: Pick<nodemailer.Transporter, 'sendMail'>,
    private readonly remitente: string,
  ) {}

  static con({ smtpUrl, remitente }: ConfiguracionTransmision): SmtpCorreoFactura {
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
    return new SmtpCorreoFactura(transporte, remitente);
  }

  async enviar(destino: string, f: ContenidoDocumento) {
    // Una nota crédito (M3-014) trae el número de la factura que anula y lleva CUDE, no CUFE.
    const nota = f.facturaAnulada !== undefined;
    const asunto = (nota ? 'Nota crédito ' : 'Factura ') + f.numero;
    const filas = [
      asunto,
      ...(nota ? ['Anula la factura ' + f.facturaAnulada] : []),
      'Fecha de emisión ' + f.emitidaEn,
      'Emisor ' +
        f.emisor.razonSocial +
        ' · NIT ' +
        f.emisor.nit +
        '-' +
        f.emisor.digitoVerificacion,
      'Adquiriente ' +
        f.adquiriente.nombre +
        ' · ' +
        f.adquiriente.tipoDocumento +
        ' ' +
        f.adquiriente.numeroDocumento,
      ...f.lineas.map(
        (l) =>
          l.descripcion +
          ' · ' +
          l.cantidad +
          ' × ' +
          l.precioUnitario +
          ' · Recargo ' +
          (l.recargoValor ?? '0.00') +
          ' · Impuesto ' +
          l.valorImpuesto +
          ' · Total ' +
          l.totalLinea,
      ),
      'Subtotal ' + f.subtotal,
      'Recargos ' + f.totalRecargos,
      'Impuestos ' + f.totalImpuestos,
      'Total ' + f.total,
      (nota ? 'CUDE ' : 'CUFE ') + f.cufe,
    ];
    await this.transporte.sendMail({
      from: this.remitente,
      to: { name: '', address: destino },
      subject: asunto,
      text: filas.join('\n'),
      html: filas.map((fila) => '<p>' + escapar(fila) + '</p>').join(''),
    });
  }
}
