// Feature M3-007
import { PATRON_UUID } from './sobre-evento';

// Los errores llegan al registro del cliente HTTP. Nunca incluyen datos del usuario.
export function invalido(campo: string): never {
  throw new Error('Campo fuera de contrato: ' + campo);
}
export function objeto(valor: unknown, campo: string): Record<string, unknown> {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) invalido(campo);
  return valor as Record<string, unknown>;
}
export function texto(valor: unknown, campo: string): string {
  return typeof valor === 'string' ? valor : invalido(campo);
}
export function uuid(valor: unknown, campo: string): string {
  return typeof valor === 'string' && PATRON_UUID.test(valor) ? valor : invalido(campo);
}
export function logico(valor: unknown, campo: string): boolean {
  return typeof valor === 'boolean' ? valor : invalido(campo);
}
export function opcion<T extends string>(valor: unknown, opciones: readonly T[], campo: string): T {
  return opciones.find((o) => o === valor) ?? invalido(campo);
}
