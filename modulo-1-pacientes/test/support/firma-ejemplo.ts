// Feature M1-012
// Firmas PNG de ejemplo para las pruebas: un PNG mínimo válido (1x1) y PNG válidos de un tamaño exacto
// (se rellena con un bloque `tEXt` con su CRC bien calculado). También imágenes que NO son una firma
// válida (JPEG, PNG truncado, texto que no es base64).
const PNG_1X1_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabla[n] = c >>> 0;
  }
  return tabla;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bloque(tipo: string, datos: Uint8Array): Buffer {
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'latin1'), datos]);
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}

/** Los bytes de un PNG 1x1 válido. */
export const bytesPngMinimo = (): Buffer => Buffer.from(PNG_1X1_BASE64, 'base64');

/** Un PNG válido que mide exactamente `bytes` (relleno en un bloque `tEXt` antes de IEND). */
export function bytesPngDeTamano(bytes: number): Buffer {
  const base = bytesPngMinimo();
  const sinCierre = base.subarray(0, base.length - 12);
  const cierre = base.subarray(base.length - 12);
  // Un bloque tEXt vacío de relleno mide 12 bytes (largo + tipo + CRC) más sus datos.
  const relleno = bytes - base.length - 12;
  if (relleno < 0) throw new Error('El tamaño pedido es menor que un PNG mínimo con relleno');
  const datos = Buffer.concat([
    Buffer.from('x\0', 'latin1'),
    Buffer.alloc(Math.max(0, relleno - 2), 0x61),
  ]);
  const png = Buffer.concat([sinCierre, bloque('tEXt', datos.subarray(0, relleno)), cierre]);
  if (png.length !== bytes) throw new Error(`PNG de ${png.length} bytes, se pedían ${bytes}`);
  return png;
}

export const firmaPngBase64 = (): string => PNG_1X1_BASE64;
export const firmaPngDeTamanoBase64 = (bytes: number): string =>
  bytesPngDeTamano(bytes).toString('base64');

/** 500 KB de PNG válido (el escenario «Firma inválida» de la spec). */
export const firmaDe500KbBase64 = (): string => firmaPngDeTamanoBase64(500 * 1024);

/** Una imagen JPEG (no PNG) de tamaño pequeño, en base64. */
export const firmaJpegBase64 = (): string =>
  Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff,
    0xd9,
  ]).toString('base64');

/** Un PNG cortado a la mitad (sin su bloque final IEND). */
export const firmaPngTruncadaBase64 = (): string =>
  bytesPngMinimo().subarray(0, 40).toString('base64');
