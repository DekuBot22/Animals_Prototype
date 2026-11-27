// Feature BASE
// Lee los archivos de src/ y sus imports (como las pruebas de arquitectura de HOSPITUA: sin
// dependencias nuevas).
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

export const RAIZ = resolve(__dirname, '../..');

export interface Fuente {
  /** Ruta relativa a la raíz, con "/". */
  ruta: string;
  /** Módulos importados: los relativos se resuelven a rutas de la raíz sin extensión. */
  imports: string[];
  texto: string;
}

const IMPORT =
  /(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;

export function aPosix(ruta: string): string {
  return ruta.split(sep).join('/');
}

export function listar(directorio: string, extensiones: string[]): string[] {
  return readdirSync(directorio, { withFileTypes: true }).flatMap((entrada) => {
    const completa = join(directorio, entrada.name);
    if (entrada.isDirectory())
      return entrada.name === 'node_modules' ? [] : listar(completa, extensiones);
    return extensiones.some((e) => entrada.name.endsWith(e)) ? [completa] : [];
  });
}

export function leerFuentes(subcarpeta: string, extensiones = ['.ts']): Fuente[] {
  return listar(join(RAIZ, subcarpeta), extensiones).map((archivo) => {
    const texto = readFileSync(archivo, 'utf8');
    const imports = [...texto.matchAll(IMPORT)]
      .map((m) => m[1] ?? m[2] ?? m[3] ?? m[4])
      .map((especificador) =>
        especificador.startsWith('.')
          ? aPosix(relative(RAIZ, resolve(dirname(archivo), especificador)))
          : especificador,
      );
    return { ruta: aPosix(relative(RAIZ, archivo)), imports, texto };
  });
}

/** Quita comentarios para buscar código real. */
export function sinComentarios(texto: string): string {
  return texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}
