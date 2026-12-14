// Feature M0-005
// Sede activa del usuario (barra de sede): la que va en `X-Sede-Id` de las operaciones de una
// sede de los otros módulos. Se guarda en sessionStorage, como la sesión, y se borra al cerrarla.

const CLAVE = 'vet.m0.sedeActiva';

export function leerSedeActiva(): string | null {
  try {
    return sessionStorage.getItem(CLAVE);
  } catch {
    return null;
  }
}

export function guardarSedeActiva(sedeId: string | null): void {
  try {
    if (sedeId) sessionStorage.setItem(CLAVE, sedeId);
    else sessionStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento: la sede activa vive solo mientras la pantalla esté abierta.
  }
}

/**
 * Las sedes que el usuario puede elegir: las activas de la clínica que están entre las suyas (el
 * claim `sedes` del token; `SedeGuard` rechaza cualquier otra en `X-Sede-Id`).
 */
export function sedesElegibles<T extends { sedeId: string }>(
  activasDeLaClinica: T[],
  sedesDelUsuario: string[],
): T[] {
  return activasDeLaClinica.filter((s) => sedesDelUsuario.includes(s.sedeId));
}

/** La guardada si sigue siendo elegible; si no, la primera; si no hay ninguna, nulo. */
export function sedeInicial(
  elegibles: Array<{ sedeId: string }>,
  guardada: string | null,
): string | null {
  if (guardada && elegibles.some((s) => s.sedeId === guardada)) return guardada;
  return elegibles[0]?.sedeId ?? null;
}
