// Feature M4-002
// Importes y cantidades llegan y salen como texto decimal (`"1200.00"`). Aquí solo se validan y se
// muestran con el formato colombiano (punto de miles, coma decimal); nunca se pasan por `number`.

const PATRON_DECIMAL = /^\d{1,10}(\.\d{1,2})?$/;

/** Texto decimal >= 0 con hasta 2 decimales y hasta 10 dígitos enteros (NUMERIC(12,2)). */
export function esDecimalValido(texto: string): boolean {
  return PATRON_DECIMAL.test(texto.trim());
}

/** `"1200.5"` → `"1200.50"`; lo que no es un decimal válido se devuelve igual. */
export function conDosDecimales(texto: string): string {
  const t = texto.trim();
  if (!esDecimalValido(t)) return texto;
  const [entero, decimales = ''] = t.split('.');
  return `${entero}.${decimales.padEnd(2, '0')}`;
}

/** `"1200.00"` → `"$ 1.200,00"`. */
export function formatearImporte(texto: string): string {
  const t = conDosDecimales(texto);
  if (!esDecimalValido(t)) return texto;
  const [entero, decimales] = t.split('.');
  return `$ ${entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${decimales}`;
}

/** `"50.00"` → `"50"`; `"50.50"` → `"50,5"` (cantidades). */
export function formatearCantidad(texto: string): string {
  const t = texto.trim();
  if (!/^\d+(\.\d+)?$/.test(t)) return texto;
  const [entero, decimales = ''] = t.split('.');
  const sinCeros = decimales.replace(/0+$/, '');
  const miles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return sinCeros === '' ? miles : `${miles},${sinCeros}`;
}
