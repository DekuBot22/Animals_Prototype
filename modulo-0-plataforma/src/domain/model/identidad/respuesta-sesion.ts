// Feature M0-001
// Lo que M0 entrega al iniciar sesión (POST /auth/login) o canjear un código (POST /auth/token),
// y lo que responde GET /auth/yo.
export interface UsuarioDeSesion {
  usuarioId: string;
  nombre: string;
  clinicaId: string | null;
  roles: string[];
  sedes: string[];
  debeCambiarContrasena: boolean;
}

export interface RespuestaSesion {
  tokenAcceso: string;
  tipo: 'Bearer';
  /** Instante de vencimiento del token (ISO 8601 con el offset de la zona de la clínica). */
  expiraEn: string;
  usuario: UsuarioDeSesion;
}

export interface DatosUsuarioActual {
  usuarioId: string;
  nombre: string;
  email: string;
  clinicaId: string | null;
  roles: string[];
  sedes: string[];
  zonaHoraria: string;
  debeCambiarContrasena: boolean;
}

/** Claims del JWT que firma M0 (plan de plataforma, sección Autenticación). */
export interface ClaimsSesion {
  sub: string;
  clinicaId: string | null;
  nombre: string;
  roles: string[];
  sedes: string[];
  zonaHoraria: string;
  tarjetaProfesional?: string;
  /** Solo viaja cuando es `true` (primer ingreso o contraseña restablecida). */
  debeCambiarContrasena?: true;
}

export interface ClavePublicaJwk {
  kty: string;
  kid: string;
  use: 'sig';
  alg: 'RS256';
  n: string;
  e: string;
}

export interface Jwks {
  keys: ClavePublicaJwk[];
}
