// Feature M1-004
// Lee `docs/contratos-integracion.md` de la raíz del repositorio (manda sobre los campos) y compara
// un sobre publicado contra TODO lo que dice la sección de `TUTOR_ACTUALIZADO`: routing key, tabla de
// campos de `datos` (tipo, obligatoriedad) y sobre de ejemplo. Lo usa la prueba de contrato de
// M1-004; la de M1-003 trae su propia copia de esta lectura y no se tocó.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { esFechaHoraConOffset } from '../../src/domain/model/shared/fechas';
import {
  PATRON_UUID,
  validarSobre,
  type SobreEvento,
} from '../../src/domain/model/shared/sobre-evento';
import { RAIZ } from './fuentes';

export const RUTA_CONTRATOS = join(RAIZ, '..', 'docs', 'contratos-integracion.md');
export const RUTA_COPIA_M1_004 = join(
  RAIZ,
  'features/004-gestionar-mascotas/2-technical/contracts/evento-TUTOR_ACTUALIZADO.md',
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
  campos: CampoContrato[];
  ejemplo: SobreEvento<Record<string, unknown>>;
}

export function leerContrato(texto: string): Contrato {
  // En el documento de la raíz el título es `###`; en la copia de la feature, `##`.
  const titulo = /^#{2,3} `TUTOR_ACTUALIZADO`/m.exec(texto);
  if (!titulo) throw new Error('El contrato no trae la sección de TUTOR_ACTUALIZADO');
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
  return {
    routingKey: clave[1],
    exchange: clave[2],
    publica: publica[1],
    cuando: cuando[1],
    consumidores: [...seccion.matchAll(/^\| `(M\d-\d{3})` \|/gm)].map((m) => m[1]),
    campos,
    ejemplo: JSON.parse(json[1]) as SobreEvento<Record<string, unknown>>,
  };
}

export const contrato = leerContrato(readFileSync(RUTA_CONTRATOS, 'utf8'));

/** Ruta de cada valor hoja o nulo de `datos`: `tutor.email`, `mascotaId`... */
function rutasDe(valor: unknown, prefijo = ''): string[] {
  if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) return [prefijo];
  return Object.entries(valor).flatMap(([k, v]) => rutasDe(v, prefijo ? `${prefijo}.${k}` : k));
}
const valorEn = (datos: unknown, ruta: string): unknown =>
  ruta.split('.').reduce<unknown>((v, k) => (v as Record<string, unknown> | null)?.[k], datos);

/**
 * Comprueba un sobre publicado contra el contrato. `motivo` es el que debe llevar según quién lo
 * publica: con CAMBIO_DE_TUTOR (M1-004) `mascotaId` es obligatorio; con DATOS_DE_CONTACTO (M1-003)
 * viaja nulo. Devuelve los problemas (vacío = cumple).
 */
export function problemasContraContrato(
  sobre: SobreEvento,
  motivo: 'DATOS_DE_CONTACTO' | 'CAMBIO_DE_TUTOR',
): string[] {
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
  if (sobre.tipoEvento !== 'TUTOR_ACTUALIZADO') malo('tipoEvento');
  if (sobre.moduloOrigen !== contrato.ejemplo.moduloOrigen) malo('moduloOrigen');
  if (sobre.version !== contrato.ejemplo.version) malo('version');
  if (!validarSobre(sobre).valido) malo('el sobre no es válido para la plataforma');

  const esperadas = contrato.campos.map((c) => c.campo).sort();
  const reales = rutasDe(sobre.datos).sort();
  if (reales.join() !== esperadas.join())
    malo(`campos de datos: ${reales.join()} != ${esperadas.join()}`);

  const tipoOk: Record<string, (x: unknown) => boolean> = {
    uuid: (x) => typeof x === 'string' && PATRON_UUID.test(x),
    string: (x) => typeof x === 'string' && x.trim() !== '',
    enum: (x) => typeof x === 'string' && x !== '',
    boolean: (x) => typeof x === 'boolean',
    datetime: (x) => esFechaHoraConOffset(x),
  };
  for (const c of contrato.campos) {
    const v = valorEn(sobre.datos, c.campo);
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

  const datos = sobre.datos as { motivo?: unknown; mascotaId?: unknown; actualizadoEn?: unknown };
  if (datos.motivo !== motivo) malo(`motivo = ${motivo}`);
  if (motivo === 'CAMBIO_DE_TUTOR' && !(typeof datos.mascotaId === 'string')) {
    malo('mascotaId viaja con CAMBIO_DE_TUTOR');
  }
  if (motivo === 'DATOS_DE_CONTACTO' && datos.mascotaId !== null) {
    malo('mascotaId solo viaja con CAMBIO_DE_TUTOR');
  }
  if (datos.actualizadoEn !== sobre.ocurridoEn) malo('actualizadoEn = ocurridoEn');
  const offset = (f: string) => /([+-]\d{2}:\d{2})$/.exec(f)?.[1];
  if (offset(String(datos.actualizadoEn)) !== offset(sobre.ocurridoEn)) malo('offset distinto');
  return problemas;
}
