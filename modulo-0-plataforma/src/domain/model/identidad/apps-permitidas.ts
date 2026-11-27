// Feature M0-001
// BR-002: la lista de apps a las que M0 puede devolver al usuario la define la configuración
// (`APPS_PERMITIDAS`). Una URL de retorno vale solo si su origen (esquema, host y puerto) está en
// la lista; no se compara por prefijo de texto.
export class AppsPermitidas {
  private readonly origenes: Set<string>;

  constructor(urls: readonly string[]) {
    this.origenes = new Set(
      urls.map((url) => AppsPermitidas.origenDe(url)).filter((o): o is string => o !== null),
    );
  }

  private static origenDe(valor: string): string | null {
    try {
      const url = new URL(valor);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      return url.origin;
    } catch {
      return null;
    }
  }

  permite(volverA: string): boolean {
    const origen = AppsPermitidas.origenDe(volverA);
    if (origen === null || !this.origenes.has(origen)) return false;
    const url = new URL(volverA);
    // Sin credenciales incrustadas en la URL (`http://app@otro-sitio`).
    return url.username === '' && url.password === '';
  }
}
