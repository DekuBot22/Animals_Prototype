// Feature BASE
// Feature M2-009
// Feature M2-017
// Única fuente de lo que cambia por módulo: código, servicio, puerto, eventos publicados,
// colas consumidas, clientes REST y tablas base. El resto del código es común a los cinco servicios.
import type { ConfiguracionModulo } from './modulo.config.tipos';

export const PACIENTES_FRONT_URL_LOCAL = 'http://localhost:5171';
export const SMTP_URL_LOCAL = 'smtp://localhost:1025';

export const MODULO: ConfiguracionModulo = {
  codigo: 'M2',
  servicio: 'agenda',
  codigoOrigen: 'AGENDA',
  titulo: 'M2 · Agenda y Hospitalización',
  puerto: 3002,
  puertoFrontend: 5172,
  baseDeDatos: 'agenda',
  tablasBase: ['outbox_evento', 'evento_procesado'],
  eventosPublicados: [
    { tipoEvento: 'ALTA_REGISTRADA', routingKey: 'agenda.alta.registrada' },
  ],
  colasConsumidas: [
    {
      tipoEvento: 'ATENCION_FINALIZADA',
      feature: 'M2-010',
      cola: 'agenda.atencion-finalizada',
      routingKey: 'pacientes.atencion.finalizada',
    },
    {
      tipoEvento: 'MASCOTA_INACTIVADA',
      feature: 'M2-011',
      cola: 'agenda.mascota-inactivada',
      routingKey: 'pacientes.mascota.inactivada',
    },
    {
      tipoEvento: 'TUTOR_ACTUALIZADO',
      feature: 'M2-018',
      cola: 'agenda.tutor-actualizado',
      routingKey: 'pacientes.tutor.actualizado',
    },
    {
      tipoEvento: 'VACUNA_APLICADA',
      feature: 'M2-016',
      cola: 'agenda.vacuna-aplicada',
      routingKey: 'pacientes.vacuna.aplicada',
    },
  ],
  clientesRest: [
    {
      modulo: 'M0',
      prefijoEnv: 'PLATAFORMA',
      baseUrlLocal: 'http://localhost:3000',
      codigoNoDisponible: 'PLATAFORMA_NO_DISPONIBLE',
    },
    {
      modulo: 'M1',
      prefijoEnv: 'PACIENTES',
      baseUrlLocal: 'http://localhost:3001',
      codigoNoDisponible: 'PACIENTES_NO_DISPONIBLE',
    },
  ],
  contextos: ['horarios', 'citas', 'hospitalizacion', 'recordatorios'],
};
