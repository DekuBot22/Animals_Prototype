// Feature BASE
// Feature M2-012
// Única fuente de lo que cambia por módulo: código, servicio, puerto, eventos publicados,
// colas consumidas, clientes REST y tablas base. El resto del código es común a los cinco servicios.
import type { ConfiguracionModulo } from './modulo.config.tipos';

export const AGENDA_FRONT_URL_LOCAL = 'http://localhost:5172';

export const MODULO: ConfiguracionModulo = {
  codigo: 'M1',
  servicio: 'pacientes',
  codigoOrigen: 'PACIENTES',
  titulo: 'M1 · Pacientes e Historia Clínica',
  puerto: 3001,
  puertoFrontend: 5171,
  baseDeDatos: 'pacientes',
  tablasBase: ['contador_consecutivo', 'outbox_evento'],
  eventosPublicados: [
    { tipoEvento: 'ATENCION_FINALIZADA', routingKey: 'pacientes.atencion.finalizada' },
    { tipoEvento: 'MASCOTA_INACTIVADA', routingKey: 'pacientes.mascota.inactivada' },
    { tipoEvento: 'RECETA_EMITIDA', routingKey: 'pacientes.receta.emitida' },
    { tipoEvento: 'TUTOR_ACTUALIZADO', routingKey: 'pacientes.tutor.actualizado' },
    { tipoEvento: 'VACUNA_APLICADA', routingKey: 'pacientes.vacuna.aplicada' },
  ],
  colasConsumidas: [],
  clientesRest: [
    {
      modulo: 'M4',
      prefijoEnv: 'FARMACIA',
      baseUrlLocal: 'http://localhost:3004',
      codigoNoDisponible: 'FARMACIA_NO_DISPONIBLE',
    },
  ],
  contextos: ['catalogos', 'registro', 'clinica'],
};
