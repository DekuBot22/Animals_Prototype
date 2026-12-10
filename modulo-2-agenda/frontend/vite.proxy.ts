// Feature BASE
// Reglas del proxy de desarrollo hacia el backend de M2.
//
// Las pantallas de administración (por ejemplo /admin/...) comparten prefijo con la API /admin/*.
// Una navegación del navegador (Accept: text/html, por ejemplo al recargar la página) debe servir
// la aplicación; las llamadas fetch de la app piden application/json y van al backend. No hay
// proxy de /auth: M2 no tiene login propio, el inicio de sesión único es de M0.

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
  };
}
