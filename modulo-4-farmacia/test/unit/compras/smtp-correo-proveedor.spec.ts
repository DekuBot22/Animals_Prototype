// Feature M4-012
import { SmtpCorreoProveedor } from '../../../src/infrastructure/adapters/out/correo/smtp-correo-proveedor';
import { configurarSmtpDeCompras } from '../../../src/infrastructure/config/entorno';

describe('correo de órdenes de compra', () => {
  it('prepara en español el destinatario, la dirección de entrega y el detalle del pedido', async () => {
    const sendMail = jest.fn().mockResolvedValue({});
    const correo = new SmtpCorreoProveedor({ sendMail }, 'farmacia@example.test');
    await correo.enviar({
      destino: 'pedidos@proveedor.example',
      numero: 'OC-000001',
      proveedor: 'Distribuidora del Caribe',
      direccionEntrega: 'Carrera 7 # 45-18, Bogotá',
      observaciones: 'Entregar en farmacia.',
      items: [{ productoNombre: 'Gasas', cantidad: '100.00', costoEstimado: '850.20' }],
    });
    expect(sendMail).toHaveBeenCalledWith({
      from: 'farmacia@example.test',
      to: { name: 'Distribuidora del Caribe', address: 'pedidos@proveedor.example' },
      subject: 'Orden de compra OC-000001',
      text: [
        'Para Distribuidora del Caribe:',
        '',
        'Orden de compra OC-000001',
        'Dirección de entrega: Carrera 7 # 45-18, Bogotá',
        '',
        'Productos solicitados:',
        '- Gasas: 100.00 (costo unitario estimado: 850.20)',
        '',
        'Observaciones: Entregar en farmacia.',
      ].join('\n'),
    });
  });

  it('usa los valores locales de Mailpit y valida el puerto configurado', () => {
    expect(configurarSmtpDeCompras({})).toEqual({
      host: '127.0.0.1',
      puerto: 1025,
      remitente: 'farmacia@example.test',
      seguro: false,
      requiereTls: false,
    });
    expect(() => configurarSmtpDeCompras({ FARMACIA_SMTP_PORT: '70000' })).toThrow(
      'FARMACIA_SMTP_PORT',
    );
  });
});
