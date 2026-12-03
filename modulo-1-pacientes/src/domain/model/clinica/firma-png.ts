// Feature M1-012
// La firma del consentimiento (FR-001, NFR-001): una imagen PNG de hasta 200 KB que llega en base64.
// Se guarda tal como llegó (los bytes decodificados, sin recomprimir ni recortar). Se comprueba que
// sea un PNG de verdad (firma de 8 bytes, primer bloque IHDR y cierre IEND) y no solo que se llame
// `.png`. Funciones puras, sin Node ni framework: `atob` y `btoa` existen en Node 20+ y en el navegador.
import { FirmaInvalidaError } from '../../errors/firma-invalida.error';

/** 200 KB = 200 x 1024 bytes de imagen (ya decodificada). */
export const TAMANO_MAXIMO_FIRMA_BYTES = 200 * 1024;

const CABECERA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR = [0x49, 0x48, 0x44, 0x52];
/** Bloque final de todo PNG: longitud 0, tipo IEND y su CRC fijo. */
const CIERRE_PNG = [0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
const PATRON_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
/** Lo que mide en base64 el máximo permitido: se rechaza sin decodificar lo que ya lo pasa. */
const LARGO_MAXIMO_BASE64 = Math.ceil(TAMANO_MAXIMO_FIRMA_BYTES / 3) * 4;

const coincide = (bytes: Uint8Array, desde: number, patron: number[]): boolean =>
  patron.every((valor, i) => bytes[desde + i] === valor);

/**
 * Decodifica y valida la firma. Cualquier problema (no es texto, no es base64, pesa más de 200 KB, no
 * es PNG) es `FIRMA_INVALIDA` con el mismo mensaje: la pantalla no necesita distinguirlos.
 */
export function validarFirmaPng(valor: unknown): Uint8Array {
  if (typeof valor !== 'string' || valor.length === 0) throw new FirmaInvalidaError();
  if (valor.length > LARGO_MAXIMO_BASE64 || valor.length % 4 !== 0 || !PATRON_BASE64.test(valor)) {
    throw new FirmaInvalidaError();
  }
  let binario: string;
  try {
    binario = atob(valor);
  } catch {
    throw new FirmaInvalidaError();
  }
  if (binario.length === 0 || binario.length > TAMANO_MAXIMO_FIRMA_BYTES) {
    throw new FirmaInvalidaError();
  }
  const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
  const esPng =
    bytes.length >= CABECERA_PNG.length + 8 + CIERRE_PNG.length &&
    coincide(bytes, 0, CABECERA_PNG) &&
    coincide(bytes, 12, IHDR) &&
    coincide(bytes, bytes.length - CIERRE_PNG.length, CIERRE_PNG);
  if (!esPng) throw new FirmaInvalidaError();
  return bytes;
}

/** Los bytes de la firma como base64 (para la respuesta de impresión). */
export function firmaABase64(bytes: Uint8Array): string {
  let binario = '';
  const trozo = 0x8000;
  for (let i = 0; i < bytes.length; i += trozo) {
    binario += String.fromCharCode(...bytes.subarray(i, i + trozo));
  }
  return btoa(binario);
}
