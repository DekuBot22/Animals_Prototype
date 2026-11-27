// Feature M0-002
import { randomInt } from 'node:crypto';
import type { GeneradorContrasenaTemporalPort } from '../../../../domain/ports/out/clinicas/generador-contrasena-temporal.port';

const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const DIGITOS = '23456789';
const LONGITUD = 16;

/**
 * 16 caracteres al azar (`crypto.randomInt`) sin los que se confunden al leerlos (0 O 1 l I). Siempre
 * trae una letra y un dígito, así cumple la política de contraseñas de M0-001.
 */
export class GeneradorContrasenaTemporalCrypto implements GeneradorContrasenaTemporalPort {
  nueva(): string {
    const alfabeto = LETRAS + DIGITOS;
    for (;;) {
      let contrasena = '';
      for (let i = 0; i < LONGITUD; i += 1) contrasena += alfabeto[randomInt(alfabeto.length)];
      if (/[A-Za-z]/.test(contrasena) && /\d/.test(contrasena)) return contrasena;
    }
  }
}
