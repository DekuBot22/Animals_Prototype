// Feature M2-017
import type { OrigenRecordatorio } from './elegibilidad-recordatorio';

export interface DatosCorreoRecordatorio {
  clinica: string | null;
  sede: string | null;
  direccion: string | null;
  telefono: string | null;
}

export interface MensajeRecordatorio {
  destino: string;
  asunto: string;
  texto: string;
}

export function crearMensajeRecordatorio(
  origen: OrigenRecordatorio,
  datos: DatosCorreoRecordatorio,
  destino: string,
): MensajeRecordatorio {
  const clinica = datos.clinica?.trim() || 'su clínica veterinaria';
  const esCita = origen.tipo === 'CITA';
  const asunto = esCita
    ? `Recordatorio de la cita de ${origen.mascota}`
    : `Próxima vacuna de ${origen.mascota}`;
  const campos: [string, string | null][] = esCita
    ? [
        [
          'Fecha y hora local',
          new Intl.DateTimeFormat('es-CO', {
            timeZone: origen.zonaHoraria,
            dateStyle: 'long',
            timeStyle: 'short',
            hourCycle: 'h23',
          }).format(origen.programadoPara),
        ],
        ['Servicio', origen.servicio],
        ['Veterinario', origen.veterinario],
      ]
    : [
        ['Vacuna', origen.vacuna],
        // fechaSugerida es una fecha de calendario, ya expresada en el día local del aviso.
        [
          'Fecha sugerida',
          new Intl.DateTimeFormat('es-CO', {
            timeZone: 'UTC',
            dateStyle: 'long',
          }).format(Date.parse(`${origen.fechaSugerida}T00:00:00Z`)),
        ],
      ];
  campos.push(['Sede', datos.sede], ['Dirección', datos.direccion]);
  if (!esCita) campos.push(['Teléfono de la sede', datos.telefono]);
  const texto = [
    `Recordatorio de ${clinica}.`,
    '',
    `Mascota: ${origen.mascota}`,
    ...campos.flatMap(([etiqueta, valor]) => (valor?.trim() ? [`${etiqueta}: ${valor}`] : [])),
  ].join('\n');
  return { asunto, destino, texto };
}
