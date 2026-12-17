// Feature M4-012
import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import { SmtpCorreoProveedor } from '../../../src/infrastructure/adapters/out/correo/smtp-correo-proveedor';
import { configurarSmtpDeCompras } from '../../../src/infrastructure/config/entorno';

const smtpUrl = process.env.TEST_SMTP_URL ?? '';
const mailpitUrl = process.env.TEST_MAILPIT_URL ?? '';
const conMailpit = smtpUrl && mailpitUrl ? describe : describe.skip;

async function leerCorreo(destino: string) {
  const url = new URL('/api/v1/search', mailpitUrl);
  url.searchParams.set('query', 'to:' + destino);
  const limite = performance.now() + 10_000;
  while (performance.now() < limite) {
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(5000) });
    expect(respuesta.status).toBe(200);
    const { messages } = (await respuesta.json()) as { messages: { ID: string }[] };
    if (messages.length === 0) {
      await esperar(100);
      continue;
    }
    expect(messages).toHaveLength(1);
    const detalle = await fetch(new URL('/api/v1/message/' + messages[0].ID, mailpitUrl), {
      signal: AbortSignal.timeout(5000),
    });
    expect(detalle.status).toBe(200);
    return (await detalle.json()) as {
      From: { Address: string };
      To: { Address: string; Name: string }[];
      Subject: string;
      Text: string;
      Attachments: unknown[] | null;
    };
  }
  throw new Error('La orden de compra no apareció en Mailpit');
}

conMailpit('Correo al proveedor por SMTP', () => {
  it('T022: entrega al proveedor la orden en español con el detalle en el cuerpo', async () => {
    const url = new URL(smtpUrl);
    const config = configurarSmtpDeCompras({
      FARMACIA_SMTP_HOST: url.hostname,
      FARMACIA_SMTP_PORT: url.port,
      FARMACIA_SMTP_SEGURO: String(url.protocol === 'smtps:'),
      FARMACIA_SMTP_USUARIO: decodeURIComponent(url.username),
      FARMACIA_SMTP_CLAVE: decodeURIComponent(url.password),
      FARMACIA_SMTP_REMITENTE: 'compras@example.test',
    });
    const destino = `pedidos-${randomUUID()}@example.test`;
    await SmtpCorreoProveedor.con(config).enviar({
      destino,
      proveedor: 'Distribuidora del Caribe',
      numero: 'OC-000001',
      direccionEntrega: 'Carrera 7 # 45-18, Bogotá',
      observaciones: 'Entregar en farmacia.',
      items: [
        { productoNombre: 'Gasas', cantidad: '100.00', costoEstimado: '850.20' },
        { productoNombre: 'Algodón', cantidad: '3.00', costoEstimado: null },
      ],
    });
    const mensaje = await leerCorreo(destino);
    expect(mensaje.From.Address).toBe(config.remitente);
    expect(mensaje.To).toMatchObject([{ Address: destino, Name: 'Distribuidora del Caribe' }]);
    expect(mensaje.Subject).toBe('Orden de compra OC-000001');
    expect(mensaje.Text.replace(/\r\n/g, '\n').trimEnd()).toBe(
      [
        'Para Distribuidora del Caribe:',
        '',
        'Orden de compra OC-000001',
        'Dirección de entrega: Carrera 7 # 45-18, Bogotá',
        '',
        'Productos solicitados:',
        '- Gasas: 100.00 (costo unitario estimado: 850.20)',
        '- Algodón: 3.00',
        '',
        'Observaciones: Entregar en farmacia.',
      ].join('\n'),
    );
    // El adaptador envía texto plano sin adjunto.
    expect(mensaje.Attachments ?? []).toHaveLength(0);
  }, 45_000);
});
