// Feature M1-008
// Lee el contrato de S-M4-01 de `docs/contratos-integracion.md` (raíz del monorrepo, que manda
// sobre la copia del módulo) para que las pruebas del cliente comparen contra el documento y no
// contra una copia en el código: si el contrato cambia, la prueba falla.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RAIZ } from './fuentes';

export const RUTA_CONTRATO_RAIZ = join(RAIZ, '..', 'docs', 'contratos-integracion.md');
export const RUTA_CONTRATO_MODULO = join(
  RAIZ,
  'features/008-consultar-productos-y-existencias-m4/2-technical/contracts/S-M4-01-consultar-productos-y-existencias.md',
);
export const LISTA = 'GET /api/productos';
export const DETALLE = 'GET /api/productos/{productoId}';

export interface ContratoEndpoint {
  roles: string[];
  parametros: string;
  /** Campo (`items[].codigo`, o `codigo` en el detalle) → tipo escrito en el contrato. */
  campos: Map<string, string>;
  errores: Map<string, { http: number; codigoError: string; cuando: string }>;
}

export interface ContratoS_M4_01 {
  cabeceras: string;
  endpoints: Map<string, ContratoEndpoint>;
  /** Filas de «Traducción en el cliente»: respuesta del proveedor → qué hace el consumidor. */
  traduccion: Array<{ proveedor: string; consumidor: string }>;
}

export function seccionDelServicio(texto: string): string {
  // En el documento común es un encabezado `###`; en la copia del módulo, un `##`.
  const encabezado = /^(#{2,3}) `S-M4-01` Consultar productos y existencias$/m.exec(texto);
  if (!encabezado) throw new Error('El contrato S-M4-01 no está en el documento');
  const inicio = encabezado.index;
  const nivel = encabezado[1].length;
  const resto = texto.slice(inicio + encabezado[0].length);
  const fin = resto.search(new RegExp(`\\n#{2,${nivel}} (?!#)`));
  return texto.slice(inicio, fin >= 0 ? inicio + encabezado[0].length + fin : texto.length);
}

export function leerContrato(texto: string): ContratoS_M4_01 {
  const seccion = seccionDelServicio(texto);
  const endpoints = new Map<string, ContratoEndpoint>();
  for (const bloque of seccion.split(/\n#{3,4} (?=`GET )/).slice(1)) {
    const titulo = bloque.split('\n', 1)[0].replace(/`/g, '').trim();
    const endpoint: ContratoEndpoint = {
      roles: [...(/- \*\*Roles\*\*: (.+)/.exec(bloque)?.[1] ?? '').matchAll(/`([^`]+)`/g)].map(
        (m) => m[1],
      ),
      parametros: /- \*\*Parámetros\*\*: (.+)/.exec(bloque)?.[1] ?? '',
      campos: new Map(),
      errores: new Map(),
    };
    const [respuesta, errores] = bloque.split('**Errores**');
    for (const fila of respuesta.split('\n')) {
      const m = /^\| ([\w[\]., ]+) \| (.+?) \|$/.exec(fila);
      if (m && m[1] !== 'Campo')
        endpoint.campos.set(m[1].trim(), m[2].replace(/\\\|/g, '|').trim());
    }
    for (const fila of (errores ?? '').split('\n')) {
      const m = /^\| (\d{3}) \| `(\w+)` \| (.+) \|$/.exec(fila);
      if (m)
        endpoint.errores.set(`${m[1]} ${m[2]}`, {
          http: Number(m[1]),
          codigoError: m[2],
          cuando: m[3].trim(),
        });
    }
    endpoints.set(titulo, endpoint);
  }
  // «(mismos campos de un item)»: el detalle trae los campos de `items[]` sin el prefijo.
  const lista = endpoints.get(LISTA);
  const detalle = endpoints.get(DETALLE);
  if (lista && detalle && detalle.campos.size <= 1 && /mismos campos de un item/.test(seccion)) {
    detalle.campos.clear();
    for (const [campo, tipo] of lista.campos)
      if (campo.startsWith('items[].')) detalle.campos.set(campo.slice('items[].'.length), tipo);
  }

  const traduccion = (/#{3,4} Traducción en el cliente\n+([\s\S]*)$/.exec(seccion)?.[1] ?? '')
    .split('\n')
    .map((fila) => /^\| (.+?) \| (.+) \|$/.exec(fila))
    .filter((m): m is RegExpExecArray => m !== null && !/^(Respuesta del proveedor|---)/.test(m[1]))
    .map((m) => ({ proveedor: m[1].trim(), consumidor: m[2].trim() }));

  return {
    cabeceras: /- \*\*Cabeceras\*\*: (.+)/.exec(seccion)?.[1] ?? '',
    endpoints,
    traduccion,
  };
}

export const leerContratoDeRaiz = (): ContratoS_M4_01 =>
  leerContrato(readFileSync(RUTA_CONTRATO_RAIZ, 'utf8'));

// ---------------------------------------------------------------------------------------------
// Comprobación de un cuerpo contra el contrato (exactamente los campos, con sus tipos)
// ---------------------------------------------------------------------------------------------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^-?\d+\.\d{2}$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function cumpleTipo(tipo: string, campo: string, valor: unknown): boolean {
  if (tipo === 'uuid') return typeof valor === 'string' && UUID.test(valor);
  if (tipo === 'string') return typeof valor === 'string';
  if (tipo === 'boolean') return typeof valor === 'boolean';
  if (tipo.startsWith('decimal')) return typeof valor === 'string' && DECIMAL.test(valor);
  if (tipo.startsWith('enum')) {
    const valores = [...tipo.matchAll(/`(\w+)`/g)].map((m) => m[1]);
    return (
      typeof valor === 'string' &&
      (valores.length > 0 ? valores.includes(valor) : /^[A-Z_]+$/.test(valor))
    );
  }
  if (tipo.startsWith('{')) {
    // `{loteId, codigoLote, fechaVencimiento, cantidadDisponible} de la sede...`: lista de objetos.
    const claves = /^\{([^}]*)\}/.exec(tipo)![1].split(/,\s*/);
    if (!Array.isArray(valor)) return false;
    return valor.every(
      (lote) =>
        lote !== null &&
        typeof lote === 'object' &&
        Object.keys(lote).sort().join() === [...claves].sort().join() &&
        cumpleTipo('uuid', '', (lote as Record<string, unknown>).loteId) &&
        typeof (lote as Record<string, unknown>).codigoLote === 'string' &&
        FECHA.test(String((lote as Record<string, unknown>).fechaVencimiento)) &&
        cumpleTipo('decimal', '', (lote as Record<string, unknown>).cantidadDisponible),
    );
  }
  throw new Error(`Tipo de contrato sin regla en la prueba: ${tipo} (${campo})`);
}

/** Problemas de un producto (un `items[]` o el detalle) frente a los campos del contrato. */
export function problemasDeProducto(
  campos: Map<string, string>,
  producto: unknown,
  prefijo = '',
): string[] {
  if (producto === null || typeof producto !== 'object') return ['no es un objeto'];
  const cuerpo = producto as Record<string, unknown>;
  const esperados = new Map(
    [...campos]
      .filter(([c]) => (prefijo ? c.startsWith(prefijo) : !c.startsWith('items[]')))
      // `lotes[]` en el contrato es la lista `lotes` del cuerpo.
      .map(([c, t]) => [(prefijo ? c.slice(prefijo.length) : c).replace(/\[\]$/, ''), t] as const),
  );
  const problemas: string[] = [];
  for (const [campo, tipo] of esperados) {
    if (!(campo in cuerpo)) problemas.push(`falta ${campo}`);
    else if (!cumpleTipo(tipo, campo, cuerpo[campo]))
      problemas.push(`${campo}: ${JSON.stringify(cuerpo[campo])} no es ${tipo}`);
  }
  for (const campo of Object.keys(cuerpo))
    if (!esperados.has(campo)) problemas.push(`sobra ${campo}`);
  return problemas;
}
