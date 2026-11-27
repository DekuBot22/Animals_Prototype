// Feature M0-001
/** El correo se compara sin distinguir mayúsculas y sin espacios al inicio o al final. */
export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}
