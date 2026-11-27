// Feature BASE
// Única fuente de lo que cambia por módulo: código, servicio, puerto, eventos publicados,
// colas consumidas, clientes REST y tablas base. El resto del código es común a los cinco servicios.
import type { ConfiguracionModulo } from './modulo.config.tipos';

export const MODULO: ConfiguracionModulo = {
  codigo: 'M4',
  servicio: 'farmacia',
  codigoOrigen: 'FARMACIA',
  titulo: 'M4 · Farmacia e Inventario',
  puerto: 3004,
  puertoFrontend: 5174,
  baseDeDatos: 'farmacia',
  tablasBase: ['outbox_evento', 'evento_procesado', 'contador_consecutivo'],
  eventosPublicados: [
    { tipoEvento: 'PRODUCTOS_DISPENSADOS', routingKey: 'farmacia.productos.dispensados' },
  ],
  colasConsumidas: [
    {
      tipoEvento: 'ATENCION_FINALIZADA',
      feature: 'M4-007',
      cola: 'farmacia.atencion-finalizada',
      routingKey: 'pacientes.atencion.finalizada',
    },
    {
      tipoEvento: 'RECETA_EMITIDA',
      feature: 'M4-008',
      cola: 'farmacia.receta-emitida',
      routingKey: 'pacientes.receta.emitida',
    },
    {
      tipoEvento: 'VENTA_MOSTRADOR_REGISTRADA',
      feature: 'M4-010',
      cola: 'farmacia.venta-mostrador-registrada',
      routingKey: 'facturacion.venta-mostrador.registrada',
    },
  ],
  clientesRest: [],
  contextos: ['catalogo', 'inventario', 'dispensacion', 'compras'],
};
