// Feature M3-002
// Interpreta el control datetime-local en la zona de la clínica. Comprueba el
// desplazamiento en el instante resultante para detectar saltos de horario.
export function conOffsetLocal(local: string, zona: string): string | null {
  const base = Date.parse(local + ':00Z');
  if (!Number.isFinite(base)) return null;
  const formato = new Intl.DateTimeFormat('en-US', { timeZone: zona, timeZoneName: 'longOffset' });
  function offset(instante: number) {
    const nombre = formato.formatToParts(instante).find((p) => p.type === 'timeZoneName')?.value;
    return nombre === 'GMT' ? '+00:00' : nombre?.slice(3);
  }
  for (const referencia of [base - 86400000, base, base + 86400000]) {
    const desfase = offset(referencia);
    if (!desfase || !/^[+-]\d{2}:\d{2}(:\d{2})?$/.test(desfase)) continue;
    // ISO admite el desplazamiento en minutos. Si la zona histórica añade
    // segundos, enviamos el instante equivalente en UTC.
    const iso = local + ':00' + desfase.slice(0, 6);
    const segundos = Number(desfase.slice(7)) * (desfase.startsWith('-') ? -1 : 1);
    const instante = Date.parse(iso) - segundos * 1000;
    if (offset(instante) === desfase) return segundos ? new Date(instante).toISOString() : iso;
  }
  return null;
}
