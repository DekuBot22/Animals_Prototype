// Feature M0-001
// Usuario en el contexto de identidad: lo que hace falta para iniciar sesión, bloquear tras
// intentos fallidos y armar el token. Inmutable: cada cambio de estado devuelve un usuario nuevo.
import { ClinicaSuspendidaError } from '../../errors/clinica-suspendida.error';
import { UsuarioInactivoError } from '../../errors/usuario-inactivo.error';
import { ZONA_HORARIA_POR_DEFECTO } from '../shared/fechas';

export const MAX_INTENTOS_FALLIDOS = 5;
export const MINUTOS_DE_BLOQUEO = 15;

export type EstadoClinica = 'ACTIVA' | 'SUSPENDIDA';

export interface ClinicaDeSesion {
  id: string;
  estado: EstadoClinica;
  zonaHoraria: string;
}

export interface DatosUsuario {
  id: string;
  /** Nulo solo para `SUPERADMIN`. */
  clinica: ClinicaDeSesion | null;
  email: string;
  nombre: string;
  contrasenaHash: string;
  roles: string[];
  tarjetaProfesional: string | null;
  activo: boolean;
  debeCambiarContrasena: boolean;
  intentosFallidos: number;
  bloqueadoHasta: Date | null;
  /** Sedes activas asignadas al usuario. */
  sedes: string[];
}

export class Usuario {
  constructor(private readonly datos: DatosUsuario) {}

  get id(): string {
    return this.datos.id;
  }
  get clinica(): ClinicaDeSesion | null {
    return this.datos.clinica;
  }
  get clinicaId(): string | null {
    return this.datos.clinica?.id ?? null;
  }
  get email(): string {
    return this.datos.email;
  }
  get nombre(): string {
    return this.datos.nombre;
  }
  get contrasenaHash(): string {
    return this.datos.contrasenaHash;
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
  get debeCambiarContrasena(): boolean {
    return this.datos.debeCambiarContrasena;
  }
  get intentosFallidos(): number {
    return this.datos.intentosFallidos;
  }
  get bloqueadoHasta(): Date | null {
    return this.datos.bloqueadoHasta;
  }
  get esSuperadmin(): boolean {
    return this.datos.roles.includes('SUPERADMIN');
  }
  get zonaHoraria(): string {
    return this.datos.clinica?.zonaHoraria ?? ZONA_HORARIA_POR_DEFECTO;
  }

  estaBloqueado(ahora: Date): boolean {
    return (
      this.datos.bloqueadoHasta !== null && this.datos.bloqueadoHasta.getTime() > ahora.getTime()
    );
  }

  /** Si el bloqueo ya venció, el conteo de intentos empieza de nuevo. */
  sinBloqueoVencido(ahora: Date): Usuario {
    if (this.datos.bloqueadoHasta === null || this.estaBloqueado(ahora)) return this;
    return new Usuario({ ...this.datos, intentosFallidos: 0, bloqueadoHasta: null });
  }

  /** Suma un intento fallido; al llegar a 5 seguidos bloquea 15 minutos. */
  conIntentoFallido(ahora: Date): Usuario {
    const intentos = this.datos.intentosFallidos + 1;
    const bloqueadoHasta =
      intentos >= MAX_INTENTOS_FALLIDOS
        ? new Date(ahora.getTime() + MINUTOS_DE_BLOQUEO * 60_000)
        : this.datos.bloqueadoHasta;
    return new Usuario({ ...this.datos, intentosFallidos: intentos, bloqueadoHasta });
  }

  conIngresoExitoso(): Usuario {
    if (this.datos.intentosFallidos === 0 && this.datos.bloqueadoHasta === null) return this;
    return new Usuario({ ...this.datos, intentosFallidos: 0, bloqueadoHasta: null });
  }

  conContrasena(contrasenaHash: string): Usuario {
    return new Usuario({ ...this.datos, contrasenaHash, debeCambiarContrasena: false });
  }

  /** FR-003: usuario inactivo o clínica suspendida no inician sesión. */
  asegurarQuePuedeIngresar(): void {
    if (!this.datos.activo) throw new UsuarioInactivoError();
    if (this.datos.clinica?.estado === 'SUSPENDIDA') throw new ClinicaSuspendidaError();
  }
}
