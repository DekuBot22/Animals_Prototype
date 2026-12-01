// Feature M0-005
// Resumen de usuario: lo mínimo que los demás módulos necesitan de una persona de la clínica
// (identidad, nombre, correo, roles, sedes y tarjeta profesional). Es solo de lectura y por
// construcción no tiene contraseña, intentos fallidos ni datos de bloqueo (FR-003).
import { DatosInvalidosError } from '../../errors/error-dominio';
import type { Usuario } from './usuario';

export interface DatosResumenUsuario {
  usuarioId: string;
  nombre: string;
  email: string;
  roles: readonly string[];
  sedes: readonly string[];
  tarjetaProfesional: string | null;
  activo: boolean;
}

export class ResumenUsuario {
  readonly usuarioId: string;
  readonly nombre: string;
  readonly email: string;
  readonly roles: readonly string[];
  readonly sedes: readonly string[];
  readonly tarjetaProfesional: string | null;
  readonly activo: boolean;

  constructor(datos: DatosResumenUsuario) {
    if (datos.usuarioId.trim() === '' || datos.roles.length === 0) {
      // Un usuario guardado siempre tiene identidad y al menos un rol: si no, el dato está dañado.
      throw new DatosInvalidosError([
        {
          campo: 'usuarioId',
          problema: 'Un resumen de usuario necesita identidad y al menos un rol',
        },
      ]);
    }
    this.usuarioId = datos.usuarioId;
    this.nombre = datos.nombre;
    this.email = datos.email;
    this.roles = [...datos.roles];
    this.sedes = [...datos.sedes];
    this.tarjetaProfesional = datos.tarjetaProfesional;
    this.activo = datos.activo;
  }

  /** Copia solo los campos del resumen: ningún otro dato del usuario sale de aquí. */
  static desde(usuario: Usuario): ResumenUsuario {
    return new ResumenUsuario({
      usuarioId: usuario.id,
      nombre: usuario.nombre,
      email: usuario.email,
      roles: usuario.roles,
      sedes: usuario.sedes,
      tarjetaProfesional: usuario.tarjetaProfesional,
      activo: usuario.activo,
    });
  }
}
