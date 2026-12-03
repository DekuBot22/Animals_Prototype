// Feature BASE
// Feature M1-001
// Feature M1-002
// Feature M1-003
// Feature M1-009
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
