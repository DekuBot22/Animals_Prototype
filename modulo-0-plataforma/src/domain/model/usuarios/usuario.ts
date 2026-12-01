// Feature M0-004
// Usuario de una clínica visto por quien lo administra: roles, sedes asignadas, estado y, si es
// veterinario, tarjeta profesional. Inmutable: cada cambio devuelve un usuario nuevo. Un usuario
// nunca se borra (BR-002): solo se desactiva. Las fechas de auditoría las pone la base (FR-007).
// El correo no cambia después de crear el usuario y se guarda normalizado (`normalizarEmail`).
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { TarjetaProfesionalRequeridaError } from '../../errors/tarjeta-profesional-requerida.error';
import { ROLES, type Rol } from '../shared/roles';

/** FR-002: el administrador asigna estos roles; el superadministrador no se asigna nunca. */
export const ROLES_ASIGNABLES: readonly Rol[] = ROLES.filter((r) => r !== 'SUPERADMIN');
export const ROL_ADMINISTRADOR: Rol = 'ADMIN_CLINICA';
export const ROL_VETERINARIO: Rol = 'VETERINARIO';

export const LARGO_MAXIMO_NOMBRE_USUARIO = 150;
export const LARGO_MAXIMO_TARJETA = 50;

export interface DatosUsuarioDeClinica {
  id: string;
  clinicaId: string;
  /** Ya normalizado. */
  email: string;
  nombre: string;
  roles: string[];
  /** Sedes asignadas (activas o no). */
  sedes: string[];
  tarjetaProfesional: string | null;
  activo: boolean;
  /** Versión leída; el acceso a datos la incrementa al guardar (control de concurrencia). */
  version: number;
}

export interface NuevoUsuario {
  id: string;
  clinicaId: string;
  email: string;
  nombre: string;
  roles: readonly string[];
  sedes: readonly string[];
  tarjetaProfesional?: string | null;
}

export interface CambiosUsuario {
  nombre: string;
  roles: readonly string[];
  sedes: readonly string[];
  tarjetaProfesional?: string | null;
}

interface DatosValidados {
  nombre: string;
  roles: string[];
  sedes: string[];
  tarjetaProfesional: string | null;
}

function sinRepetidos(valores: readonly string[]): string[] {
  return [...new Set(valores)];
}

/** Valida y normaliza lo que el administrador puede escribir (FR-002, FR-003). */
function validar(entrada: CambiosUsuario): DatosValidados {
  const detalles: DetalleError[] = [];
  const nombre = entrada.nombre?.trim() ?? '';
  if (nombre === '') detalles.push({ campo: 'nombre', problema: 'El nombre es obligatorio' });
  else if (nombre.length > LARGO_MAXIMO_NOMBRE_USUARIO) {
    detalles.push({
      campo: 'nombre',
      problema: `Máximo ${LARGO_MAXIMO_NOMBRE_USUARIO} caracteres`,
    });
  }

  const roles = sinRepetidos(entrada.roles ?? []);
  if (roles.length === 0) {
    detalles.push({ campo: 'roles', problema: 'Elija al menos un rol' });
  } else if (roles.some((r) => !(ROLES_ASIGNABLES as readonly string[]).includes(r))) {
    detalles.push({
      campo: 'roles',
      problema: `Solo se pueden asignar: ${ROLES_ASIGNABLES.join(', ')}`,
    });
  }

  const sedes = sinRepetidos(entrada.sedes ?? []);
  if (sedes.length === 0) detalles.push({ campo: 'sedes', problema: 'Elija al menos una sede' });

  const tarjeta = entrada.tarjetaProfesional?.trim() ?? '';
  if (tarjeta.length > LARGO_MAXIMO_TARJETA) {
    detalles.push({
      campo: 'tarjetaProfesional',
      problema: `Máximo ${LARGO_MAXIMO_TARJETA} caracteres`,
    });
  }
  if (detalles.length > 0) throw new DatosInvalidosError(detalles);

  // FR-003: solo el veterinario lleva tarjeta; en los demás roles se descarta.
  if (!roles.includes(ROL_VETERINARIO)) {
    return { nombre, roles, sedes, tarjetaProfesional: null };
  }
  if (tarjeta === '') throw new TarjetaProfesionalRequeridaError();
  return { nombre, roles, sedes, tarjetaProfesional: tarjeta };
}

export class Usuario {
  constructor(private readonly datos: DatosUsuarioDeClinica) {}

  /** US1: un usuario nuevo nace activo, con versión 1. */
  static crear(nuevo: NuevoUsuario): Usuario {
    const validos = validar(nuevo);
    return new Usuario({
      id: nuevo.id,
      clinicaId: nuevo.clinicaId,
      email: nuevo.email,
      ...validos,
      activo: true,
      version: 1,
    });
  }

  get id(): string {
    return this.datos.id;
  }
  get clinicaId(): string {
    return this.datos.clinicaId;
  }
  get email(): string {
    return this.datos.email;
  }
  get nombre(): string {
    return this.datos.nombre;
  }
  get roles(): string[] {
    return [...this.datos.roles];
  }
  get sedes(): string[] {
    return [...this.datos.sedes];
  }
  get tarjetaProfesional(): string | null {
    return this.datos.tarjetaProfesional;
  }
  get activo(): boolean {
    return this.datos.activo;
  }
  get version(): number {
    return this.datos.version;
  }

  /** `true` si es administrador y está activo: de estos depende la clínica (FR-004). */
  get esAdministradorActivo(): boolean {
    return this.datos.activo && this.datos.roles.includes(ROL_ADMINISTRADOR);
  }

  /** Reemplaza nombre, roles, sedes y tarjeta (PUT). El correo y el estado no cambian. */
  conDatos(cambios: CambiosUsuario): Usuario {
    return new Usuario({ ...this.datos, ...validar(cambios) });
  }

  desactivar(): Usuario {
    return new Usuario({ ...this.datos, activo: false });
  }

  reactivar(): Usuario {
    return new Usuario({ ...this.datos, activo: true });
  }
}
