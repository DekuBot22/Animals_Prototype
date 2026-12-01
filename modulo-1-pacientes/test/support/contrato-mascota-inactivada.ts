// Feature M1-005
// Lee `docs/contratos-integracion.md` de la raíz del repositorio (manda sobre los campos) y compara
// un sobre publicado contra TODO lo que dice la sección de `MASCOTA_INACTIVADA`: routing key, tabla
// de campos de `datos` (tipo, obligatoriedad, reglas) y sobre de ejemplo. Mismo estilo que
// `contrato-cambio-de-tutor.ts` (M1-004), que lee la sección de `TUTOR_ACTUALIZADO`.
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
export const RUTA_COPIA_M1_005 = join(
  RAIZ,
  'features/005-registrar-fallecimiento/2-technical/contracts/evento-MASCOTA_INACTIVADA.md',
);

export interface CampoContrato {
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
  // En el documento de la raíz el título es `###`; en la copia de la feature, `##`.
  const titulo = /^#{2,3} `MASCOTA_INACTIVADA`/m.exec(texto);
  if (!titulo) throw new Error('El contrato no trae la sección de MASCOTA_INACTIVADA');
  const resto = texto.slice(titulo.index + titulo[0].length);
  const fin = resto.search(/\n### `/);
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

/**
 * Comprueba un sobre publicado contra el contrato. Devuelve los problemas (vacío = cumple).
 * `registradaEn` debe ser el mismo instante del `ocurridoEn` del sobre.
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
  if (sobre.tipoEvento !== 'MASCOTA_INACTIVADA') malo('tipoEvento');
  if (sobre.moduloOrigen !== contrato.ejemplo.moduloOrigen) malo('moduloOrigen');
  if (sobre.version !== contrato.ejemplo.version) malo('version');
  if (!validarSobre(sobre).valido) malo('el sobre no es válido para la plataforma');

  const datos = (sobre.datos ?? {}) as Record<string, unknown>;
  const esperadas = contrato.campos.map((c) => c.campo).sort();
  const reales = Object.keys(datos).sort();
  if (reales.join() !== esperadas.join())
    malo(`campos de datos: ${reales.join()} != ${esperadas.join()}`);

  const tipoOk: Record<string, (x: unknown) => boolean> = {
    uuid: (x) => typeof x === 'string' && PATRON_UUID.test(x),
    string: (x) => typeof x === 'string' && x.trim() !== '',
    enum: (x) => typeof x === 'string' && x !== '',
    date: (x) => esFechaYmd(x),
    datetime: (x) => esFechaHoraConOffset(x),
  };
  for (const c of contrato.campos) {
    const v = datos[c.campo];
    if (v === undefined) {
      malo(`falta ${c.campo}`);
      continue;
    }
    if (v === null) {
      if (c.obligatorio) malo(`${c.campo} es obligatorio y viene nulo`);
      continue;
    }
    if (!tipoOk[c.tipo]?.(v)) malo(`${c.campo} no es ${c.tipo}`);
  }

  // Reglas de la tabla: `motivo` solo admite FALLECIMIENTO en la versión 1.
  const regla = contrato.campos.find((c) => c.campo === 'motivo')?.regla ?? '';
  const permitidos = [...regla.matchAll(/`([A-Z_]+)`/g)].map((m) => m[1]);
  if (!permitidos.includes(String(datos.motivo))) malo('motivo fuera de los valores del contrato');
  if (datos.registradaEn !== sobre.ocurridoEn) malo('registradaEn = ocurridoEn');
  const offset = (f: string) => /([+-]\d{2}:\d{2})$/.exec(f)?.[1];
  if (offset(String(datos.registradaEn)) !== offset(sobre.ocurridoEn)) malo('offset distinto');
  return problemas;
}
