// Feature BASE
// Feature M3-013
// Única fuente de lo que cambia por módulo: código, servicio, puerto, eventos publicados,
// colas consumidas, clientes REST y tablas base. El resto del código es común a los cinco servicios.
import type { ConfiguracionModulo } from './modulo.config.tipos';

export const MODULO: ConfiguracionModulo = {
  codigo: 'M3',
  servicio: 'facturacion',
  codigoOrigen: 'FACTURACION',
  titulo: 'M3 · Facturación y Caja',
  puerto: 3003,
  puertoFrontend: 5173,
  baseDeDatos: 'facturacion',
  tablasBase: ['outbox_evento', 'evento_procesado'],
  eventosPublicados: [
    { tipoEvento: 'VENTA_MOSTRADOR_REGISTRADA', routingKey: 'facturacion.venta-mostrador.registrada' },
  ],
  colasConsumidas: [
    {
      tipoEvento: 'ALTA_REGISTRADA',
      feature: 'M3-005',
      cola: 'facturacion.alta-registrada',
      routingKey: 'agenda.alta.registrada',
    },
    {
      tipoEvento: 'ATENCION_FINALIZADA',
      feature: 'M3-004',
      cola: 'facturacion.atencion-finalizada',
      routingKey: 'pacientes.atencion.finalizada',
    },
    {
      tipoEvento: 'PRODUCTOS_DISPENSADOS',
      feature: 'M3-006',
      cola: 'facturacion.productos-dispensados',
      routingKey: 'farmacia.productos.dispensados',
    },
  ],
  clientesRest: [
    {
      modulo: 'M1',
      prefijoEnv: 'PACIENTES',
      baseUrlLocal: 'http://localhost:3001',
      codigoNoDisponible: 'PACIENTES_NO_DISPONIBLE',
    },
    {
      modulo: 'M4',
      prefijoEnv: 'FARMACIA',
      baseUrlLocal: 'http://localhost:3004',
      codigoNoDisponible: 'FARMACIA_NO_DISPONIBLE',
    },
  ],
  contextos: ['configuracion', 'cargos', 'facturas', 'caja'],
};

export const SMTP_URL_LOCAL = 'smtp://localhost:1025';
