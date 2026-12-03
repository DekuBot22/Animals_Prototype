// Feature M1-011
// El vencimiento de la receta es un día de calendario (`2026-12-31`), no un instante: se muestra tal
// cual, sin pasarlo por ninguna zona horaria (que podría correrlo un día).
export function fechaDeCalendario(dia: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
}
