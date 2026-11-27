// Feature M0-001
// Feature M0-002
// Validaciones del formulario con las mismas reglas que describen las specs. El backend manda:
// estas reglas solo evitan viajes inútiles y marcan el campo antes de enviar.

export const MENSAJE_CONTRASENA_DEBIL =
  'La contraseña debe tener al menos 10 caracteres, una letra y un número.';

// FR-006 de M0-001: 10 caracteres, al menos una letra y un número. Se cuenta igual que el backend
// (`ContrasenaPolicy`): caracteres Unicode, no unidades UTF-16, y cualquier dígito decimal.
export function validarContrasenaNueva(valor: string): string | null {
  return [...valor].length >= 10 && /\p{L}/u.test(valor) && /\p{Nd}/u.test(valor)
    ? null
    : MENSAJE_CONTRASENA_DEBIL;
}

export function esCorreoValido(valor: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim());
}

// Misma regla que el backend (`ZonaHoraria`, M0-002): una zona de la lista IANA del navegador o UTC,
// escrita tal cual (America/Bogota sí; america/bogota no).
export function esZonaHorariaValida(valor: string): boolean {
  if (!valor.trim() || /\s/.test(valor)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: valor.trim() });
  } catch {
    return false;
  }
  return valor === 'UTC' || zonasHorarias().includes(valor);
}

const ZONAS_BASICAS = [
  'America/Bogota',
  'America/Lima',
  'America/Mexico_City',
  'America/Caracas',
  'America/Santiago',
  'America/Buenos_Aires',
  'America/Sao_Paulo',
  'America/New_York',
  'Europe/Madrid',
  'UTC',
];

// Zonas IANA para la lista de sugerencias del campo.
export function zonasHorarias(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (clave: string) => string[] };
  try {
    const zonas = intl.supportedValuesOf?.('timeZone');
    if (zonas && zonas.length > 0) return zonas;
  } catch {
    // Entorno sin soporte: se usan las zonas básicas.
  }
  return ZONAS_BASICAS;
}

export function aTextoOpcional(valor: string): string | undefined {
  const limpio = valor.trim();
  return limpio ? limpio : undefined;
}
