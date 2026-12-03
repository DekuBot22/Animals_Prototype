// Feature M1-011
// Lee `docs/contratos-integracion.md` de la raíz del repositorio (manda sobre los campos) y compara
// un sobre publicado contra TODO lo que dice la sección de `RECETA_EMITIDA`: routing key,
// consumidores, tabla de campos de `datos` (con rutas anidadas `mascota.nombre` y
// `items[].itemId`: tipo, obligatoriedad y reglas) y sobre de ejemplo. Mismo estilo que
// `contrato-atencion-finalizada.ts` (M1-009), con `items[]` como lista y `items[].productoId`
// opcional (nulo en un medicamento externo).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { esFechaHoraConOffset, esFechaYmd } from '../../src/domain/model/shared/fechas';
import {
  PATRON_UUID,
  validarSobre,
  type SobreEvento,
} from '../../src/domain/model/shared/sobre-evento';
import { RAIZ } from './fuentes';

export const RUTA_CONTRATOS = join(RAIZ, '..', 'docs', 'contratos-integracion.md');
export const RUTA_COPIA_M1_011 = join(
  RAIZ,
  'features/011-emitir-receta/2-technical/contracts/evento-RECETA_EMITIDA.md',
);

export interface CampoContrato {
  /** Ruta tal como está en el contrato: `tipo`, `mascota.nombre`, `servicios[].lineaId`. */
  campo: string;
  tipo: string;
  obligatorio: boolean;
  regla: string;
}

export interface Contrato {
  routingKey: string;
  exchange: string;
  publica: string;
  cuando: string;
  consumidores: string[];
  colas: string[];
  campos: CampoContrato[];
  ejemplo: SobreEvento<Record<string, unknown>>;
}

export function leerContrato(texto: string): Contrato {
  const titulo = /^#{2,3} `RECETA_EMITIDA`/m.exec(texto);
  if (!titulo) throw new Error('El contrato no trae la sección de RECETA_EMITIDA');
  const resto = texto.slice(titulo.index + titulo[0].length);
  const fin = resto.search(/\n#{2,3} `/);
  const seccion = fin < 0 ? resto : resto.slice(0, fin);

  const clave = /\*\*Routing key\*\*: `([^`]+)` en el exchange `([^`]+)`/.exec(seccion);
  const publica = /\*\*Publica\*\*: (.+)/.exec(seccion);
  const cuando = /\*\*Cuándo\*\*: (.+)/.exec(seccion);
  if (!clave || !publica || !cuando)
    throw new Error('Faltan la routing key, quién publica o cuándo');

  const iCampos = seccion.search(/^#{3,4} Campos de `datos`/m);
  const iEjemplo = seccion.search(/^#{3,4} Ejemplo/m);
  if (iCampos < 0 || iEjemplo < 0) throw new Error('Faltan la tabla de campos o el ejemplo');
  const campos = seccion
    .slice(iCampos, iEjemplo)
    .split('\n')
    .filter((l) => l.startsWith('| ') && !l.startsWith('| Campo') && !l.startsWith('|---'))
    .map((l) =>
      l
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim()),
    )
    .map(([campo, tipo, obligatorio, regla]) => ({
      campo,
      tipo,
      obligatorio: obligatorio === 'Sí',
      regla,
    }));

  const json = /```json\n([\s\S]*?)\n```/.exec(seccion.slice(iEjemplo));
  if (!json) throw new Error('El contrato no trae el sobre de ejemplo');
  const filas = [...seccion.matchAll(/^\| `(M\d-\d{3})` \|[^|]*\|\s*`([^`]+)` \|/gm)];
  return {
    routingKey: clave[1],
    exchange: clave[2],
    publica: publica[1],
    cuando: cuando[1],
    consumidores: filas.map((m) => m[1]),
    colas: filas.map((m) => m[2]),
    campos,
    ejemplo: JSON.parse(json[1]) as SobreEvento<Record<string, unknown>>,
  };
}

export const contrato = leerContrato(readFileSync(RUTA_CONTRATOS, 'utf8'));

/** Los valores entre comillas invertidas de la regla de un campo (`CONSULTA`, `CONTROL`...). */
export function valoresDeRegla(campo: string): string[] {
  const regla = contrato.campos.find((c) => c.campo === campo)?.regla ?? '';
  return [...regla.matchAll(/`([A-Z_]+)`/g)].map((m) => m[1]);
}

const DECIMAL = /^\d+(\.\d+)?$/;
const tipoOk: Record<string, (x: unknown) => boolean> = {
  uuid: (x) => typeof x === 'string' && PATRON_UUID.test(x),
  string: (x) => typeof x === 'string' && x.trim() !== '',
  enum: (x) => typeof x === 'string' && x !== '',
  datetime: (x) => esFechaHoraConOffset(x),
  date: (x) => esFechaYmd(x),
  decimal: (x) => typeof x === 'string' && DECIMAL.test(x) && Number(x) > 0,
  boolean: (x) => typeof x === 'boolean',
  array: (x) => Array.isArray(x),
};

type Objeto = Record<string, unknown>;

/** Rutas que el sobre trae realmente (`servicios[]`, `servicios[].lineaId`, `mascota.nombre`...). */
function rutasReales(datos: Objeto): string[] {
  const rutas = new Set<string>();
  const recorrer = (valor: unknown, ruta: string): void => {
    if (Array.isArray(valor)) {
      rutas.add(`${ruta}[]`);
      for (const x of valor) recorrer(x, `${ruta}[]`);
    } else if (valor !== null && typeof valor === 'object') {
      for (const [k, v] of Object.entries(valor as Objeto)) recorrer(v, ruta ? `${ruta}.${k}` : k);
    } else if (ruta !== '') {
      rutas.add(ruta);
    }
  };
  recorrer(datos, '');
  return [...rutas];
}

/** Valores de una ruta del contrato en el sobre: `servicios[].lineaId` devuelve uno por elemento. */
function valoresDe(datos: Objeto, ruta: string): unknown[] | 'AUSENTE' {
  let actuales: unknown[] = [datos];
  for (const parte of ruta.split('.')) {
    const esArray = parte.endsWith('[]');
    const nombre = esArray ? parte.slice(0, -2) : parte;
    const siguientes: unknown[] = [];
    const ultima = parte === ruta.split('.').slice(-1)[0] && ruta.endsWith('[]');
    for (const actual of actuales) {
      if (actual === null || typeof actual !== 'object' || !(nombre in (actual as Objeto)))
        return 'AUSENTE';
      const v = (actual as Objeto)[nombre];
      if (esArray) {
        if (!Array.isArray(v)) return 'AUSENTE';
        if (ultima) siguientes.push(v);
        else siguientes.push(...v);
      } else siguientes.push(v);
    }
    actuales = siguientes;
  }
  return actuales;
}

/**
 * Comprueba un sobre publicado contra el contrato. Devuelve los problemas (vacío = cumple).
 */
export function problemasContraContrato(sobre: SobreEvento): string[] {
  const problemas: string[] = [];
  const malo = (texto: string) => problemas.push(texto);

  const envoltura = [
    'eventoId',
    'tipoEvento',
    'version',
    'ocurridoEn',
    'moduloOrigen',
    'clinicaId',
    'zonaHoraria',
    'correlacionId',
    'datos',
  ];
  if (Object.keys(sobre).sort().join() !== [...envoltura].sort().join()) malo('envoltura distinta');
  if (sobre.tipoEvento !== 'RECETA_EMITIDA') malo('tipoEvento');
  if (sobre.moduloOrigen !== contrato.ejemplo.moduloOrigen) malo('moduloOrigen');
  if (sobre.version !== contrato.ejemplo.version) malo('version');
  if (!validarSobre(sobre).valido) malo('el sobre no es válido para la plataforma');

  const datos = (sobre.datos ?? {}) as Objeto;

  // Ni campos de más ni de menos: las rutas del sobre son exactamente las del contrato.
  const esperadas = contrato.campos.map((c) => c.campo).sort();
  const reales = rutasReales(datos).sort();
  const sobran = reales.filter((r) => !esperadas.includes(r));
  if (sobran.length > 0) malo(`campos que el contrato no tiene: ${sobran.join()}`);

  for (const c of contrato.campos) {
    const valores = valoresDe(datos, c.campo);
    if (valores === 'AUSENTE') {
      malo(`falta ${c.campo}`);
      continue;
    }
    for (const v of valores) {
      if (v === null) {
        if (c.obligatorio) malo(`${c.campo} es obligatorio y viene nulo`);
        continue;
      }
      if (!tipoOk[c.tipo]?.(v)) malo(`${c.campo} no es ${c.tipo}`);
    }
  }

  // Reglas de la tabla.
  const documentos = valoresDeRegla('tutor.tipoDocumento');
  const tipoDocumento = valoresDe(datos, 'tutor.tipoDocumento');
  if (tipoDocumento === 'AUSENTE' || !documentos.includes(String(tipoDocumento[0])))
    malo('tutor.tipoDocumento fuera del contrato');
  if (!/^RX-\d{6,}$/.test(String(datos.codigo))) malo('codigo: formato RX-NNNNNN');
  const items = (datos.items ?? []) as Objeto[];
  if (items.length === 0) malo('items[]: al menos uno');
  for (const i of items) {
    if (!/^\d+(\.\d{1,2})?$/.test(String(i.cantidad)) || Number(i.cantidad) <= 0)
      malo('items[].cantidad: decimal mayor que 0, máx. 2 decimales');
    if (i.productoId !== null && !tipoOk.uuid(i.productoId))
      malo('items[].productoId: uuid o nulo');
    if (!(typeof i.indicaciones === 'string' && i.indicaciones.trim() !== ''))
      malo('items[].indicaciones: obligatorias');
  }
  // `emitidaEn` = `ocurridoEn` y `venceEn` es un día de calendario posterior al día de emisión.
  if (datos.emitidaEn !== sobre.ocurridoEn) malo('emitidaEn = ocurridoEn');
  const dia = (f: string) => f.slice(0, 10);
  if (String(datos.venceEn) <= dia(String(datos.emitidaEn)))
    malo('venceEn debe ser posterior al día de emisión');
  return problemas;
}
