// Feature M0-001
// Reglas del proxy de desarrollo hacia el backend de M0.
//
// Las pantallas /admin/clinicas (M0-002) comparten prefijo con la API /admin/*. Una
// navegación del navegador (Accept: text/html, por ejemplo al recargar la página) debe
// servir la aplicación; las llamadas fetch de la app piden application/json y van al backend.
// /auth/autorizar, en cambio, es una navegación que SÍ debe llegar al backend (responde 302),
// por eso /auth no lleva bypass.

export interface PeticionProxy {
  headers: { accept?: string | string[] };
}

export function servirAppEnNavegacion(req: PeticionProxy): string | undefined {
  const accept = req.headers.accept;
  const valor = Array.isArray(accept) ? accept.join(',') : (accept ?? '');
  return valor.includes('text/html') ? '/index.html' : undefined;
}

export function crearProxy(backend: string) {
  return {
    '/api': { target: backend, changeOrigin: true },
    '/admin': { target: backend, changeOrigin: true, bypass: servirAppEnNavegacion },
    '/auth': { target: backend, changeOrigin: true },
  };
}
