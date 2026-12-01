// Feature M1-002
// Importes en pesos colombianos a partir del texto decimal del backend ("60000.00"). Se formatea
// con texto, sin pasar por `number`: los importes son decimales exactos (NFR-002).

const PATRON_IMPORTE = /^(\d{1,10})(?:\.(\d{1,2}))?$/;

/** `"60000.00"` → `"$ 60.000"`; `"0.50"` → `"$ 0,50"`. Un texto que no es un importe se devuelve igual. */
export function formatearPesos(importe: string): string {
  const m = PATRON_IMPORTE.exec(importe.trim());
  if (!m) return importe;
  const enteros = m[1].replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const decimales = (m[2] ?? '').padEnd(2, '0');
  return decimales === '00' ? `$ ${enteros}` : `$ ${enteros},${decimales}`;
}

/** ¿Es un importe válido para enviar? Dígitos con punto decimal opcional y hasta 2 decimales. */
export function esImporteValido(texto: string): boolean {
  return PATRON_IMPORTE.test(texto.trim());
}
