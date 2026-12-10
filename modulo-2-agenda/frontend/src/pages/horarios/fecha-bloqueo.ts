// Feature M2-001
/** Convierte el valor de datetime-local a un instante de la clínica. Si la hora se repite, usa la primera. */
export function fechaBloqueo(valor: string, zona: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(valor)) return null;
  const utc = Date.parse(`${valor}:00Z`);
  if (!Number.isFinite(utc)) return null;
  const formato = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  });
  const offsets = new Set([-1, 0, 1].map((dia) => desplazamiento(formato, utc + dia * 86_400_000)));
  const candidatos = [...offsets]
    .map((offset) => utc - offset * 60_000)
    .filter((candidato) => {
      const partes = Object.fromEntries(
        formato.formatToParts(candidato).map(({ type, value }) => [type, value]),
      );
      return (
        `${partes.year}-${partes.month}-${partes.day}T${partes.hour}:${partes.minute}` === valor
      );
    })
    .sort((a, b) => a - b);
  return candidatos.length > 0 ? new Date(candidatos[0]).toISOString() : null;
}

function desplazamiento(formato: Intl.DateTimeFormat, instante: number): number {
  const etiqueta = formato
    .formatToParts(instante)
    .find((parte) => parte.type === 'timeZoneName')?.value;
  const coincidencia = /^GMT([+-])(\d{2}):(\d{2})$/.exec(etiqueta ?? '');
  if (!coincidencia) return 0;
  const minutos = Number(coincidencia[2]) * 60 + Number(coincidencia[3]);
  return coincidencia[1] === '-' ? -minutos : minutos;
}
