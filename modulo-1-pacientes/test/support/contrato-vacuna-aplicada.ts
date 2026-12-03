// Feature M1-010
// Lee `docs/contratos-integracion.md` de la raíz del repositorio (manda sobre los campos) y compara
// un sobre publicado contra TODO lo que dice la sección de `VACUNA_APLICADA`: routing key,
// consumidores, tabla de campos de `datos` (con rutas anidadas `mascota.nombre`, `tutor.email`,
// `vacuna.loteId`: tipo y obligatoriedad) y sobre de ejemplo. Mismo estilo que
// `contrato-atencion-finalizada.ts` (M1-009), con una diferencia: aquí hay campos opcionales que
// viajan como `null` (`tutor.email`, `tutor.telefono`, `proximaDosisFecha`).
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
export const RUTA_COPIA_M1_010 = join(
  RAIZ,
  'features/010-registrar-servicios-e-insumos-aplicados/2-technical/contracts/evento-VACUNA_APLICADA.md',
);

export interface CampoContrato {
  /** Ruta tal como está en el contrato: `aplicacionId`, `mascota.nombre`, `vacuna.loteId`. */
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
  const titulo = /^#{2,3} `VACUNA_APLICADA`/m.exec(texto);
  if (!titulo) throw new Error('El contrato no trae la sección de VACUNA_APLICADA');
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

const tipoOk: Record<string, (x: unknown) => boolean> = {
  uuid: (x) => typeof x === 'string' && PATRON_UUID.test(x),
  string: (x) => typeof x === 'string' && x.trim() !== '',
  datetime: (x) => esFechaHoraConOffset(x),
  date: (x) => esFechaYmd(x),
  boolean: (x) => typeof x === 'boolean',
};

type Objeto = Record<string, unknown>;

/** Rutas que el sobre trae realmente (`mascota.nombre`, `vacuna.loteId`...). */
function rutasReales(datos: Objeto): string[] {
  const rutas: string[] = [];
  const recorrer = (valor: unknown, ruta: string): void => {
    if (valor !== null && typeof valor === 'object' && !Array.isArray(valor)) {
      for (const [k, v] of Object.entries(valor as Objeto)) recorrer(v, ruta ? `${ruta}.${k}` : k);
    } else if (ruta !== '') {
      rutas.push(ruta);
    }
  };
  recorrer(datos, '');
  return rutas;
}

function valorDe(datos: Objeto, ruta: string): unknown | 'AUSENTE' {
  let actual: unknown = datos;
  for (const parte of ruta.split('.')) {
    if (actual === null || typeof actual !== 'object' || !(parte in (actual as Objeto)))
      return 'AUSENTE';
    actual = (actual as Objeto)[parte];
  }
  return actual;
}

/** Comprueba un sobre publicado contra el contrato. Devuelve los problemas (vacío = cumple). */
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
  if (sobre.tipoEvento !== 'VACUNA_APLICADA') malo('tipoEvento');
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
    const v = valorDe(datos, c.campo);
    if (v === 'AUSENTE') {
      malo(`falta ${c.campo}`);
      continue;
    }
    if (v === null) {
      if (c.obligatorio) malo(`${c.campo} es obligatorio y viene nulo`);
      continue;
    }
    if (!tipoOk[c.tipo]?.(v)) malo(`${c.campo} no es ${c.tipo}`);
  }

  // `aplicadaEn` y `ocurridoEn` con el mismo offset (el de la zona de la clínica).
  const offset = (f: string) => /([+-]\d{2}:\d{2})$/.exec(f)?.[1];
  if (offset(String(datos.aplicadaEn)) !== offset(sobre.ocurridoEn))
    malo('aplicadaEn: offset distinto del de ocurridoEn');
  // Toda vacuna aplicada tiene lote y dosis (NFR-001): obligatorios y no vacíos.
  for (const campo of ['vacuna.loteId', 'vacuna.codigoLote', 'vacuna.dosisCodigo']) {
    const v = valorDe(datos, campo);
    if (typeof v !== 'string' || v.trim() === '') malo(`${campo}: toda vacuna tiene lote y dosis`);
  }
  return problemas;
}
