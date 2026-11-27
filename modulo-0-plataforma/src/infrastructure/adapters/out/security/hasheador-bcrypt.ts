// Feature M0-001
// bcrypt con costo 10 (plan, T047). `compare` de bcrypt es de tiempo constante respecto del hash.
import { compare, hash } from 'bcrypt';
import type { HasheadorContrasenaPort } from '../../../../domain/ports/out/identidad/hasheador-contrasena.port';

export const COSTO_BCRYPT = 10;

export class HasheadorBcrypt implements HasheadorContrasenaPort {
  private hashFalso?: Promise<string>;

  constructor(private readonly costo: number = COSTO_BCRYPT) {}

  hashear(contrasena: string): Promise<string> {
    return hash(contrasena, this.costo);
  }

  comparar(contrasena: string, hashGuardado: string): Promise<boolean> {
    return compare(contrasena, hashGuardado);
  }

  async compararConHashFalso(contrasena: string): Promise<void> {
    this.hashFalso ??= hash('contrasena-que-no-pertenece-a-nadie', this.costo);
    await compare(contrasena, await this.hashFalso);
  }
}
