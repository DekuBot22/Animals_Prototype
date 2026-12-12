// Feature BASE
// Feature M1-001
// Feature M1-002
// Feature M1-003
// Feature M1-009
// Feature M1-013
// Feature M1-015
// Roles de la plataforma (plan de plataforma) y las pantallas de M1 que ve cada uno. Cada feature
// con pantalla agrega la suya a `PANTALLAS`.

export const ROLES_DE_CLINICA = [
  'ADMIN_CLINICA',
  'RECEPCIONISTA',
  'VETERINARIO',
  'CAJERO',
  'AUX_FARMACIA',
] as const;

export type RolDeClinica = (typeof ROLES_DE_CLINICA)[number];
export type Rol = 'SUPERADMIN' | RolDeClinica;

export const ETIQUETA_ROL: Record<string, string> = {
  SUPERADMIN: 'Superadministrador',
  ADMIN_CLINICA: 'Administrador de clínica',
  RECEPCIONISTA: 'Recepcionista',
  VETERINARIO: 'Veterinario',
  CAJERO: 'Cajero',
  AUX_FARMACIA: 'Auxiliar de farmacia',
};

export function etiquetaRol(rol: string): string {
  return ETIQUETA_ROL[rol] ?? rol;
}

export interface PantallaM1 {
  ruta: string;
  titulo: string;
  /** Solo se resalta en su ruta exacta. */
  exacta?: boolean;
  /** Con alguno de estos roles se ve la pantalla. */
  roles: Rol[];
}

// Menú según el rol. La pantalla de una feature es de los roles que su spec nombra como actores.
export const PANTALLAS: PantallaM1[] = [
  { ruta: '/configuracion/especies', titulo: 'Especies y vacunas', roles: ['ADMIN_CLINICA'] },
  { ruta: '/configuracion/servicios', titulo: 'Servicios y tarifas', roles: ['ADMIN_CLINICA'] },
  // M1-003: recepción y administración registran y editan; el veterinario solo busca y ve.
  { ruta: '/tutores', titulo: 'Tutores', roles: ['RECEPCIONISTA', 'ADMIN_CLINICA', 'VETERINARIO'] },
  // Feature M1-004: ficha de la mascota; los tres roles registran y editan.
  {
    ruta: '/mascotas',
    titulo: 'Mascotas',
    roles: ['RECEPCIONISTA', 'ADMIN_CLINICA', 'VETERINARIO'],
  },
  // Feature M1-009: atención clínica; la escribe el veterinario.
  { ruta: '/atenciones', titulo: 'Atención clínica', roles: ['VETERINARIO'] },
];

export function pantallasDe(roles: readonly string[]): PantallaM1[] {
  return PANTALLAS.filter((pantalla) => pantalla.roles.some((rol) => roles.includes(rol)));
}

export function puedeVer(roles: readonly string[], ruta: string): boolean {
  return pantallasDe(roles).some((pantalla) => pantalla.ruta === ruta);
}

// Feature M1-013: la historia clínica (`/mascotas/:mascotaId/historia`) no está en el menú; la ven el
// veterinario y el administrador de la clínica (la recepción usa el carnet de vacunación).
export function puedeVerHistoriaClinica(roles: readonly string[]): boolean {
  return roles.some((rol) => rol === 'VETERINARIO' || rol === 'ADMIN_CLINICA');
}

// Feature M1-015: el carnet de vacunación (`/mascotas/:mascotaId/carnet`) tampoco está en el menú; lo
// abren recepción, veterinario y administrador de la clínica.
export function puedeVerCarnetDeVacunacion(roles: readonly string[]): boolean {
  return roles.some(
    (rol) => rol === 'RECEPCIONISTA' || rol === 'VETERINARIO' || rol === 'ADMIN_CLINICA',
  );
}
