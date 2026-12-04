// Feature BASE
// Feature M4-004
// Sede activa del usuario (barra de sede): la que va en `X-Sede-Id` de las operaciones de una
// sede. Se guarda en sessionStorage, como la sesión, y se borra al cerrarla.

import { useSyncExternalStore } from 'react';

const CLAVE = 'vet.m4.sedeActiva';

// Feature M4-004: quien quiera enterarse del cambio de sede (las pantallas con datos de una sede) se
// suscribe aquí; no hace falta recargar la página ni remontar el layout.
type Oyente = () => void;
const oyentes = new Set<Oyente>();

/** Avisa cada vez que cambia la sede activa guardada. Devuelve la función para dejar de escuchar. */
export function suscribirSedeActiva(oyente: Oyente): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

/** La sede activa como estado de React: la pantalla se vuelve a renderizar cuando cambia. */
export function useSedeActiva(): string | null {
  return useSyncExternalStore(suscribirSedeActiva, leerSedeActiva, () => null);
}

export function leerSedeActiva(): string | null {
  try {
    return sessionStorage.getItem(CLAVE);
  } catch {
    return null;
  }
}

export function guardarSedeActiva(sedeId: string | null): void {
  const anterior = leerSedeActiva();
  try {
    if (sedeId) sessionStorage.setItem(CLAVE, sedeId);
    else sessionStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento: la sede activa vive solo mientras la pantalla esté abierta.
  }
  if (leerSedeActiva() !== anterior) oyentes.forEach((oyente) => oyente());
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
