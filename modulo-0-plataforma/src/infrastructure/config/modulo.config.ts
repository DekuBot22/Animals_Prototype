// Feature BASE
// Única fuente de lo que cambia por módulo: código, servicio, puerto, eventos publicados,
// colas consumidas, clientes REST y tablas base. El resto del código es común a los cinco servicios.
import type { ConfiguracionModulo } from './modulo.config.tipos';

export const MODULO: ConfiguracionModulo = {
  codigo: 'M0',
  servicio: 'plataforma',
  codigoOrigen: 'PLATAFORMA',
  titulo: 'M0 · Plataforma (núcleo SaaS)',
  puerto: 3000,
  puertoFrontend: 5170,
  baseDeDatos: 'plataforma',
  tablasBase: [],
  eventosPublicados: [],
  colasConsumidas: [],
  clientesRest: [],
  contextos: ['identidad', 'clinicas', 'usuarios'],
};
