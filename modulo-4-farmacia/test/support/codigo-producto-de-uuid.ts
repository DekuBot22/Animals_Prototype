// Feature M4-002
export function codigoProductoDeUuid(prefijo: string, id: string): string {
  return `${prefijo}-${id.slice(0, 8).toUpperCase()}`;
}
